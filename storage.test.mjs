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
  chooseElement,
  chooseOutfit,
  deleteProfile,
  meetRobot,
  readOrigin,
  readCounts,
  readFreshPieces,
  readOutfit,
  readPieces,
  readSparks,
  recordFeat,
  rememberOrigin,
  saveSnapshot,
  seePieces,
  spendSpark,
} from "./storage.mjs";
import sparks from "./sparks.js";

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
    history: db.prepare("SELECT * FROM rank_history ORDER BY rowid").all(),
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
    state.history.map((x) => [x.rank, x.earned_at]),
    [
      ["Unranked", 100],
      ["Iron", 100],
      ["Silver", 100],
    ],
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
test("process interruption, reopen, replay, several ranks at once and loss of stars", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pingit-crash-"));
  const file = join(dir, "test.sqlite");
  let db = new DatabaseSync(file);
  t.after(() => {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  legacy(db);
  migrate(db);
  // Enough Sparks for the last rank, which the next save records.
  db.exec("UPDATE sparks SET spent=9423");
  const initial = inspect(db);
  db.close();
  // Exit during rank insertion, after the snapshot and best XP have changed.
  const child = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {DatabaseSync} from "node:sqlite"
 import {saveSnapshot} from "${new URL("./storage.mjs", import.meta.url).href}"
 const db=new DatabaseSync(process.argv[1])
 db.function('interrupt',()=>process.exit(42))
 db.exec("CREATE TEMP TRIGGER stop BEFORE INSERT ON rank_history WHEN NEW.rank='Diamond' BEGIN SELECT interrupt(); END")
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
  assert.equal(first.history.length, 7);
  assert.equal(first.job.due, null);
  saveSnapshot(db, id, { total: 20000 }, 400);
  assert.deepEqual(inspect(db), first);
  db.exec("UPDATE profiles SET login='renamed' WHERE id='github:7'");
  saveSnapshot(db, id, { total: 1.5 }, 500);
  const reduced = inspect(db);
  assert.equal(JSON.parse(reduced.latest.snapshot).total, 1.5);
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
      CREATE TABLE pinmons(profile TEXT PRIMARY KEY REFERENCES profiles(id),created_at INTEGER,stage TEXT,genetics_version INTEGER);
      INSERT INTO pinmons VALUES('github:7',1200,'Intern',1);
      CREATE TABLE stage_history(profile TEXT,stage TEXT,earned_at INTEGER,revealed_at INTEGER);
      INSERT INTO stage_history VALUES('github:7','Intern',1200,NULL);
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
      languages: Array(9).fill({ name: "Go", bytes: 1 }),
    };
    save(below, 1);
    const full = {
      ...below,
      stars: 1000,
      hasPages: true,
      hasReadme: true,
      publicCommits: 1000,
      languages: Array(10).fill({ name: "Go", bytes: 1 }),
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
  saveSnapshot(db, id, { total: 2000, languages: [], created: 7000 }, 400);
  assert.equal(readOrigin(db, id).created, 7000);
  const saved = readOrigin(db, id);
  migrate(db);
  assert.deepEqual(readOrigin(db, id), saved);
});

test("players from before meet their robot once, and new ones already know it", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  // The database as version 17 had it.
  db.exec(`ALTER TABLE origins DROP COLUMN element; ALTER TABLE origins DROP COLUMN met;
 ALTER TABLE origins ADD COLUMN choice TEXT CHECK(choice IN ('kept','hatched'));
 ALTER TABLE pinmons ADD COLUMN genetics_version INTEGER NOT NULL DEFAULT 1;
 INSERT INTO profiles VALUES('github:1','kept'),('github:2','hatched'),('github:3','waiting');
 INSERT INTO pinmons(profile,best_half_xp,created_at) VALUES('github:1',9,1),('github:2',9,1);
 INSERT INTO origins(profile,elements,created,choice) VALUES
 ('github:1','["fire"]',5,'kept'),('github:2','["wind","water"]',6,'hatched'),('github:3','[]',7,'hatched');
 DROP TABLE pieces; DROP TABLE outfits; DROP TABLE feats;
 PRAGMA user_version=17;`);
  migrate(db);
  const origin = (n) => readOrigin(db, "github:" + n);
  assert.deepEqual(
    [1, 2, 3].map((n) => origin(n).met),
    [false, false, true],
  );
  assert.deepEqual(origin(2), {
    ...{ id: 2, created: 6, met: false },
    ...{ elements: ["wind", "water"], element: "wind" },
  });
  meetRobot(db, "github:1");
  assert.deepEqual(
    [1, 2].map((n) => origin(n).met),
    [true, false],
  );
  db.exec("INSERT INTO profiles VALUES('github:9','new')");
  rememberOrigin(db, "github:9", 1);
  assert.equal(origin(9).met, true);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("a pinmon wears one element that it learned, and starts with the first", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','a')");
  rememberOrigin(db, "github:1", 1);
  const worn = () => readOrigin(db, "github:1").element;
  assert.equal(worn(), null);
  assert(!chooseElement(db, "github:1", "fire"));
  db.exec(`UPDATE origins SET elements='["fire","water"]'`);
  assert.equal(worn(), "fire");
  assert(chooseElement(db, "github:1", "water"));
  assert.equal(worn(), "water");
  assert(!chooseElement(db, "github:1", "spirit"));
  assert.equal(worn(), "water");
  // The order that elements were learned in stays.
  assert.deepEqual(readOrigin(db, "github:1").elements, ["fire", "water"]);
  assert(!chooseElement(db, nick, "fire"));
});

test("elements are learned at each sync, fit the rank and stay", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','a')");
  const java = { name: "Java", bytes: 900000, paradigms: ["object-oriented"] },
    haskell = { name: "Haskell", bytes: 200000, paradigms: ["functional"] },
    c = { name: "C", bytes: 300000, paradigms: ["imperative"] };
  const rank = (level) =>
    db
      .prepare("UPDATE sparks SET spent=? WHERE profile='github:1'")
      .run(sparks.cost(level));
  const elements = (languages) => {
    saveSnapshot(
      db,
      "github:1",
      { total: 0, publicCommits: 1, languages },
      500,
    );
    return readOrigin(db, "github:1").elements;
  };
  // Without code there is nothing to learn from yet.
  assert.deepEqual(elements([]), []);
  // Below Silver, it takes the element of the most recent language.
  const all = [
    { ...java, usedAt: 1 },
    { ...haskell, usedAt: 9 },
    { ...c, usedAt: 5 },
  ];
  assert.deepEqual(elements(all), ["water"]);
  rank(29);
  assert.deepEqual(elements(all), ["water"]);
  // The Spark that reaches Silver teaches the next one without a sync.
  db.prepare("UPDATE sparks SET spent=?").run(sparks.cost(55) - 1);
  assert.equal(readSparks(db, "github:1", 500).level, 54);
  spendSpark(db, "github:1", "skyrunner", "silver", 500);
  assert.deepEqual(readOrigin(db, "github:1").elements, ["water", "fire"]);
  rank(350);
  assert.deepEqual(elements(all), ["water", "fire", "earth"]);
  // Losing languages takes nothing away.
  assert.deepEqual(elements([]), ["water", "fire", "earth"]);
  assert.deepEqual(elements([java]), ["water", "fire", "earth"]);
});

