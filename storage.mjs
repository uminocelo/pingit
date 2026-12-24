import { randomBytes } from "node:crypto";
import { stages } from "./evolution/progression.mjs";
import { routes } from "./evolution/atlas.mjs";
import {
  pinmonArmor,
  pinmonElements,
  pinmonPieces,
} from "./pinmon-core/index.mjs";
import sparks from "./sparks.js";
import skills from "./skills.js";
import goals from "./goals.js";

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

function halfPoints(total) {
  const half = total * 2;
  if (typeof total !== "number" || !Number.isSafeInteger(half) || half < 0)
    throw Error("Invalid snapshot XP");
  return half;
}
// The cache is replaceable. Only verified identities earn lasting progress.
function keepBest(db, profile, total, synced) {
  if (!/^github:[1-9][0-9]*$/.test(profile)) return;
  db.prepare(
    `INSERT INTO pinmons(profile,best_half_xp,created_at)
 VALUES(?,?,?) ON CONFLICT(profile) DO UPDATE SET
 best_half_xp=max(best_half_xp,excluded.best_half_xp)`,
  ).run(profile, halfPoints(total), synced);
}
// Before ranks, total XP set the stage. Only the upgrade to version 2 uses this.
function awardStages(db, profile, total, synced) {
  if (!/^github:[1-9][0-9]*$/.test(profile)) return;
  const half = halfPoints(total);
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

// What a pinmon comes from. GitHub never changes the ID or the date
// an account was created, so a player has the same pinmon in every Pingit. The
// date may arrive after the player does. Elements are only ever added.
export function rememberOrigin(db, profile, created = null) {
  if (!/^github:[1-9][0-9]*$/.test(profile)) return;
  db.prepare(
    `INSERT INTO origins(profile,created,elements) VALUES(?,?,'[]')
 ON CONFLICT(profile) DO UPDATE SET created=coalesce(created,excluded.created)`,
  ).run(profile, Number.isSafeInteger(created) && created > 0 ? created : null);
}
// Wears the medal of an element that the pinmon has learned.
export function chooseElement(db, profile, element) {
  if (!readOrigin(db, profile)?.elements.includes(element)) return false;
  db.prepare("UPDATE origins SET element=? WHERE profile=?").run(
    element,
    profile,
  );
  return true;
}
export const meetRobot = (db, profile) =>
  db.prepare("UPDATE origins SET met=1 WHERE profile=?").run(profile);
export function readOrigin(db, profile) {
  const row = db.prepare("SELECT * FROM origins WHERE profile=?").get(profile);
  const elements = JSON.parse(row?.elements ?? "[]");
  return row
    ? {
        id: Number(profile.slice(7)),
        created: row.created,
        elements,
        // The medal that the player wears, or the first element learned.
        element: elements.includes(row.element)
          ? row.element
          : (elements[0] ?? null),
        met: row.met === 1,
      }
    : null;
}
// The rank decides how many elements fit.
function learnElements(db, profile, { languages, created }, now) {
  if (!profile.startsWith("github:")) return;
  rememberOrigin(db, profile, created);
  if (!languages) return;
  const [, , room] = sparks.ranks[readSparks(db, profile).rank];
  const known = readOrigin(db, profile).elements;
  const learned = pinmonElements.learn(languages, known, room);
  if (learned.length > known.length)
    db.prepare("UPDATE origins SET elements=? WHERE profile=?").run(
      JSON.stringify(learned),
      profile,
    );
  givePieces(db, profile, languages, learned, now);
}
// Players keep every piece they got, even when their languages change.
function givePieces(db, profile, languages, elements, now) {
  const give = db.prepare(
    "INSERT INTO pieces(profile,piece,got_at) VALUES(?,?,?) ON CONFLICT(profile,piece) DO NOTHING",
  );
  for (const id of pinmonPieces.starter(
    pinmonArmor.strongest(languages),
    elements,
  ))
    give.run(profile, id, now);
}
export const readPieces = (db, profile) =>
  db
    .prepare("SELECT piece FROM pieces WHERE profile=? ORDER BY rowid")
    .all(profile)
    .map(({ piece }) => piece);
export const readOutfit = (db, profile) =>
  JSON.parse(
    db.prepare("SELECT worn FROM outfits WHERE profile=?").get(profile)?.worn ??
      "{}",
  );
// How far a player is in every goal of the games.
export function readCounts(db, profile) {
  const counts = {};
  for (const { kind, n } of db
    .prepare("SELECT kind,n FROM feats WHERE profile=?")
    .all(profile))
    counts[kind] = n;
  for (const { reward } of db
    .prepare("SELECT reward FROM unlocks WHERE profile=?")
    .all(profile))
    if (routes.some(([id]) => id === reward)) counts["postcard-" + reward] = 1;
  return counts;
}
// Gives the pieces of every goal reached. Pieces that are new wait until the
// player has seen them.
export function awardGoals(db, profile, now = Date.now()) {
  const counts = readCounts(db, profile);
  const give = db.prepare(
    "INSERT INTO pieces VALUES(?,?,?,1) ON CONFLICT(profile,piece) DO NOTHING",
  );
  for (const goal of goals.list)
    if (goals.done(goal, counts))
      for (const piece of goal.pieces) give.run(profile, piece, now);
}
// Keeps what a browser reports: the highest climb, one day of care per day, or
// a trip with Maxi. Returns false when it makes no sense.
export function recordFeat(db, profile, kind, n = 1, now = Date.now()) {
  if (
    !goals.reported.has(kind) ||
    !(Number.isSafeInteger(n) && n >= 1 && n <= 1e6) ||
    (kind !== "climb" && n !== 1)
  )
    return false;
  transaction(db, () => {
    const old = db
      .prepare("SELECT n,at FROM feats WHERE profile=? AND kind=?")
      .get(profile, kind);
    const again =
      kind === "climb"
        ? old?.n >= n
        : old && (kind !== "care" || sparks.day(old.at) >= sparks.day(now));
    if (again) return;
    db.prepare("INSERT OR REPLACE INTO feats VALUES(?,?,?,?)").run(
      ...[profile, kind, kind === "care" ? (old?.n ?? 0) + 1 : n, now],
    );
    awardGoals(db, profile, now);
  });
  return true;
}
export const readFreshPieces = (db, profile) =>
  db
    .prepare(
      "SELECT piece FROM pieces WHERE profile=? AND fresh=1 ORDER BY rowid",
    )
    .all(profile)
    .map(({ piece }) => piece);
export const seePieces = (db, profile, pieces) =>
  db
    .prepare(
      "UPDATE pieces SET fresh=0 WHERE profile=? AND piece IN (SELECT value FROM json_each(?))",
    )
    .run(profile, JSON.stringify(pieces));
// Replaces the whole outfit. Places that it leaves out are automatic.
export function chooseOutfit(db, profile, outfit) {
  if (!pinmonPieces.allowed(outfit, readPieces(db, profile))) return false;
  db.prepare("INSERT OR REPLACE INTO outfits VALUES(?,?)").run(
    profile,
    JSON.stringify(outfit),
  );
  return true;
}

const sparkFields = Object.keys(sparks.start());
function sparkState(db, profile) {
  return (
    db
      .prepare(`SELECT ${sparkFields} FROM sparks WHERE profile=?`)
      .get(profile) ?? sparks.start()
  );
}
const keepSparks = (db, profile, state) =>
  db
    .prepare(
      `INSERT OR REPLACE INTO sparks(profile,${sparkFields}) VALUES(?${",?".repeat(sparkFields.length)})`,
    )
    .run(profile, ...sparkFields.map((field) => state[field]));
export const readSparks = (db, profile, now = Date.now()) =>
  sparks.view(sparkState(db, profile), sparks.day(now));
function earnSparks(db, profile, { publicCommits }, synced) {
  if (!profile.startsWith("github:") || publicCommits === undefined) return;
  const state = sparkState(db, profile);
  keepSparks(
    db,
    profile,
    sparks.earn(state, publicCommits, sparks.day(synced)),
  );
}
function recordRanks(db, profile, now) {
  if (!profile.startsWith("github:")) return;
  const record = db.prepare(
    "INSERT INTO rank_history(profile,rank,earned_at) VALUES(?,?,?) ON CONFLICT(profile,rank) DO NOTHING",
  );
  const { rank } = readSparks(db, profile, now);
  for (const [name] of sparks.ranks.slice(0, rank + 1))
    record.run(profile, name, now);
}
// Spends one Spark in a game. The game makes a new receipt for each spend and
// repeats it when it retries, so a lost answer never costs a second Spark.
// Returns null when there is no Spark left.
export function spendSpark(db, profile, game, receipt, now = Date.now()) {
  let result = null;
  transaction(db, () => {
    const find = db.prepare(
      "SELECT spent FROM spark_spends WHERE profile=? AND receipt=?",
    );
    let spend = find.get(profile, receipt);
    if (!spend) {
      const state = sparks.spend(sparkState(db, profile), sparks.day(now));
      if (!state) return;
      keepSparks(db, profile, state);
      db.prepare("INSERT INTO spark_spends VALUES(?,?,?,?,?)").run(
        profile,
        receipt,
        game,
        now,
        state.spent,
      );
      spend = state;
      recordRanks(db, profile, now);
      // A new rank may have room for one more element.
      const synced = db
        .prepare("SELECT snapshot FROM public_snapshots WHERE profile=?")
        .get(profile);
      if (synced) learnElements(db, profile, JSON.parse(synced.snapshot), now);
    }
    result = {
      ...readSparks(db, profile, now),
      gained: sparks.level(spend.spent) - sparks.level(spend.spent - 1),
    };
  });
  return result;
}

function skillLimits(db, profile, now) {
  const count = (query) => db.prepare(query).get(profile).n;
  return {
    level: readSparks(db, profile, now).level,
    elements: readOrigin(db, profile)?.elements ?? [],
    counts: {
      postcards: count(
        `SELECT count(*) AS n FROM unlocks WHERE profile=? AND reward IN (${routes.map(([id]) => `'${id}'`)})`,
      ),
      keeper: count(
        "SELECT count(*) AS n FROM spark_spends WHERE profile=? AND game='tamagotchi'",
      ),
    },
  };
}
export function readSkills(db, profile, now = Date.now()) {
  const row = db
    .prepare("SELECT learned,equipped,class,role FROM skills WHERE profile=?")
    .get(profile);
  const saved = row
    ? {
        ...row,
        learned: JSON.parse(row.learned),
        equipped: JSON.parse(row.equipped),
      }
    : skills.empty;
  return skills.view(skillLimits(db, profile, now), saved);
}
// Replaces every choice at once, so skills can be swapped for free. A new class
// must be one that is offered. Returns null when the build is not allowed.
export function chooseSkills(
  db,
  profile,
  build,
  offered = [],
  now = Date.now(),
) {
  const limits = skillLimits(db, profile, now);
  const { points, class: current } = readSkills(db, profile, now);
  if (
    !skills.allowed(build, { ...limits, points }) ||
    ![null, current, ...offered].includes(build.class)
  )
    return null;
  db.prepare(
    "INSERT OR REPLACE INTO skills(profile,learned,equipped,class,role) VALUES(?,?,?,?,?)",
  ).run(
    profile,
    JSON.stringify(build.learned),
    JSON.stringify(build.equipped),
    build.class,
    build.role,
  );
  return readSkills(db, profile, now);
}

// A nickname session lasts 30 days. Keep its data 30 more after that.
const nicknameRetention = 60 * 86400000;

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
      awardStages(db, row.profile, row.total, row.synced);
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
  // Nickname previews expire. Existing ones get a full retention period.
  (db) => {
    db.exec(`CREATE TABLE nickname_expiry(
      profile TEXT PRIMARY KEY REFERENCES profiles(id) CHECK(profile LIKE 'nickname:%'),
      expires INTEGER NOT NULL
    ) STRICT;`);
    db.prepare(
      "INSERT INTO nickname_expiry SELECT id,? FROM profiles WHERE id LIKE 'nickname:%'",
    ).run(Date.now() + nicknameRetention);
  },
  // Language bytes per repository let an interrupted sync continue.
  (db) =>
    db.exec(`CREATE TABLE repository_languages(
      profile TEXT NOT NULL REFERENCES profiles(id),
      repository INTEGER NOT NULL,
      pushed_at INTEGER NOT NULL,
      fetched_at INTEGER NOT NULL,
      languages TEXT NOT NULL CHECK(json_valid(languages)),
      PRIMARY KEY(profile,repository)
    ) STRICT;`),
  // Belongs to this Pingit, not to a player.
  (db) =>
    db.exec(
      "CREATE TABLE server_keys(name TEXT PRIMARY KEY, value BLOB NOT NULL) STRICT;",
    ),
  // Optional online saves. A row exists only while the player keeps it on.
  (db) =>
    db.exec(`CREATE TABLE saves(
      profile TEXT PRIMARY KEY REFERENCES profiles(id),
      revision TEXT NOT NULL,
      saved_at INTEGER NOT NULL,
      card TEXT NOT NULL CHECK(json_valid(card))
    ) STRICT;`),
  // Earlier sign-ins were not recorded, so the first sync stands in for them.
  // Elements wait for the next sync, which knows when languages were used.
  (db) => {
    db.exec(`CREATE TABLE origins(
      profile TEXT PRIMARY KEY REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      first_login INTEGER NOT NULL,
      seed TEXT NOT NULL,
      elements TEXT NOT NULL CHECK(json_valid(elements))
    ) STRICT;`);
    for (const { id, created } of db
      .prepare(
        `SELECT id,created_at AS created FROM profiles
 LEFT JOIN pinmons ON pinmons.profile=id WHERE id LIKE 'github:%'`,
      )
      .all())
      db.prepare("INSERT INTO origins VALUES(?,?,'','[]')").run(
        id,
        created ?? Date.now(),
      );
  },
  // Players from before are asked whether to keep their first pinmon.
  (db) =>
    db.exec(
      "ALTER TABLE origins ADD COLUMN choice TEXT CHECK(choice IN ('kept','hatched'))",
    ),
  // The date GitHub created the account replaces the first login and the seed.
  // It arrives with the next sign-in or sync.
  (db) =>
    db.exec(`ALTER TABLE origins DROP COLUMN first_login;
 ALTER TABLE origins DROP COLUMN seed;
 ALTER TABLE origins ADD COLUMN created INTEGER;`),
  // Sparks and levels. The next sync counts the commits a player already has.
  (db) =>
    db.exec(`CREATE TABLE sparks(
      profile TEXT PRIMARY KEY REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      commits INTEGER,
      day INTEGER NOT NULL,
      used INTEGER NOT NULL,
      balance INTEGER NOT NULL CHECK(balance>=0),
      freeDay INTEGER NOT NULL,
      freeUsed INTEGER NOT NULL,
      spent INTEGER NOT NULL CHECK(spent>=0)
    ) STRICT;
    CREATE TABLE spark_spends(
      profile TEXT NOT NULL REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      receipt TEXT NOT NULL,
      game TEXT NOT NULL,
      at INTEGER NOT NULL,
      spent INTEGER NOT NULL,
      PRIMARY KEY(profile,receipt)
    ) STRICT;`),
  // Ranks replace stages. Current players start at the first level of the rank
  // that wears their stage's body, and keep the dates.
  (db) => {
    db.exec(`CREATE TABLE rank_history(
      profile TEXT NOT NULL REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      rank TEXT NOT NULL,
      earned_at INTEGER NOT NULL,
      revealed_at INTEGER,
      PRIMARY KEY(profile,rank)
    ) STRICT;`);
    const levels = [1, 55, 110, 200, 350];
    const give = db.prepare(`INSERT INTO sparks VALUES(?,NULL,0,0,0,0,0,?)
 ON CONFLICT(profile) DO UPDATE SET spent=spent+excluded.spent`);
    const reached = db.prepare(
      "SELECT earned_at,revealed_at FROM stage_history WHERE profile=? AND stage=?",
    );
    const record = db.prepare("INSERT INTO rank_history VALUES(?,?,?,?)");
    for (const { profile, stage } of db
      .prepare("SELECT profile,stage FROM pinmons")
      .all()) {
      const start = levels[stages.findIndex(([name]) => name === stage)];
      give.run(profile, sparks.cost(start));
      for (const [rank, from] of sparks.ranks) {
        if (from > start) break;
        // Iron and Gold had no stage. They came on the way to the next one.
        const [name] = stages[levels.findIndex((level) => level >= from)];
        const { earned_at, revealed_at } = reached.get(profile, name);
        record.run(profile, rank, earned_at, revealed_at);
      }
    }
    db.exec("DROP TABLE stage_history; ALTER TABLE pinmons DROP COLUMN stage;");
  },
  // What a player chose in the skill tree.
  (db) =>
    db.exec(`CREATE TABLE skills(
      profile TEXT PRIMARY KEY REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      learned TEXT NOT NULL CHECK(json_valid(learned))
    ) STRICT;`),
  // The skills taken into a match, the class and the role.
  (db) =>
    db.exec(`ALTER TABLE skills ADD COLUMN equipped TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(equipped));
 ALTER TABLE skills ADD COLUMN class TEXT;
 ALTER TABLE skills ADD COLUMN role TEXT;`),
  // Every pinmon is a robot. Players from before see the change once, and
  // anyone may wear another element.
  (db) =>
    db.exec(`ALTER TABLE origins ADD COLUMN element TEXT;
 ALTER TABLE origins ADD COLUMN met INTEGER NOT NULL DEFAULT 1;
 UPDATE origins SET met=0 WHERE profile IN (SELECT profile FROM pinmons);
 ALTER TABLE origins DROP COLUMN choice;
 ALTER TABLE pinmons DROP COLUMN genetics_version;`),
  // The armor that players own and wear. Everyone starts with the pieces of
  // their languages and elements.
  (db) => {
    db.exec(`CREATE TABLE pieces(
      profile TEXT NOT NULL REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      piece TEXT NOT NULL,
      got_at INTEGER NOT NULL,
      PRIMARY KEY(profile,piece)
    ) STRICT;
    CREATE TABLE outfits(
      profile TEXT PRIMARY KEY REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      worn TEXT NOT NULL CHECK(json_valid(worn))
    ) STRICT;`);
    for (const { profile, synced, snapshot } of db
      .prepare(
        "SELECT profile,synced,snapshot FROM public_snapshots WHERE profile LIKE 'github:%'",
      )
      .all()) {
      // The oldest snapshots only have the bytes of each language.
      const { languageBytes, languages } = JSON.parse(snapshot);
      const code =
        languages ??
        Object.entries(languageBytes ?? {}).map(([name, bytes]) => ({
          name,
          bytes,
        }));
      const { elements } = readOrigin(db, profile) ?? { elements: [] };
      givePieces(db, profile, code, elements, synced);
    }
  },
  // Goals in the games give pieces. Postcards and the best climb of an online
  // save count from before.
  (db) => {
    db.exec(`CREATE TABLE feats(
      profile TEXT NOT NULL REFERENCES profiles(id) CHECK(profile LIKE 'github:%'),
      kind TEXT NOT NULL,
      n INTEGER NOT NULL CHECK(n>0),
      at INTEGER NOT NULL,
      PRIMARY KEY(profile,kind)
    ) STRICT;
    ALTER TABLE pieces ADD COLUMN fresh INTEGER NOT NULL DEFAULT 0;`);
    db.exec(`INSERT INTO feats SELECT profile,'climb',best,saved_at FROM
 (SELECT profile,saved_at,CAST(json_extract(card,'$.best') AS INTEGER) AS best
 FROM saves WHERE profile LIKE 'github:%') WHERE best BETWEEN 1 AND 1000000`);
    for (const { id } of db
      .prepare("SELECT id FROM profiles WHERE id LIKE 'github:%'")
      .all())
      awardGoals(db, id);
  },
];

