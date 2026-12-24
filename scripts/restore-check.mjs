// Run via stdin inside the candidate image, on an empty anonymous volume.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync, backup } from "node:sqlite";
import {
  languageCache,
  migrate,
  onlineSaves,
  retainNickname,
  saveSnapshot,
  spendSpark,
  chooseSkills,
  chooseOutfit,
  recordFeat,
} from "./storage.mjs";
import { evaluate } from "./public-data.mjs";

const path = "/data/pingit.sqlite";
assert.equal(process.env.DB_PATH, path);
assert.equal(existsSync(path), false);
const source = new DatabaseSync(":memory:");
migrate(source);
const profile = "github:42";
source.prepare("INSERT INTO profiles VALUES(?,?)").run(profile, "fixture");
source
  .prepare("INSERT INTO sessions(hash,profile,expires) VALUES(?,?,?)")
  .run(
    createHash("sha256").update("fixture").digest("hex"),
    profile,
    Date.now() + 600000,
  );
source.prepare("INSERT INTO evolution_cache(profile) VALUES(?)").run(profile);
const data = {
  repositories: 1,
  stars: 0,
  publicCommits: 999,
  languageBytes: { Go: 5 },
};
const first = {
  ...data,
  ...evaluate(data),
  asOf: "2026-12-20T00:00:00Z",
  years: [{ year: 2026, commits: 999 }],
};
saveSnapshot(source, profile, first, Date.now() - 60000);
const secondData = { ...data, publicCommits: 1001 };
const second = {
  ...secondData,
  ...evaluate(secondData),
  asOf: "2026-12-21T00:00:00Z",
  years: [{ year: 2026, commits: 1001 }],
};
saveSnapshot(source, profile, second, Date.now());
spendSpark(source, profile, "skyrunner", "restore-check-receipt");
chooseSkills(source, profile, {
  learned: [],
  equipped: [],
  class: null,
  role: "mid",
});
assert(recordFeat(source, profile, "climb", 60));
assert(chooseOutfit(source, profile, { head: "systems", chest: "" }));
source
  .prepare("INSERT INTO sharing(profile,slug,handle,xp) VALUES(?,?,0,0)")
  .run(profile, "a".repeat(24));
source
  .prepare("INSERT INTO profiles VALUES('nickname:fixture','fixture')")
  .run();
retainNickname(source, "nickname:fixture");
languageCache(source, profile).set(1, 1, { Go: 5 });
source
  .prepare("INSERT INTO server_keys VALUES('memory-card',?)")
  .run(new Uint8Array(32).fill(7));
onlineSaves(source).put(profile, "", { best: 5 });
const tables = [
  "origins",
  "saves",
  "server_keys",
  "repository_languages",
  "nickname_expiry",
  "profiles",
  "sessions",
  "evolution_cache",
  "public_snapshots",
  "pinmons",
  "rank_history",
  "sparks",
  "spark_spends",
  "skills",
  "unlocks",
  "sharing",
];
const read = (db) =>
  tables.map((table) =>
    db.prepare("SELECT * FROM " + table + " ORDER BY rowid").all(),
  );
const expected = read(source);
assert.ok(expected.every((rows) => rows.length > 0));
const version = source.prepare("PRAGMA user_version").get();
await backup(source, "/tmp/backup.sqlite");
source.close();
const snapshot = new DatabaseSync("/tmp/backup.sqlite", { readOnly: true });
await backup(snapshot, path);
snapshot.close();
const restored = new DatabaseSync(path, { readOnly: true });
assert.deepEqual(restored.prepare("PRAGMA user_version").get(), version);
assert.equal(
  restored.prepare("PRAGMA integrity_check").get().integrity_check,
  "ok",
);
assert.deepEqual(restored.prepare("PRAGMA foreign_key_check").all(), []);
assert.deepEqual(read(restored), expected);
const saved = JSON.parse(
  restored
    .prepare("SELECT snapshot FROM public_snapshots WHERE profile=?")
    .get(profile).snapshot,
);
assert.equal(saved.comparison.total, 1);
assert.equal(saved.comparison.xp.commits, 1);
assert.equal(saved.comparison.years[0].delta, 2);
assert.equal(saved.comparison.years[0].window, "advanced");
restored.close();
console.log("SQLite backup and restore passed");
