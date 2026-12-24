import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  migrate,
  onlineSaves,
  chooseBody,
  welcomePlayer,
  readOrigin,
  rememberOrigin,
  saveSnapshot,
} from "./storage.mjs";

const id = "github:7",
  nick = "nickname:sample";
function legacy(db) {
  db.exec(`
 CREATE TABLE profiles(id TEXT PRIMARY KEY,login TEXT NOT NULL);
 CREATE TABLE sessions(hash TEXT PRIMARY KEY, profile TEXT REFERENCES profiles(id), state TEXT, verifier TEXT, expires INTEGER NOT NULL);
 CREATE TABLE evolution_cache(profile TEXT PRIMARY KEY REFERENCES profiles(id),
 snapshot TEXT,synced INTEGER,cooldown INTEGER NOT NULL DEFAULT 0,due INTEGER,attempts INTEGER NOT NULL DEFAULT 0,failure TEXT);
 INSERT INTO profiles VALUES('github:7','sample'),('nickname:sample','sample');
 INSERT INTO sessions VALUES('fixture','github:7',NULL,NULL,123456);
 INSERT INTO evolution_cache VALUES('github:7','{"total":1673.5}',100,200,300,1,'incomplete'),('nickname:sample','{"total":20000}',200,300,NULL,0,NULL);
 `);
}
function inspect(db) {
  return {
    pet: db.prepare("SELECT * FROM pinmons").all(),
    history: db.prepare("SELECT * FROM stage_history ORDER BY rowid").all(),
    latest: db
      .prepare("SELECT * FROM public_snapshots WHERE profile=?")
      .get(id),
    job: db.prepare("SELECT * FROM evolution_cache WHERE profile=?").get(id),
  };
}
test("migration retains sessions, pending jobs and first awards without upgrading nicknames", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  legacy(db);
  migrate(db);
  const state = inspect(db);
  assert.equal(state.job.due, 300);
  assert.equal(state.pet.length, 1);
  assert.equal(state.pet[0].best_half_xp, 3347);
  assert.deepEqual(
    state.history.map((x) => x.stage),
    ["Intern", "Junior"],
  );
  assert.equal(
    db.prepare("SELECT profile FROM sessions WHERE hash='fixture'").get()
      .profile,
    id,
  );
  saveSnapshot(db, nick, { total: 25000 }, 500);
  assert.throws(
    () =>
      db.prepare("INSERT INTO unlocks VALUES(?,?,?)").run(nick, "medal", 100),
    /CHECK constraint/,
  );
  migrate(db);
  assert.deepEqual(inspect(db), state);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});
test("online saves replace only the revision they started from", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','one')");
  let time = 1000;
  const saves = onlineSaves(db, () => time);
  assert.equal(saves.get("github:1"), null);
  assert.equal(saves.put("github:1", "stale", { best: 1 }), null);
  const first = saves.put("github:1", "", { best: 9, pet: "a" });
  assert.equal(saves.put("github:1", "", { best: 1 }), null);
  // A clock that moves back must not make a newer save look older.
  time = 10;
  const second = saves.put("github:1", first.revision, { best: 4, pet: "b" });
  assert.equal(second.savedAt, 1001);
  assert.equal(second.best, 9);
  assert.equal(saves.put("github:1", first.revision, { best: 1 }), null);
  assert.deepEqual(saves.get("github:1"), {
    revision: second.revision,
    savedAt: 1001,
    save: { best: 9, pet: "b" },
  });
  // A revision from a deleted save never matches a new one.
  saves.remove("github:1");
  assert.equal(saves.put("github:1", second.revision, { best: 1 }), null);
  assert.notEqual(
    saves.put("github:1", "", { best: 1 }).revision,
    first.revision,
  );
});