export function retainNickname(db, profile, now = Date.now()) {
  db.prepare(
    "INSERT INTO nickname_expiry VALUES(?,?) ON CONFLICT(profile) DO UPDATE SET expires=excluded.expires",
  ).run(profile, now + nicknameRetention);
}

// GitHub may take a while to recount languages after a push, so a result is
// final only when fetched a day later. Everything is refreshed monthly.
const settled = 86400000,
  maxAge = 30 * 86400000;
// Set resuming when retrying a job, to reuse what it fetched before stopping.
export function languageCache(db, profile, now = Date.now, resuming = false) {
  const read = db.prepare(
    "SELECT pushed_at,fetched_at,languages FROM repository_languages WHERE profile=? AND repository=?",
  );
  const write = db.prepare(
    `INSERT INTO repository_languages VALUES(?,?,?,?,?)
 ON CONFLICT(profile,repository) DO UPDATE SET
 pushed_at=excluded.pushed_at,fetched_at=excluded.fetched_at,languages=excluded.languages`,
  );
  const prune = db.prepare(
    "DELETE FROM repository_languages WHERE profile=? AND repository NOT IN (SELECT value FROM json_each(?))",
  );
  return {
    saved: 0,
    get(repository, pushedAt) {
      const row = read.get(profile, repository);
      if (!row || row.pushed_at !== pushedAt) return null;
      const age = now() - row.fetched_at;
      const final = row.fetched_at - pushedAt >= settled && age < maxAge;
      return final || (resuming && age < settled)
        ? JSON.parse(row.languages)
        : null;
    },
    set(repository, pushedAt, languages) {
      write.run(
        profile,
        repository,
        pushedAt,
        now(),
        JSON.stringify(languages),
      );
      this.saved++;
    },
    // Forget repositories that were deleted, made private or transferred.
    keep: (repositories) => prune.run(profile, JSON.stringify(repositories)),
  };
}

