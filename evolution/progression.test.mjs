import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEvaluator, stages } from "./progression.mjs";
const data = JSON.parse(
  readFileSync(new URL("./languages.json", import.meta.url)),
);
assert.equal(
  new Set(data.languages.map((x) => x.url)).size,
  data.languages.length,
);
const evaluate = createEvaluator(data);
const base = { repositories: 0, stars: 0, publicCommits: 0, languageBytes: {} };
for (const [i, [stage, min]] of stages.entries()) {
  assert.equal(evaluate({ ...base, publicCommits: min * 2 }).stage, stage);
  if (i)
    assert.equal(
      evaluate({ ...base, publicCommits: min * 2 - 1 }).stage,
      stages[i - 1][0],
    );
}
const mixed = evaluate({
  ...base,
  languageBytes: { Go: 30, Elixir: 60, go: 10, Other: 0 },
  publicCommits: 1,
});
assert.equal(mixed.total, 4.5);
assert.deepEqual(
  mixed.languages.map((x) => x.name),
  ["Elixir", "Go"],
);
assert.equal(mixed.languages[0].share, 0.6);
assert(mixed.languages[0].paradigms.includes("functional programming"));
assert.equal(
  evaluate({
    ...base,
    languageBytes: { Go: 50, Elixir: 50 },
    publicCommits: 39992,
  }).stage,
  "Specialist",
);
assert.equal(
  evaluate({
    ...base,
    repositories: 42,
    stars: 180,
    publicCommits: 3200,
    hasPages: true,
    hasProfile: true,
    languageBytes: { Go: 2, Elixir: 3 },
  }).total,
  4614,
);
assert.equal(
  evaluate({ ...base, languageBytes: { "New unseen language": 10 } }).xp
    .languages,
  2,
);
assert.throws(() => evaluate({ ...base, stars: -1 }));
console.log("Progression checks passed");
for (const row of data.languages) {
  assert(
    row.name &&
      row.url.startsWith(data.source.replace("/languages/", "/language/")),
  );
  assert(row.createdYear === null || Number.isInteger(row.createdYear));
  for (const field of [
    "aliases",
    "createdBy",
    "designedBy",
    "developedBy",
    "fileExtensions",
    "paradigms",
    "types",
    "influencedBy",
    "influenced",
  ]) {
    assert(Array.isArray(row[field]));
    assert(
      row[field].every((x) => typeof x === "string" && x.trim().length > 0),
    );
  }
}
const elixir = data.languages.find((x) => x.name === "Elixir");
assert.equal(elixir.createdYear, 2011);
assert(elixir.createdBy.includes("José Valim"));
assert(elixir.fileExtensions.includes("exs"));
assert(data.languages.some((x) => x.name === "Ren'Py"));
assert.deepEqual(evaluate(base).traits.types, { neutral: 1 });
for (const weights of Object.values(mixed.traits)) {
  assert(
    Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 1e-9,
  );
}
const fixture = createEvaluator({
  languages: [
    { name: "A", aliases: ["AA"], url: "a", paradigms: ["x", "y"], types: [] },
  ],
});
const result = fixture({ ...base, languageBytes: { A: 20, AA: 30, B: 50 } });
assert.equal(result.xp.languages, 4);
assert.deepEqual(result.traits.paradigms, { x: 0.25, y: 0.25, neutral: 0.5 });
console.log("Catalog and genetics checks passed");
