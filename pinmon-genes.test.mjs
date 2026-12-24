import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  createLanguageRanker,
  languageTraits,
} from "./evolution/progression.mjs";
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
test("DNA comes from the first login and the seed, not the ID", () => {
  const dna = (change) => genes.create({ ...player(1), ...change }).dna;
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    assert.equal(dna({ id: i + 1, seed: "x" + i }), dna({ seed: "x" + i }));
    seen.add(dna({ seed: "x" + i }));
  }
  assert.equal(seen.size, 4);
});
test("bodies follow the rules and every option appears", () => {
  const seen = {};
  for (let id = 1; id <= 4000; id++) {
    const g = genes.create(player(id, { seed: "s" + id }), {}, polyglot);
    if (g.orientation === "vertical") assert([2, 4].includes(g.legs));
    assert.equal(g.dna === "aerial", g.wings !== "none");
    if (g.dna === "aquatic") assert.notEqual(g.fins, "none");
    if (["terrestrial", "aerial"].includes(g.dna)) {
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
    assert.equal(genes.create(player(id), { wings: "bat" }).dna, "aerial");
    // Any single choice is possible for every player.
    for (const [gene, list] of Object.entries(genes.limits)) {
      const value = list[id % list.length];
      const g = genes.create(player(id), { [gene]: value }, polyglot);
      assert.equal(g[gene], value);
      for (const a in genes.limits)
        for (const b in genes.limits) assert(genes.agree(a, g[a], b, g[b]));
    }
  }
  for (const legs of [1, 3, 9, -2, "8", null])
    assert([0, 2, 4, 6, 8].includes(genes.create(player(1), { legs }).legs));
  // The first of two choices that cannot go together wins.
  const g = genes.create(player(1), { dna: "aquatic", wings: "bat" });
  assert.equal(g.wings, "none");
  assert.match(genes.create(player(1), { coat: "url(x)" }).coat, /^#/);
});
test("the element follows the paradigms of the player's languages", () => {
  const rank = createLanguageRanker(
    JSON.parse(read("./evolution/languages.json")),
  );
  const element = (bytes) =>
    genes.element(languageTraits(rank(bytes)).paradigms);
  for (const [language, expected] of Object.entries({
    ...{ C: "earth", Java: "fire", Haskell: "water" },
    ...{ Elixir: "wind", SQL: "spirit", HTML: "neutral" },
  }))
    assert.equal(element({ [language]: 1 }), expected, language);
  assert.equal(element({ Java: 900, Haskell: 100 }), "fire");
  assert.equal(element({ Java: 100, Haskell: 900 }), "water");
  assert.equal(element({}), "neutral");
});