// Writes must name the revision they replace. Revisions are random, so one
// from a deleted save or a restored backup can never match a different save.
export function onlineSaves(db, now = Date.now) {
  const read = db.prepare("SELECT * FROM saves WHERE profile=?");
  const get = (profile) => {
    const row = read.get(profile);
    return row
      ? {
          revision: row.revision,
          savedAt: row.saved_at,
          save: JSON.parse(row.card),
        }
      : null;
  };
  return {
    get,
    // Returns null when another device saved first.
    put(profile, expected, save) {
      let result = null;
      transaction(db, () => {
        const current = get(profile);
        if ((current?.revision ?? "") !== expected) return;
        result = {
          revision: randomBytes(12).toString("base64url"),
          savedAt: Math.max(now(), (current?.savedAt ?? 0) + 1),
          best: Math.max(save.best, current?.save.best ?? 0),
        };
        db.prepare(
          `INSERT INTO saves VALUES(?,?,?,?) ON CONFLICT(profile) DO UPDATE SET
 revision=excluded.revision,saved_at=excluded.saved_at,card=excluded.card`,
        ).run(
          profile,
          result.revision,
          result.savedAt,
          JSON.stringify({ ...save, best: result.best }),
        );
      });
      return result;
    },
    remove: (profile) =>
      db.prepare("DELETE FROM saves WHERE profile=?").run(profile),
  };
}