test("failed migration restores legacy schema and rejects unsupported future versions", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  legacy(db);
  db.exec("UPDATE evolution_cache SET snapshot='{}'");
  assert.throws(() => migrate(db), /Invalid snapshot XP/);
  assert.equal(db.prepare("PRAGMA user_version").get().user_version, 0);
  assert.equal(
    db.prepare("SELECT snapshot FROM evolution_cache").get().snapshot,
    "{}",
  );
  db.exec("PRAGMA user_version=99");
  assert.throws(() => migrate(db), /future/);
});
test("process interruption, reopen, replay, multi-stage promotion and loss of stars", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pingit-crash-"));
  const file = join(dir, "test.sqlite");
  let db = new DatabaseSync(file);
  t.after(() => {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  legacy(db);
  migrate(db);
  const initial = inspect(db);
  db.close();
  // Exit during stage insertion, after the snapshot and best XP have changed.
  const child = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {DatabaseSync} from "node:sqlite"
 import {saveSnapshot} from "${new URL("./storage.mjs", import.meta.url).href}"
 const db=new DatabaseSync(process.argv[1])
 db.function('interrupt',()=>process.exit(42))
 db.exec("CREATE TEMP TRIGGER stop BEFORE INSERT ON stage_history WHEN NEW.stage='Senior' BEGIN SELECT interrupt(); END")
 saveSnapshot(db,'github:7',{total:20000},400)
 `,
    file,
  ]);
  assert.equal(child.status, 42, child.stderr.toString());
  db = new DatabaseSync(file);
  migrate(db);
  assert.deepEqual(inspect(db), initial);
  saveSnapshot(db, id, { total: 20000 }, 400);
  const first = inspect(db);
  assert.equal(first.history.length, 5);
  assert.equal(first.job.due, null);
  saveSnapshot(db, id, { total: 20000 }, 400);
  assert.deepEqual(inspect(db), first);
  db.exec("UPDATE profiles SET login='renamed' WHERE id='github:7'");
  saveSnapshot(db, id, { total: 1.5 }, 500);
  const reduced = inspect(db);
  assert.equal(JSON.parse(reduced.latest.snapshot).total, 1.5);
  assert.equal(reduced.pet[0].stage, "Specialist");
  assert.equal(reduced.pet[0].best_half_xp, 40000);
  assert.deepEqual(reduced.history, first.history);
  saveSnapshot(db, id, { total: 20000.5 }, 600);
  assert.equal(inspect(db).pet[0].best_half_xp, 40001);
  assert.deepEqual(inspect(db).history, first.history);
});

test("profile rewards retain their original timestamp across the v3 upgrade", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      PRAGMA user_version=3;
      CREATE TABLE public_snapshots(profile TEXT PRIMARY KEY,snapshot TEXT,synced INTEGER);
      INSERT INTO public_snapshots VALUES('github:7','{"stars":100,"hasProfile":true}',1200);
      CREATE TABLE profiles(id TEXT PRIMARY KEY);
      INSERT INTO profiles VALUES('github:7');
      CREATE TABLE pinmons(profile TEXT PRIMARY KEY REFERENCES profiles(id),created_at INTEGER);
      INSERT INTO pinmons VALUES('github:7',1200);
      CREATE TABLE unlocks(profile TEXT REFERENCES pinmons(profile),reward TEXT,unlocked_at INTEGER,PRIMARY KEY(profile,reward));
      INSERT INTO unlocks VALUES('github:7','medal',1234);
    `);
    migrate(db);
    assert.deepEqual(
      db
        .prepare("SELECT reward FROM unlocks ORDER BY reward")
        .all()
        .map((r) => r.reward),
      ["medal", "stars-100"],
    );
    assert.equal(
      db
        .prepare("SELECT unlocked_at FROM unlocks WHERE reward='stars-100'")
        .get().unlocked_at,
      1200,
    );
    assert.equal(
      db
        .prepare(
          "SELECT unlocked_at FROM unlocks WHERE profile='github:7' AND reward='medal'",
        )
        .get().unlocked_at,
      1234,
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

test("verified cosmetics cross exact thresholds once and survive lower snapshots", () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    db.exec(
      "INSERT INTO profiles VALUES('github:27','dev'),('nickname:dev','dev')",
    );
    const save = (data, time, profile = "github:27") =>
      saveSnapshot(db, profile, { total: 0, ...data }, time);
    const rewards = () =>
      db
        .prepare("SELECT reward,unlocked_at FROM unlocks ORDER BY reward")
        .all()
        .map((r) => [r.reward, r.unlocked_at]);
    const below = {
      stars: 99,
      hasProfile: true,
      publicCommits: 999,
      languages: Array(9).fill({}),
    };
    save(below, 1);
    const full = {
      ...below,
      stars: 1000,
      hasPages: true,
      hasReadme: true,
      publicCommits: 1000,
      languages: Array(10).fill({}),
    };
    save(full, 2, "nickname:dev");
    assert.deepEqual(rewards(), []);
    save({ ...below, stars: 100 }, 3);
    save({ ...below, stars: 999 }, 4);
    assert.deepEqual(rewards(), [["stars-100", 3]]);
    save(full, 5);
    save(below, 6);
    save(full, 7);
    assert.deepEqual(rewards(), [
      ["commits-1000", 5],
      ["languages-10", 5],
      ["pages", 5],
      ["readme", 5],
      ["stars-100", 3],
      ["stars-1000", 5],
    ]);
    assert.equal(
      db.prepare("SELECT best_half_xp FROM pinmons").get().best_half_xp,
      0,
    );
  } finally {
    db.close();
  }
});

test("the creation date is written once, whenever it arrives", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','a')");
  const created = () => readOrigin(db, "github:1").created;
  for (const wrong of [undefined, null, NaN, -5, 1.5, "2020"]) {
    rememberOrigin(db, "github:1", wrong);
    assert.equal(created(), null);
  }
  rememberOrigin(db, "github:1", 1000);
  rememberOrigin(db, "github:1", 2000);
  rememberOrigin(db, "github:1");
  assert.equal(created(), 1000);
  assert.deepEqual(readOrigin(db, "github:1").elements, []);
  // Nicknames have no pinmon of their own.
  rememberOrigin(db, nick, 1000);
  assert.equal(readOrigin(db, nick), null);
});

