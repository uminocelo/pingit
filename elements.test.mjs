import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLanguageRanker } from "./evolution/progression.mjs";
import { pinmonGenes as genes } from "./pinmon-core/index.mjs";
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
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