// Children first. Every table that references a profile must be listed.
function erase(db, profile) {
  for (const table of [
    "sessions",
    "sharing",
    "unlocks",
    "rank_history",
    "origins",
    "pinmons",
    "public_snapshots",
    "evolution_cache",
    "nickname_expiry",
    "repository_languages",
    "saves",
    "sparks",
    "spark_spends",
    "skills",
    "pieces",
    "outfits",
    "feats",
  ])
    db.prepare("DELETE FROM " + table + " WHERE profile=?").run(profile);
  db.prepare("DELETE FROM profiles WHERE id=?").run(profile);
}
export function deleteProfile(db, profile) {
  transaction(db, () => erase(db, profile));
}
export function purgeNicknames(db, now = Date.now()) {
  const expired = db
    .prepare(
      `SELECT profile FROM nickname_expiry n WHERE expires<=? AND NOT EXISTS
 (SELECT 1 FROM sessions s WHERE s.profile=n.profile AND s.expires>?) LIMIT 500`,
    )
    .all(now, now);
  if (expired.length)
    transaction(db, () => {
      for (const { profile } of expired) erase(db, profile);
    });
  return expired.length;
}

export function migrate(db) {
  // Overwrite deleted rows instead of leaving them in free pages.
  db.exec("PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON");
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

// Retain one comparison, never a nested chain of previous snapshots.
// A changed annual count describes a revision in GitHub's reported total,
// not necessarily commits made since the previous sync.
function compareSyncs(db, profile, current) {
  if (!profile.startsWith("github:") || !current.xp) return null;
  const row = db
    .prepare("SELECT synced,snapshot FROM public_snapshots WHERE profile=?")
    .get(profile);
  if (!row) return null;
  const previous = JSON.parse(row.snapshot);
  const before = Date.parse(previous.asOf),
    after = Date.parse(current.asOf);
  const known = Number.isFinite(before) && Number.isFinite(after);
  if (known && after < before)
    throw Error("Contribution cutoff moved backwards");
  if (!previous.xp) return null;
  const xp = {};
  for (const key of [
    "repositories",
    "stars",
    "commits",
    "languages",
    "pages",
    "profile",
  ]) {
    if (!Number.isFinite(previous.xp[key]) || !Number.isFinite(current.xp[key]))
      return null;
    xp[key] = current.xp[key] - previous.xp[key];
  }
  const years = [];
  if (Array.isArray(previous.years) && Array.isArray(current.years)) {
    const prior = new Map(previous.years.map((y) => [y.year, y.commits]));
    for (const { year, commits } of current.years) {
      const delta = commits - (prior.get(year) ?? 0);
      if (!delta) continue;
      // Closed years have the same upper bound even on a later sync.
      const yearEnd = Date.UTC(year + 1, 0, 1) - 1000;
      const window = !known
        ? "unknown"
        : Math.min(before, yearEnd) === Math.min(after, yearEnd)
          ? "same"
          : "advanced";
      years.push({ year, delta, window });
    }
  }
  return {
    since: row.synced,
    cutoffs: known ? { previous: previous.asOf, current: current.asOf } : null,
    total: current.total - previous.total,
    xp,
    years,
  };
}

export function saveSnapshot(db, profile, snapshot, synced) {
  transaction(db, () => {
    const comparison = compareSyncs(db, profile, snapshot);
    db.prepare(
      `INSERT INTO public_snapshots(profile,snapshot,synced) VALUES(?,?,?)
 ON CONFLICT(profile) DO UPDATE SET snapshot=excluded.snapshot,synced=excluded.synced`,
    ).run(profile, JSON.stringify({ ...snapshot, comparison }), synced);
    keepBest(db, profile, snapshot.total, synced);
    recordRanks(db, profile, synced);
    awardBadges(db, profile, snapshot, synced);
    learnElements(db, profile, snapshot, synced);
    earnSparks(db, profile, snapshot, synced);
    db.prepare(
      "UPDATE evolution_cache SET due=NULL,attempts=0,failure=NULL WHERE profile=?",
    ).run(profile);
  });
}