test("existing players get their creation date from the next sync", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  legacy(db);
  db.exec("INSERT INTO profiles VALUES('github:8','unsynced')");
  migrate(db);
  assert.equal(readOrigin(db, id).created, null);
  assert.equal(readOrigin(db, "github:8").created, null);
  assert.equal(readOrigin(db, nick), null);
  // No egg hatches before its body is known.
  assert(!chooseBody(db, id, "hatch"));
  saveSnapshot(db, id, { total: 2000, languages: [], created: 7000 }, 400);
  assert.equal(readOrigin(db, id).created, 7000);
  assert(chooseBody(db, id, "hatch"));
  const saved = readOrigin(db, id);
  migrate(db);
  assert.deepEqual(readOrigin(db, id), saved);
});

test("only a new player starts with an egg, and nothing undoes a hatched one", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  legacy(db);
  migrate(db);
  const state = (profile) => {
    const { hatched, asked } = readOrigin(db, profile);
    return [hatched, asked];
  };
  // Signing in again does not hatch the pinmon of a player from before.
  assert.deepEqual(state(id), [false, false]);
  welcomePlayer(db, id, 5000);
  assert.deepEqual(state(id), [false, false]);
  assert(chooseBody(db, id, "keep"));
  assert.deepEqual(state(id), [false, true]);
  assert(chooseBody(db, id, "hatch"));
  assert(chooseBody(db, id, "hatch"));
  assert(!chooseBody(db, id, "keep"));
  assert.deepEqual(state(id), [true, true]);
  assert.equal(readOrigin(db, id).created, 5000);
  db.exec("INSERT INTO profiles VALUES('github:9','new')");
  assert(!chooseBody(db, "github:9", "hatch"));
  welcomePlayer(db, "github:9");
  assert.deepEqual(state("github:9"), [true, true]);
  assert(!chooseBody(db, nick, "hatch"));
});

test("elements are learned at each sync, fit the earned stage and stay", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','a')");
  const java = { name: "Java", bytes: 900000, paradigms: ["object-oriented"] },
    haskell = { name: "Haskell", bytes: 200000, paradigms: ["functional"] },
    c = { name: "C", bytes: 300000, paradigms: ["imperative"] };
  const elements = (total, languages) => {
    saveSnapshot(db, "github:1", { total, languages }, 500);
    return readOrigin(db, "github:1").elements;
  };
  // Without code there is nothing to learn from yet.
  assert.deepEqual(elements(0, []), []);
  // An Intern takes the element of the most recent language.
  const all = [
    { ...java, usedAt: 1 },
    { ...haskell, usedAt: 9 },
    { ...c, usedAt: 5 },
  ];
  assert.deepEqual(elements(0, all), ["water"]);
  assert.deepEqual(elements(20000, all), ["water", "fire", "earth"]);
  // Losing XP and languages takes nothing away.
  assert.deepEqual(elements(0, []), ["water", "fire", "earth"]);
  assert.deepEqual(elements(0, [java]), ["water", "fire", "earth"]);
});
