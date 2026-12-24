import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createSync } from "./sync.mjs";
import { publicDataClient } from "./public-data.mjs";
const minute = 60000,
  day = 1440 * minute;
const key = "github:42";
function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE profiles(id TEXT PRIMARY KEY, login TEXT); INSERT INTO profiles VALUES('github:42','cat'),('nickname:cat','cat')",
  );
  let time = 1700000000000,
    calls = 0;
  const client = {
    configured: true,
    async collectCommits() {
      calls++;
      return { publicCommits: 5 };
    },
    async collectRepositories() {
      return { repositories: 1, stars: 1, languageBytes: { Go: 1 } };
    },
  };
  return {
    client,
    db,
    start: () => createSync(db, client, () => time),
    advance: (ms) => (time += ms),
    calls: () => calls,
  };
}
test("concurrent sessions, restart, TTL and manual cooldown", async (t) => {
  const f = setup(t);
  let s = f.start();
  assert.equal(s.schedule(key).state, "queued");
  const first = s.tick();
  assert.equal(s.schedule(key, true).state, "syncing");
  await Promise.all([first, s.tick()]);
  assert.equal(f.calls(), 1);
  s = f.start();
  assert.equal(s.status(key).preview.total, 24.5);
  assert.equal(s.status("nickname:cat").preview, null);
  f.advance(5 * minute - 1);
  assert.equal(s.schedule(key, true).state, "ready");
  f.advance(1);
  assert.equal(s.schedule(key, true).state, "queued");
  await s.tick();
  f.advance(day - 1);
  assert.equal(s.schedule(key).state, "ready");
  f.advance(1);
  assert.equal(s.schedule(key).state, "queued");
  await s.tick();
  assert.equal(f.calls(), 3);
});
test("mid-history rate limit keeps last snapshot, pauses all accounts and retries once", async (t) => {
  const f = setup(t);
  let s = f.start();
  s.schedule(key);
  await s.tick();
  const initial = s.status(key);
  f.advance(day);
  const original = f.client.collectCommits;
  let attempts = 0;
  f.client.collectCommits = async () => {
    if (++attempts === 1)
      throw Object.assign(Error(), { status: 429, retryAfter: "120" });
    return original();
  };
  s.schedule(key);
  await s.tick();
  s = f.start();
  const waiting = s.status(key);
  assert.equal(waiting.state, "waiting");
  assert.equal(waiting.stale, true);
  assert.equal(waiting.synced, initial.synced);
  assert.deepEqual(waiting.preview, initial.preview);
  s.schedule("nickname:cat");
  f.advance(119999);
  await s.tick();
  assert.equal(attempts, 1);
  f.advance(1);
  await s.tick();
  await s.tick();
  await s.tick();
  assert.equal(attempts, 3);
  assert.equal(s.status(key).state, "ready");
  assert.equal(s.status("nickname:cat").state, "ready");
});
test("invalid or partial data never creates a zero snapshot", async (t) => {
  const f = setup(t);
  const s = f.start();
  f.client.collectRepositories = async () => {
    throw Error("partial");
  };
  s.schedule(key);
  await s.tick();
  assert.equal(s.status(key).state, "failed");
  assert.equal(s.status(key).preview, null);
  f.client.configured = false;
  assert.equal(s.schedule(key).state, "unavailable");
});
test("GraphQL rate limit returned with HTTP 200 preserves reset time", async () => {
  const c = publicDataClient("mock", async () =>
    Response.json(
      { errors: [{ type: "RATE_LIMITED" }] },
      {
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": "1800000000",
        },
      },
    ),
  );
  await assert.rejects(
    c.collectCommits("cat"),
    (e) => e.status === 429 && e.resetAt === "1800000000",
  );
});

test("complete syncs cross each boundary exactly once and retain Specialist after loss and recovery", async (t) => {
  const f = setup(t),
    s = f.start();
  let commits = 0,
    stars = 0;
  f.client.collectCommits = async () => ({ publicCommits: commits });
  f.client.collectRepositories = async () => ({
    stars,
    repositories: 0,
    languageBytes: {},
  });
  async function sync(points) {
    commits = points * 2;
    f.advance(day);
    s.schedule(key);
    await s.tick();
    return s.pinmon(key);
  }
  const thresholds = [0, 500, 2500, 12500, 20000];
  const names = ["Intern", "Junior", "Mid-level", "Senior", "Specialist"];
  for (const [i, xp] of thresholds.entries()) {
    if (i) assert.equal((await sync(xp - 0.5)).earned.stage, names[i - 1]);
    const current = await sync(xp);
    assert.equal(current.earned.stage, names[i]);
    assert.deepEqual(
      current.history.map((h) => h.stage),
      names.slice(0, i + 1),
    );
  }
  stars = 5;
  const peak = await sync(20000.5);
  assert.equal(peak.earned.total, 20075.5);
  stars = 0;
  assert.equal((await sync(20000.5)).earned.total, 20075.5);
  stars = 5;
  assert.deepEqual((await sync(20000.5)).history, peak.history);
  assert.equal((await sync(21000)).earned.total, 21075);
});