test("ranks replace stages, keep their dates and add to Sparks already spent", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  // The database as version 14 had it.
  db.exec(`DROP TABLE rank_history; DROP TABLE skills;
 ALTER TABLE origins DROP COLUMN element; ALTER TABLE origins DROP COLUMN met;
 ALTER TABLE origins ADD COLUMN choice TEXT;
 ALTER TABLE pinmons ADD COLUMN genetics_version INTEGER NOT NULL DEFAULT 1;
 ALTER TABLE pinmons ADD COLUMN stage TEXT NOT NULL DEFAULT '';
 CREATE TABLE stage_history(profile TEXT NOT NULL REFERENCES pinmons(profile),stage TEXT NOT NULL,
 earned_at INTEGER NOT NULL,half_xp INTEGER NOT NULL,revealed_at INTEGER,PRIMARY KEY(profile,stage)) STRICT;
 DROP TABLE pieces; DROP TABLE outfits; DROP TABLE feats;
 PRAGMA user_version=14;`);
  const stages = ["Intern", "Junior", "Mid-level", "Senior", "Specialist"];
  for (const [i, stage] of stages.entries()) {
    const profile = "github:" + (i + 1);
    db.prepare("INSERT INTO profiles VALUES(?,?)").run(profile, stage);
    db.prepare("INSERT INTO pinmons VALUES(?,7,1,1,?)").run(profile, stage);
    // The last stage was not shown yet.
    for (let at = 0; at <= i; at++)
      db.prepare("INSERT INTO stage_history VALUES(?,?,?,0,?)").run(
        profile,
        stages[at],
        at,
        at === i ? null : 50,
      );
  }
  db.exec(`INSERT INTO profiles VALUES('github:9','new');
 INSERT INTO sparks VALUES('github:2',80,3,4,12,5,1,2),('github:9',80,3,4,12,5,1,2)`);
  migrate(db);
  const level = (n) => readSparks(db, "github:" + n, 0).level;
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(level), [1, 55, 110, 200, 350, 5]);
  const { spent, balance, commits } = db
    .prepare("SELECT * FROM sparks WHERE profile='github:2'")
    .get();
  assert.deepEqual([spent, balance, commits], [235, 12, 80]);
  const history = (n) =>
    db
      .prepare(
        "SELECT rank,earned_at,revealed_at FROM rank_history WHERE profile=? ORDER BY rowid",
      )
      .all("github:" + n)
      .map(Object.values);
  assert.deepEqual(history(3), [
    ["Unranked", 0, 50],
    ["Iron", 1, 50],
    ["Silver", 1, 50],
    ["Gold", 2, null],
    ["Platinum", 2, null],
  ]);
  assert.deepEqual(history(5).at(-1), ["Master", 4, null]);
  assert.deepEqual(history(9), []);
  // The first sync after the upgrade counts from here and changes no level.
  saveSnapshot(db, "github:3", { total: 0, publicCommits: 9 }, 60);
  assert.equal(level(3), 110);
  assert.equal(history(3).length, 5);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("players start with the pieces of their languages and keep every one", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  const id = "github:4";
  db.exec(
    "INSERT INTO profiles VALUES('github:4','ana'),('github:5','old'),('nickname:x','x')",
  );
  const sync = (name, at) =>
    saveSnapshot(
      db,
      id,
      { total: 1, created: 9, languages: [{ name, bytes: 5 }] },
      at,
    );
  sync("Ruby", 100);
  const first = readPieces(db, id);
  assert(first.includes("head-scripting") && !first.includes("head-data"));
  assert.deepEqual(readOutfit(db, id), {});
  // Only owned pieces can be worn. A refused outfit changes nothing.
  assert.equal(chooseOutfit(db, id, { head: "scripting", chest: "" }), true);
  for (const bad of [
    { head: "data" },
    { tail: "" },
    { head: "scripting", x: "y" },
  ])
    assert.equal(chooseOutfit(db, id, bad), false);
  assert.deepEqual(readOutfit(db, id), { head: "scripting", chest: "" });
  // New languages add pieces. The old ones and the outfit stay.
  sync("SQL", 200);
  const more = readPieces(db, id);
  assert(more.includes("head-data"));
  assert(first.every((piece) => more.includes(piece)));
  assert.deepEqual(readOutfit(db, id), { head: "scripting", chest: "" });

  // The database as version 18 had it. Old snapshots only have the bytes.
  db.exec(
    "DROP TABLE pieces; DROP TABLE outfits; DROP TABLE feats; PRAGMA user_version=18;",
  );
  db.prepare("INSERT INTO public_snapshots VALUES(?,?,?)").run(
    ...["github:5", 50, '{"total":1,"languageBytes":{"Go":9}}'],
  );
  db.prepare("INSERT INTO public_snapshots VALUES(?,?,?)").run(
    ...["nickname:x", 50, '{"total":1,"languageBytes":{"Go":9}}'],
  );
  migrate(db);
  assert(readPieces(db, id).includes("head-data"));
  assert(readPieces(db, "github:5").includes("back-systems"));
  assert.deepEqual(readPieces(db, "nickname:x"), []);
  chooseOutfit(db, id, { head: "data" });
  deleteProfile(db, id);
  assert.deepEqual([readPieces(db, id), readOutfit(db, id)], [[], {}]);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("goals in the games give pieces once, and nothing is ever lost", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:4','ana'),('github:5','bo')");
  const id = "github:4",
    day = 86400000;
  const fresh = () => readFreshPieces(db, id);
  // The highest climb counts, and passing two goals gives both.
  assert.equal(recordFeat(db, id, "climb", 40, 1), true);
  assert.deepEqual(fresh(), []);
  recordFeat(db, id, "climb", 120, 2);
  const climbed = [
    ...["head-web", "head-systems", "forearms-web", "forearms-systems"],
  ];
  assert.deepEqual(fresh(), climbed);
  recordFeat(db, id, "climb", 60, 3);
  assert.equal(readCounts(db, id).climb, 120);
  // One day of care per day, with or without days between them.
  for (const at of [day, day + 5, 9 * day, 20 * day])
    recordFeat(db, id, "care", 1, at);
  assert.equal(readCounts(db, id).care, 3);
  assert(fresh().includes("forearms-apps") && !fresh().includes("legs-apps"));
  recordFeat(db, id, "trip-historical");
  recordFeat(db, id, "trip-historical");
  assert(fresh().includes("forearms-data"));
  for (const bad of [
    ...[
      ["climb", 0],
      ["climb", 1.5],
      ["climb", NaN],
      ["climb", 1e7],
    ],
    ...[["care", 5], ["trip-moon"], ["postcard-first-route"], [null]],
  ])
    assert.equal(recordFeat(db, id, ...bad), false, String(bad));
  // Seen pieces stay owned.
  seePieces(db, id, climbed);
  assert(fresh().every((piece) => !climbed.includes(piece)));
  assert(climbed.every((piece) => readPieces(db, id).includes(piece)));
  assert.deepEqual(readPieces(db, "github:5"), []);

  // The database as version 19 had it: postcards and online saves count.
  db.exec(`DROP TABLE feats; DROP TABLE pieces; CREATE TABLE pieces(
 profile TEXT NOT NULL, piece TEXT NOT NULL, got_at INTEGER NOT NULL, PRIMARY KEY(profile,piece)) STRICT;
 INSERT INTO pieces VALUES('github:5','head-web',1);
 INSERT INTO unlocks VALUES('github:5','iron-peaks',1),('github:5','pages',1);
 INSERT INTO profiles VALUES('nickname:x','x');
 INSERT INTO saves VALUES('github:5','r',7,'{"best":55}'),('github:4','r',7,'{"best":0}'),('nickname:x','r',7,'{"best":55}');
 PRAGMA user_version=19;`);
  migrate(db);
  assert.deepEqual(readCounts(db, "github:5"), {
    ...{ climb: 55, "postcard-iron-peaks": 1 },
  });
  assert.deepEqual(readFreshPieces(db, "github:5").sort(), [
    ...["head-systems", "right-data", "right-functional"],
  ]);
  assert.deepEqual(readCounts(db, id), {});
  assert.deepEqual(readPieces(db, "nickname:x"), []);
});
