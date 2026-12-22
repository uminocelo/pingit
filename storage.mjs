import { stages } from "./evolution/progression.mjs";

function transaction(db, write) {
  db.exec("BEGIN IMMEDIATE");
  try {
    write();
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

// The cache is replaceable. Only verified identities earn lasting progress.
function award(db, profile, total, synced) {
  if (!/^github:[1-9][0-9]*$/.test(profile)) return;
  const half = total * 2;
  if (typeof total !== "number" || !Number.isSafeInteger(half) || half < 0)
    throw Error("Invalid snapshot XP");
  const earned = stages.filter(([, threshold]) => threshold * 2 <= half);
  const stage = earned.at(-1)[0];
  db.prepare(
    `INSERT INTO pinmons(profile,best_half_xp,stage,created_at)
 VALUES(?,?,?,?) ON CONFLICT(profile) DO UPDATE SET
 best_half_xp=excluded.best_half_xp,stage=excluded.stage
 WHERE excluded.best_half_xp>pinmons.best_half_xp`,
  ).run(profile, half, stage, synced);
  const record =
    db.prepare(`INSERT INTO stage_history(profile,stage,earned_at,half_xp)
 VALUES(?,?,?,?) ON CONFLICT(profile,stage) DO NOTHING`);
  for (const [name] of earned) record.run(profile, name, synced, half);
}

function awardBadges(db, profile, data, synced) {
  if (!/^github:[1-9][0-9]*$/.test(profile)) return;
  const insert = db.prepare(
    "INSERT INTO unlocks(profile,reward,unlocked_at) VALUES(?,?,?) ON CONFLICT(profile,reward) DO NOTHING",
  );
  const languageCount = data.languages?.length ?? (data.xp?.languages ?? 0) / 2;
  for (const [reward, earned] of [
    ["pages", data.hasPages === true],
    ["readme", data.hasProfile === true && data.hasReadme === true],
    ["stars-100", data.stars >= 100],
    ["stars-1000", data.stars >= 1000],
    ["languages-10", languageCount >= 10],
    ["commits-1000", data.publicCommits >= 1000],
  ])
    if (earned) insert.run(profile, reward, synced);
}

const migrations = [
  // Adopt the unversioned M1 schema without replacing active sessions.
  (db) =>
    db.exec(`
 CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, login TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, profile TEXT REFERENCES profiles(id), state TEXT, verifier TEXT, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS expiration ON sessions(expires);
 CREATE TABLE IF NOT EXISTS evolution_cache(
   profile TEXT PRIMARY KEY REFERENCES profiles(id),
   snapshot TEXT, synced INTEGER, cooldown INTEGER NOT NULL DEFAULT 0,
   due INTEGER, attempts INTEGER NOT NULL DEFAULT 0, failure TEXT
 );
 CREATE TABLE IF NOT EXISTS github_pause(singleton INTEGER PRIMARY KEY CHECK(singleton=1), until INTEGER NOT NULL);
 INSERT OR IGNORE INTO github_pause VALUES(1,0);
 CREATE INDEX IF NOT EXISTS evolution_due ON evolution_cache(due);
 `),
  (db) => {
    db.exec(`
 CREATE TABLE public_snapshots(
   profile TEXT PRIMARY KEY REFERENCES profiles(id),
   synced INTEGER NOT NULL,
   snapshot TEXT NOT NULL CHECK(json_valid(snapshot))
 ) STRICT;
 CREATE TABLE pinmons(
   profile TEXT PRIMARY KEY REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
   best_half_xp INTEGER NOT NULL CHECK(best_half_xp>=0),
   stage TEXT NOT NULL,
   genetics_version INTEGER NOT NULL DEFAULT 1,
   created_at INTEGER NOT NULL
 ) STRICT;
 CREATE TABLE stage_history(
   profile TEXT NOT NULL REFERENCES pinmons(profile),
   stage TEXT NOT NULL,
   earned_at INTEGER NOT NULL,
   half_xp INTEGER NOT NULL CHECK(half_xp>=0),
   PRIMARY KEY(profile,stage)
 ) STRICT;
 CREATE TABLE unlocks(
   profile TEXT NOT NULL REFERENCES pinmons(profile),
   reward TEXT NOT NULL,
   unlocked_at INTEGER NOT NULL,
   PRIMARY KEY(profile,reward)
 ) STRICT;
 INSERT INTO public_snapshots(profile,synced,snapshot)
 SELECT profile,synced,snapshot FROM evolution_cache WHERE snapshot IS NOT NULL;
 ALTER TABLE evolution_cache DROP COLUMN snapshot;
 ALTER TABLE evolution_cache DROP COLUMN synced;
 `);
    const snapshots = db.prepare(
      "SELECT profile,synced,json_extract(snapshot,'$.total') AS total FROM public_snapshots",
    );
    for (const row of snapshots.iterate())
      award(db, row.profile, row.total, row.synced);
  },
  (db) => db.exec("ALTER TABLE stage_history ADD COLUMN revealed_at INTEGER"),
  // A verified player can finish a route before the first GitHub sync.
  (db) =>
    db.exec(`
    CREATE TABLE profile_unlocks(
      profile TEXT NOT NULL REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      reward TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      PRIMARY KEY(profile,reward)
    ) STRICT;
    INSERT INTO profile_unlocks SELECT * FROM unlocks;
    DROP TABLE unlocks;
    ALTER TABLE profile_unlocks RENAME TO unlocks;
  `),
  // Only the most recent complete snapshot survives from before badges.
  (db) => {
    for (const row of db
      .prepare(
        "SELECT profile,snapshot,synced FROM public_snapshots WHERE profile LIKE 'github:%'",
      )
      .iterate()) {
      awardBadges(db, row.profile, JSON.parse(row.snapshot), row.synced);
    }
  },
  (db) =>
    db.exec(`CREATE TABLE sharing(
    profile TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE CHECK(profile LIKE 'github:%'),
    slug TEXT NOT NULL UNIQUE,
    handle INTEGER NOT NULL CHECK(handle IN (0,1)),
    xp INTEGER NOT NULL CHECK(xp IN (0,1))
  ) STRICT;`),
];

export function migrate(db) {
  db.exec("PRAGMA foreign_keys=ON");
  transaction(db, () => {
    const { user_version: version } = db.prepare("PRAGMA user_version").get();
    if (version > migrations.length)
      throw Error("Unsupported future Pingit schema");
    for (let i = version; i < migrations.length; i++) {
      migrations[i](db);
      db.exec("PRAGMA user_version=" + (i + 1));
    }
  });
}

export function saveSnapshot(db, profile, snapshot, synced) {
  transaction(db, () => {
    db.prepare(
      `INSERT INTO public_snapshots(profile,snapshot,synced) VALUES(?,?,?)
 ON CONFLICT(profile) DO UPDATE SET snapshot=excluded.snapshot,synced=excluded.synced`,
    ).run(profile, JSON.stringify(snapshot), synced);
    award(db, profile, snapshot.total, synced);
    awardBadges(db, profile, snapshot, synced);
    db.prepare(
      "UPDATE evolution_cache SET due=NULL,attempts=0,failure=NULL WHERE profile=?",
    ).run(profile);
  });
}
