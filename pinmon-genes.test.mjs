import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createLanguageRanker } from "./evolution/progression.mjs";
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const genes = vm.runInNewContext(read("./pinmon-genes.js") + "\npinmonGenes");
const player = (id, change) => ({
  id,
  firstLogin: 1767225600000,
  seed: "abc",
  ...change,
});
const polyglot = { polyglot: true };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
test("the ID, first login and seed each change the pinmon, and repeat it", () => {
  const one = genes.create(player(583231));
  assert(same(one, genes.create(player(583231))));
  for (const change of [
    { id: 583232 },
    { firstLogin: 1767225600001 },
    { seed: "abd" },
  ])
    assert(!same(one, genes.create({ ...player(583231), ...change })));
  // A changed recipe would silently redraw every pinmon.
  assert.deepEqual({ ...one }, JSON.parse(read("./pinmon-genes.sample.json")));
});
// Players have these bodies now. If this fails, the recipe changed and their
// pinmons would too. Keep the old recipe for them instead of updating this.
test("no change redraws the pinmons that players already hatched", () => {
  const all = [];
  for (let id = 1; id <= 2000; id++)
    all.push(
      genes.create(
        { id, firstLogin: 1767225600000 + id * 60000, seed: "s" + id },
        {},
        { polyglot: id % 2 === 0 },
      ),
    );
  assert.equal(
    createHash("sha256").update(JSON.stringify(all)).digest("hex"),
    "a7ae77d44460715a6bbf899ece9544c28f8e70c9848502086309c354e0468345",
  );
});
test("DNA comes from the first login and the seed, not the ID", () => {
  const dna = (change) => genes.create({ ...player(1), ...change }).dna;
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    assert.equal(dna({ id: i + 1, seed: "x" + i }), dna({ seed: "x" + i }));
    seen.add(dna({ seed: "x" + i }));
  }
  assert.equal(seen.size, 4);
});
const insects = ["butterfly", "moth", "dragonfly", "fly", "mosquito"];
test("bodies follow the rules and every option appears", () => {
  const seen = {};
  for (let id = 1; id <= 4000; id++) {
    const g = genes.create(player(id, { seed: "s" + id }), {}, polyglot);
    const { dna, form, legs, arms, tails } = g;
    const level = g.orientation === "horizontal";
    const bodies = {
      terrestrial: level ? (legs ? ["walker"] : ["snake"]) : ["upright"],
      aquatic: level
        ? legs
          ? ["walker"]
          : ["snake", "fish", "shark", "whale"]
        : legs
          ? ["upright", "squid", "octopus", "jellyfish"]
          : ["sea snake", "seahorse"],
      aerial: level ? insects : ["bird"],
      amphibious: legs
        ? ["frog", "toad", "salamander", "newt", "axolotl"]
        : ["caecilian"],
    }[dna];
    assert(bodies.includes(form), JSON.stringify(g));
    if (form === "upright") assert([2, 4].includes(legs));
    if (form === "octopus") assert.equal(legs, 8);
    // No legs, no tail.
    if (!legs) assert.equal(tails, 0);
    assert.equal(dna === "aerial", g.wings !== "none");
    if (dna === "aerial") assert(legs >= 2);
    if (insects.includes(form)) assert.equal(legs + arms, 6);
    if (form === "bird") assert(legs === 2 && arms === 0 && tails > 0);
    if (dna === "amphibious") {
      assert.equal(legs + arms, legs ? 4 : 0);
      const tailed = ["salamander", "newt", "axolotl"].includes(form);
      assert.equal(tails, tailed ? 1 : 0);
    }
    // Arms take the place of fins on horizontal sea animals.
    if (dna === "aquatic") {
      assert.equal(g.fins === "none", level);
      if (level) assert(arms >= 2 && g.ears !== "fin");
    }
    if (["terrestrial", "aerial"].includes(dna)) {
      assert.equal(g.fins, "none");
      assert.notEqual(g.feet, "webbed");
    }
    assert(g.tails <= { small: 1, medium: 5, long: 9 }[g.tailLength]);
    if (g.wings !== "none" || ["sail", "full"].includes(g.fins))
      assert.notEqual(g.back, "shell");
    for (const color of [g.coat, g.second, g.accent])
      assert.match(color, /^#[0-9a-f]{6}$/);
    for (const gene in genes.limits) {
      assert(genes.limits[gene].includes(g[gene]), gene);
      (seen[gene] ??= new Set()).add(g[gene]);
    }
  }
  for (const [gene, list] of Object.entries(genes.limits))
    assert.equal(seen[gene].size, list.length, gene);
});
test("markings need the Polyglot badge", () => {
  assert.equal(genes.create(player(1)).markings, "none");
  const asked = { markings: "bands" };
  assert.equal(genes.create(player(1), asked).markings, "none");
  assert.equal(genes.create(player(1), asked, polyglot).markings, "bands");
  // Earning the badge changes nothing else.
  const { markings: a, ...before } = genes.create(player(7));
  const { markings: b, ...after } = genes.create(player(7), {}, polyglot);
  assert(same(before, after));
});
test("fixed genes are kept, and the others make room for them", () => {
  const spider = { orientation: "horizontal", legs: 8, tails: 9 };
  for (let id = 1; id <= 300; id++) {
    const kept = genes.create(player(id), spider);
    assert.equal(kept.legs, 8);
    assert.equal(kept.tails, 9);
    assert.equal(kept.tailLength, "long");
    assert.equal(genes.create(player(id), { wings: "insect" }).dna, "aerial");
    // Any single choice is possible for every player.
    for (const [gene, list] of Object.entries(genes.limits)) {
      const value = list[id % list.length];
      const g = genes.create(player(id), { [gene]: value }, polyglot);
      assert.equal(g[gene], value);
      assert(genes.possible(g));
    }
  }
  for (const legs of [1, 3, 9, -2, "8", null])
    assert([0, 2, 4, 6, 8].includes(genes.create(player(1), { legs }).legs));
  // Three genes that cannot go together.
  const three = { dna: "terrestrial", orientation: "vertical", legs: 8 };
  assert(!genes.possible(three));
  assert.notEqual(genes.create(player(1), three).legs, 8);
  // The first of two choices that cannot go together wins.
  const g = genes.create(player(1), { dna: "aquatic", wings: "feather" });
  assert.equal(g.wings, "none");
  assert.match(genes.create(player(1), { coat: "url(x)" }).coat, /^#/);
});
const rank = createLanguageRanker(
  JSON.parse(read("./evolution/languages.json")),
);
const learn = (bytes, known, stage = 1) => [
  ...genes.learn(rank(bytes), known, stage),
];
test("languages teach the element of their paradigms", () => {
  for (const [language, expected] of Object.entries({
    ...{ C: "earth", Java: "fire", Haskell: "water" },
    ...{ JavaScript: "wind", SQL: "spirit", HTML: "" },
    ...{ Elixir: "wind water", Scala: "wind water" },
  }))
    assert.equal(learn({ [language]: 1 }).join(" "), expected, language);
});
test("later languages add elements, and none is lost", () => {
  const start = learn({ Java: 5000 });
  assert.deepEqual(start, ["fire"]);
  // The first element stays first, even when another language takes over.
  assert.deepEqual(learn({ Java: 5000, Haskell: 90000 }, start), [
    "fire",
    "water",
  ]);
  assert.deepEqual(learn({ Haskell: 90000 }, ["fire", "water"]), [
    "fire",
    "water",
  ]);
  assert.deepEqual(learn({}, ["fire"]), ["fire"]);
  // A player without code gets a first element when a language appears.
  assert.deepEqual(learn({}), []);
  assert.deepEqual(learn({ HTML: 100, Java: 1 }, []), ["fire"]);
});
test("an element needs a tenth of the code or 100 KB", () => {
  const count = (Java, Haskell) => learn({ Java, Haskell }, ["fire"]).length;
  assert.equal(count(9001, 999), 1);
  assert.equal(count(9000, 1000), 2);
  assert.equal(count(5000000, 99999), 1);
  assert.equal(count(5000000, 100000), 2);
  // Languages of one element count together.
  assert.deepEqual(learn({ Java: 5000000, Haskell: 60000, Elm: 40000 }), [
    "fire",
    "water",
  ]);
});
test("the stage limits how many elements fit", () => {
  const all = { Java: 500, C: 400, Haskell: 300, JavaScript: 200, SQL: 190 };
  const order = ["fire", "earth", "water", "wind", "spirit"];
  for (const [stage, count] of [1, 2, 3, 5, 5].entries())
    assert.deepEqual(learn(all, [], stage), order.slice(0, count));
  // Evolving makes room for the elements that were waiting.
  assert.deepEqual(learn(all, ["water", "spirit"], 1), ["water", "spirit"]);
  assert.deepEqual(learn(all, ["water", "spirit"], 2), [
    ...["water", "spirit", "fire"],
  ]);
  // A lower stage never takes an element away.
  assert.deepEqual(learn(all, order, 0), order);
});
test("an Intern starts with the most recent language", () => {
  const code = (stage, days, known) => [
    ...genes.learn(
      rank({ Java: 9000, Haskell: 50, HTML: 10 }).map((language) => ({
        ...language,
        usedAt: days[language.name],
      })),
      known,
      stage,
    ),
  ];
  const haskell = { Java: 1, Haskell: 2, HTML: 3 };
  // HTML is newer, but it teaches no element.
  assert.deepEqual(code(0, haskell), ["water"]);
  assert.deepEqual(code(0, { ...haskell, Java: 4 }), ["fire"]);
  // Languages from the same day, or without a date, compare by size.
  assert.deepEqual(code(0, { Java: 2, Haskell: 2 }), ["fire"]);
  assert.deepEqual(code(0, {}), ["fire"]);
  // From Junior on, the largest language comes first.
  assert.deepEqual(code(1, haskell), ["fire"]);
  // An Intern keeps the first element, and a Junior adds the next.
  assert.deepEqual(code(0, { ...haskell, Java: 4 }, ["water"]), ["water"]);
  assert.deepEqual(code(1, haskell, ["water"]), ["water", "fire"]);
});
test("every pair of elements has its own name", () => {
  const five = genes.elements.slice(1);
  assert.equal(new Set(genes.combine(five)).size, 10);
  assert.deepEqual([...genes.combine(["water", "fire"])], ["Steam"]);
  assert.equal(genes.combine(["fire"]).length, 0);
});
