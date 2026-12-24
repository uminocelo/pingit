import { deriveGenetics } from "./evolution/genetics.mjs";
import { stages, languageTraits } from "./evolution/progression.mjs";
import {
  languageCache,
  migrate,
  readOrigin,
  readSparks,
  saveSnapshot,
} from "./storage.mjs";
import { evaluate } from "./public-data.mjs";

const nicknameQueue = 50;
const minute = 60000,
  day = 24 * 60 * minute;
// Single Compose server. Jobs stay queued in SQLite until one complete
// snapshot replaces the old one, including across container restarts.
export function createSync(db, client, now = Date.now) {
  migrate(db);
  const read = db.prepare(
    "SELECT * FROM evolution_cache LEFT JOIN public_snapshots USING(profile) WHERE profile=?",
  );
  const pause = db.prepare("SELECT until FROM github_pause");
  const enqueue =
    db.prepare(`INSERT INTO evolution_cache(profile,due,cooldown) VALUES(?,?,?)
 ON CONFLICT(profile) DO UPDATE SET due=excluded.due,cooldown=excluded.cooldown,failure=NULL,attempts=0`);
  const next =
    db.prepare(`SELECT c.profile,p.login,c.attempts,c.failure FROM evolution_cache c JOIN profiles p ON p.id=c.profile
 WHERE c.due<=? ORDER BY c.profile LIKE 'github:%' DESC,c.due LIMIT 1`);
  const queued = db.prepare(
    "SELECT count(*) AS n FROM evolution_cache WHERE due IS NOT NULL AND profile LIKE 'nickname:%'",
  );
  // Previews are open to anyone, so they cannot crowd out verified players.
  const full = (profile) =>
    !profile.startsWith("github:") && queued.get().n >= nicknameQueue;
  const failure = db.prepare(
    "UPDATE evolution_cache SET due=?,attempts=attempts+?,failure=? WHERE profile=?",
  );
  const defer = db.prepare("UPDATE github_pause SET until=?");
  let active = null;
  const pet = db.prepare(
    "SELECT best_half_xp,stage,genetics_version FROM pinmons WHERE profile=?",
  );
  const rewards = db.prepare(
    "SELECT reward,unlocked_at AS unlockedAt FROM unlocks WHERE profile=? ORDER BY unlocked_at,reward",
  );

  const history = db.prepare(
    "SELECT stage,earned_at AS earnedAt,revealed_at AS revealedAt FROM stage_history WHERE profile=? ORDER BY rowid",
  );
  const acknowledge = db.prepare(
    "UPDATE stage_history SET revealed_at=? WHERE profile=? AND stage IN (SELECT value FROM json_each(?)) AND revealed_at IS NULL",
  );
  function acknowledgeReveal(profile, stage) {
    const index = stages.findIndex(([name]) => name === stage);
    if (index < 0 || !history.all(profile).some((row) => row.stage === stage))
      return false;
    acknowledge.run(
      now(),
      profile,
      JSON.stringify(stages.slice(0, index + 1).map(([name]) => name)),
    );
    return true;
  }
  function pinmon(profile) {
    const row = read.get(profile);
    const data = row?.snapshot ? JSON.parse(row.snapshot) : null;
    const verified = profile.startsWith("github:");
    const stored = verified ? pet.get(profile) : null;
    let earned = null;
    if (stored) {
      const total = stored.best_half_xp / 2;
      const next = stages.find(([, threshold]) => threshold > total);
      earned = {
        total,
        stage: stored.stage,
        remaining: next ? next[1] - total : 0,
        nextStage: next?.[0] ?? null,
      };
    }
    // Preserve the atlas metadata used at collection time until a new
    // complete sync. Fall back to the evaluator for legacy byte-only data.
    const languages = data ? (data.languages ?? evaluate(data).languages) : [];
    const traits = data ? languageTraits(languages) : null;
    const genetics =
      stored && traits
        ? deriveGenetics(
            Number(profile.slice(7)),
            stored.genetics_version,
            traits,
          )
        : null;
    const unlocks = verified ? rewards.all(profile) : [];
    const origin = verified ? readOrigin(db, profile) : null;
    return {
      ...status(profile, row, data),
      verified,
      // What a generated pinmon is drawn from.
      origin: origin && {
        ...origin,
        polyglot: unlocks.some(({ reward }) => reward === "languages-10"),
      },
      sparks: verified ? readSparks(db, profile, now()) : null,
      thresholds: stages.map(([, minimum]) => minimum),
      earned,
      comparison: verified ? (data?.comparison ?? null) : null,
      languages: languages.map(({ name, bytes, share }) => ({
        name,
        bytes,
        share,
      })),
      traits,
      genetics,
      history: stored ? history.all(profile) : [],
      readmeChecked:
        data?.hasProfile !== true || typeof data?.hasReadme === "boolean",
      unlocks,
    };
  }
  function status(
    profile,
    row = read.get(profile),
    data = row?.snapshot ? JSON.parse(row.snapshot) : null,
  ) {
    const time = now();
    const blockedUntil = pause.get().until;
    const waiting = row?.due != null;
    const retryAt = waiting ? Math.max(row.due, blockedUntil) : blockedUntil;
    const state = !client.configured
      ? "unavailable"
      : profile === active
        ? "syncing"
        : waiting
          ? retryAt > time
            ? "waiting"
            : "queued"
          : (row?.synced == null || time - row.synced >= day) && full(profile)
            ? "busy"
            : row?.failure
              ? "failed"
              : row?.synced != null
                ? "ready"
                : "empty";

    return {
      state,
      synced: row?.synced ?? null,
      stale: !!data && (!!row.failure || time - row.synced >= day),
      failure: row?.failure ?? null,
      retryAt: retryAt > time ? retryAt : null,
      refreshAt: Math.max(row?.cooldown ?? 0, blockedUntil),
      preview: data
        ? {
            total: data.total,
            stage: data.stage,
            xp: data.xp,
            remaining: data.remaining,
          }
        : null,
    };
  }
  function schedule(profile, manual = false) {
    const row = read.get(profile),
      time = now();
    if (
      client.configured &&
      row?.due == null &&
      !(row?.cooldown > time) &&
      !full(profile) &&
      (manual || row?.synced == null || time - row.synced >= day)
    ) {
      enqueue.run(profile, time, time + 5 * minute);
    }
    return status(profile);
  }
  async function tick() {
    if (active || !client.configured || pause.get().until > now()) return;
    const job = next.get(now());
    if (!job) return;
    const { login, profile, attempts } = job;
    const cache = languageCache(db, profile, now, job.failure !== null);
    active = profile;
    const started = now();
    let outcome = "success";
    try {
      const expected = profile.startsWith("github:")
        ? Number(profile.slice(7))
        : null;
      const history = await client.collectCommits(login, now(), expected);
      const repos = await client.collectRepositories(login, expected, cache);
      const input = { ...history, ...repos };
      const result = evaluate(input);
      const { xp, total, stage, remaining } = result;
      // The collected list also knows when each language was last used.
      const languages = repos.languages ?? result.languages;
      const snapshot = { ...input, xp, total, stage, remaining, languages };
      saveSnapshot(db, profile, snapshot, now());
    } catch (error) {
      const limited = error.status === 429 || error.status === 403;
      const retryable =
        limited ||
        error.reserved ||
        error.status >= 500 ||
        error.name === "TimeoutError" ||
        error.cause?.code;
      const time = now();
      const waitUntil = Math.max(
        time + minute * 2 ** attempts,
        time + (Number(error.retryAfter) || 0) * 1000,
        (Number(error.resetAt) || 0) * 1000,
      );
      if (limited) defer.run(waitUntil);
      outcome = limited || error.reserved ? "rate-limit" : "incomplete";
      // Large accounts may need several rate limit windows. Pauses that still
      // made progress do not use up a retry.
      const advanced = (limited || error.reserved) && cache.saved > 0;
      failure.run(
        retryable && (advanced || attempts < 2) ? waitUntil : null,
        advanced ? 0 : 1,
        outcome,
        profile,
      );
    } finally {
      active = null;
    }
    // Only aggregate timing and outcome leave the worker.
    return { outcome, durationMs: Math.max(0, now() - started) };
  }
  return { schedule, status, tick, pinmon, acknowledgeReveal };
}
