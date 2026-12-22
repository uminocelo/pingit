import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createEvaluator, languageTraits } from "./evolution/progression.mjs";
import { deriveGenetics } from "./evolution/genetics.mjs";
import { createSync } from "./sync.mjs";
import { migrate } from "./storage.mjs";
import { evaluate } from "./public-data.mjs";

test("recipe 1 has a fixed identity across runtimes and neutral defaults", () => {
  const neutral = languageTraits([]);
  const expected = {
    version: 1,
    base: {
      eyes: "square",
      ears: "tufted",
      silhouette: "tall",
      markings: "chevrons",
      pattern: 45139,
    },
    accents: { markings: "#6adbd6", movement: "#6adbd6" },
  };
  assert.deepEqual(deriveGenetics(42, 1, neutral), expected);
  assert.notDeepEqual(deriveGenetics(43, 1, neutral).base, expected.base);
  assert.throws(() => deriveGenetics("nickname:42", 1, neutral), TypeError);
  assert.throws(() => deriveGenetics(42, 2, neutral), RangeError);
});

test("byte shares, aliases, duplicate labels and missing evidence are independent of input order", () => {
  const rows = [
    {
      url: "a",
      name: "A",
      aliases: ["first"],
      types: ["One", " one ", "Two"],
      paradigms: ["Parallel", "Functional"],
    },
    { url: "b", name: "B", aliases: [], types: ["one"], paradigms: [] },
  ];
  const score = (languages, languageBytes) =>
    createEvaluator({ languages })({
      languageBytes,
      stars: 0,
      repositories: 0,
      publicCommits: 0,
    });
  const a = score(rows, { A: 30, B: 25, first: 20, unknown: 25 });
  const b = score(
    rows
      .toReversed()
      .map((r) => ({
        ...r,
        types: r.types.toReversed(),
        paradigms: r.paradigms.toReversed(),
      })),
    { unknown: 25, FIRST: 20, b: 25, a: 30 },
  );
  assert.deepEqual(a.traits, {
    types: { one: 0.5, two: 0.25, neutral: 0.25 },
    paradigms: { functional: 0.25, parallel: 0.25, neutral: 0.5 },
  });
  assert.equal(a.xp.languages, 6);
  assert.equal(JSON.stringify(a.traits), JSON.stringify(b.traits));
  assert.deepEqual(
    deriveGenetics(42, 1, a.traits),
    deriveGenetics(42, 1, b.traits),
  );
});

test("every atlas language contributes normalized evidence even with missing metadata", async () => {
  const { readFileSync } = await import("node:fs");
  const { languages } = JSON.parse(
    readFileSync(new URL("./evolution/languages.json", import.meta.url)),
  );
  const bytes = Object.fromEntries(languages.map((l, i) => [l.name, i + 1]));
  const base = { repositories: 0, publicCommits: 0, stars: 0 };
  const result = evaluate({ ...base, languageBytes: bytes });
  for (const pool of Object.values(result.traits))
    assert(
      Math.abs(Object.values(pool).reduce((a, b) => a + b, 0) - 1) < 1e-12,
    );
  const reverse = evaluate({
    ...base,
    languageBytes: Object.fromEntries(Object.entries(bytes).reverse()),
  });
  assert.deepEqual(result.traits, reverse.traits);
});

test("profile rename, restart, failed sync and promotion preserve base genetics", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  const key = "github:42";
  db.exec("INSERT INTO profiles VALUES('github:42','old')");
  let time = 1700000000000,
    languageBytes = { Go: 100 };
  const client = {
    configured: true,
    collectCommits: async () => ({ publicCommits: 0 }),
    collectRepositories: async () => ({
      languageBytes,
      stars: 0,
      repositories: 1,
    }),
  };
  const start = () => createSync(db, client, () => time);
  let sync = start();
  async function refresh() {
    time += 86400000;
    sync.schedule(key);
    await sync.tick();
    return sync.pinmon(key);
  }
  const original = await refresh();
  db.exec("UPDATE profiles SET login='renamed'");
  sync = start();
  assert.deepEqual(sync.pinmon(key).genetics, original.genetics);
  languageBytes = { Go: 100, Elixir: 300 };
  client.collectCommits = async () => ({ publicCommits: 40000 });
  const changed = await refresh();
  assert.equal(changed.earned.stage, "Specialist");
  assert.deepEqual(changed.genetics.base, original.genetics.base);
  assert.notDeepEqual(changed.genetics.accents, original.genetics.accents);
  client.collectRepositories = async () => {
    throw Error("partial");
  };
  const failed = await refresh();
  assert.equal(failed.state, "failed");
  assert.deepEqual(failed.genetics, changed.genetics);
});