test("a complete sync teaches elements from the languages it collected", async (t) => {
  const f = setup(t);
  const commits = f.client.collectCommits;
  f.client.collectCommits = async (...args) => ({
    ...(await commits(...args)),
    created: 1300000000000,
  });
  f.client.collectRepositories = async () => ({
    repositories: 1,
    stars: 1,
    languageBytes: { Java: 900, Haskell: 90 },
    languages: [
      { name: "Java", bytes: 900, paradigms: ["object-oriented"], usedAt: 1 },
      { name: "Haskell", bytes: 90, paradigms: ["functional"], usedAt: 2 },
    ],
  });
  const s = f.start();
  assert.deepEqual(s.pinmon(key).origin.elements, []);
  assert.equal(s.pinmon("nickname:cat").origin, null);
  s.schedule(key);
  await s.tick();
  const { origin, languages } = s.pinmon(key);
  assert.equal(origin.id, 42);
  assert.equal(origin.created, 1300000000000);
  assert.equal(origin.polyglot, false);
  assert.deepEqual(origin.elements, ["water"]);
  assert.equal("usedAt" in languages[0], false);
  // A restart reads the same origin.
  assert.deepEqual(f.start().pinmon(key).origin, origin);
});
test("worker metrics report outcomes and duration without identity or provider data", async (t) => {
  const f = setup(t);
  const s = f.start();
  assert.equal(await s.tick(), undefined);
  for (const outcome of ["success", "incomplete", "rate-limit"]) {
    f.advance(day);
    f.client.collectCommits = async () => {
      f.advance(250);
      if (outcome !== "success")
        throw Object.assign(Error("sensitive fixture"), {
          status: outcome === "rate-limit" ? 429 : 400,
        });
      return { publicCommits: 1 };
    };
    s.schedule(key, true);
    assert.deepEqual(await s.tick(), { outcome, durationMs: 250 });
  }
});

test("only complete verified syncs advance the XP comparison, including revised commit years", async (t) => {
  const f = setup(t);
  let s = f.start();
  async function refresh(profile = key) {
    f.advance(day);
    s.schedule(profile, true);
    await s.tick();
    return s.pinmon(profile);
  }
  f.client.collectCommits = async () => ({
    publicCommits: 1000,
    years: [{ year: 2024, commits: 1000 }],
  });
  const first = await refresh();
  assert.equal(first.comparison, null);
  f.client.collectCommits = async () => ({
    publicCommits: 1005,
    years: [
      { year: 2024, commits: 1003 },
      { year: 2025, commits: 2 },
    ],
  });
  const repos = f.client.collectRepositories;
  f.client.collectRepositories = async () => ({ ...(await repos()), stars: 0 });
  const second = await refresh();
  assert.equal(second.earned.total, first.earned.total);
  assert.deepEqual(second.comparison, {
    since: first.synced,
    cutoffs: null,
    total: -12.5,
    xp: {
      repositories: 0,
      stars: -15,
      commits: 2.5,
      languages: 0,
      pages: 0,
      profile: 0,
    },
    years: [
      { year: 2024, delta: 3, window: "unknown" },
      { year: 2025, delta: 2, window: "unknown" },
    ],
  });
  s = f.start();
  assert.deepEqual(s.pinmon(key).comparison, second.comparison);
  const saved = f.client.collectRepositories;
  f.client.collectRepositories = async () => {
    throw Error("partial");
  };
  assert.deepEqual((await refresh()).comparison, second.comparison);
  f.client.collectRepositories = saved;
  const third = await refresh();
  assert.equal(third.comparison.since, second.synced);
  assert.equal(third.comparison.total, 0);
  assert.deepEqual(third.comparison.years, []);
  await refresh("nickname:cat");
  assert.equal((await refresh("nickname:cat")).comparison, null);
});

test("replaying a cutoff revises totals once, separates closed years and rejects older coverage", async (t) => {
  const f = setup(t);
  const s = f.start();
  const cutoff = "2025-04-15T00:00:00Z",
    later = "2025-04-16T00:00:00Z";
  // Synthetic recorded annual counts. Sync timestamps intentionally differ
  // even when the contribution cutoff is identical.
  async function replay(asOf, closed, active) {
    f.advance(day);
    f.client.collectCommits = async () => ({
      asOf,
      publicCommits: closed + active,
      years: [
        { year: 2024, commits: closed },
        { year: 2025, commits: active },
      ],
    });
    s.schedule(key, true);
    await s.tick();
    return s.pinmon(key);
  }
  const first = await replay(cutoff, 300, 695);
  const revised = await replay(cutoff, 300, 700);
  assert.deepEqual(revised.comparison.cutoffs, {
    previous: cutoff,
    current: cutoff,
  });
  assert.deepEqual(revised.comparison.years, [
    { year: 2025, delta: 5, window: "same" },
  ]);
  assert.equal(revised.earned.total - first.earned.total, 2.5);
  const unchanged = await replay(cutoff, 300, 700);
  assert.deepEqual(unchanged.comparison.years, []);
  assert.equal(unchanged.comparison.total, 0);
  assert.deepEqual(unchanged.earned, revised.earned);
  const advanced = await replay(later, 298, 702);
  assert.deepEqual(advanced.comparison.cutoffs, {
    previous: cutoff,
    current: later,
  });
  assert.deepEqual(advanced.comparison.years, [
    { year: 2024, delta: -2, window: "same" },
    { year: 2025, delta: 2, window: "advanced" },
  ]);
  assert.equal(advanced.comparison.total, 0);
  const stale = await replay(cutoff, 300, 50000);
  assert.equal(stale.failure, "incomplete");
  assert.equal(stale.synced, advanced.synced);
  assert.deepEqual(stale.comparison, advanced.comparison);
  assert.deepEqual(stale.earned, advanced.earned);
  assert.deepEqual(stale.history, advanced.history);
});
