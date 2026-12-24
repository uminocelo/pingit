import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createSync } from "./sync.mjs";
import { publicDataClient } from "./public-data.mjs";

const day = 86400000;
const key = "github:9";

// A synthetic GitHub account served through the real client and worker.
function setup(t, size) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let time = Date.parse("2026-12-01T00:00:00Z");
  const state = {
    repos: Array.from({ length: size }, (_, i) => ({
      id: i + 1,
      name: "r" + i,
      pushed_at: "2026-01-01T00:00:00Z",
      languages: { Go: 1 },
    })),
    fetched: [],
    budget: Infinity,
    status: 403,
  };
  const client = publicDataClient("mock", async (url) => {
    if (url.pathname.endsWith("/languages")) {
      if (state.budget-- <= 0)
        return new Response("", {
          status: state.status,
          headers: { "retry-after": "3600" },
        });
      const name = url.pathname.split("/")[3];
      state.fetched.push(name);
      return Response.json(state.repos.find((r) => r.name === name).languages);
    }
    const page = Number(url.searchParams.get("page"));
    return Response.json(
      state.repos.slice((page - 1) * 100, page * 100).map((repo) => ({
        id: repo.id,
        name: repo.name,
        pushed_at: repo.pushed_at,
        fork: false,
        private: false,
        visibility: "public",
        stargazers_count: 0,
        owner: { login: "cat", id: 9 },
      })),
    );
  });
  const start = () =>
    createSync(
      db,
      {
        configured: true,
        collectCommits: async () => ({ publicCommits: 0 }),
        collectRepositories: client.collectRepositories,
      },
      () => time,
    );
  const sync = start();
  db.prepare("INSERT INTO profiles VALUES(?,'cat')").run(key);
  return {
    db,
    state,
    start,
    sync,
    advance: (ms) => (time += ms),
    take: () => state.fetched.splice(0),
    cached: () =>
      db.prepare("SELECT count(*) AS n FROM repository_languages").get().n,
  };
}

test("a sync interrupted midway through 300 repositories resumes after restart", async (t) => {
  const f = setup(t, 300);
  f.state.budget = 150;
  f.sync.schedule(key);
  await f.sync.tick();
  const first = f.take();
  assert.equal(first.length, 150);
  assert.equal(f.sync.status(key).state, "waiting");
  assert.equal(f.sync.status(key).preview, null);

  f.state.budget = Infinity;
  f.advance(3600000);
  const restarted = f.start();
  await restarted.tick();
  const second = f.take();
  assert.equal(second.length, 150);
  assert.equal(new Set([...first, ...second]).size, 300);
  assert.equal(restarted.status(key).state, "ready");
  assert.equal(restarted.status(key).preview.xp.repositories, 1500);
  assert.deepEqual(restarted.pinmon(key).languages, [
    { name: "Go", bytes: 300, share: 1 },
  ]);
});

test("an interruption never replaces the last complete snapshot", async (t) => {
  const f = setup(t, 3);
  f.sync.schedule(key);
  await f.sync.tick();
  const before = f.sync.status(key);
  for (const repo of f.state.repos) {
    repo.pushed_at = "2026-12-01T12:00:00Z";
    repo.languages = { Go: 5, Elixir: 5 };
  }
  f.advance(day);
  f.state.budget = 1;
  f.sync.schedule(key);
  await f.sync.tick();
  assert.deepEqual(f.sync.status(key).preview, before.preview);
  assert.equal(f.sync.status(key).synced, before.synced);
});

test("later syncs fetch only changed repositories and forget hidden ones", async (t) => {
  const f = setup(t, 4);
  const sync = async (wait = day) => {
    f.advance(wait);
    f.sync.schedule(key);
    await f.sync.tick();
    assert.equal(f.sync.status(key).state, "ready");
    return f.take();
  };
  assert.equal((await sync()).length, 4);
  assert.deepEqual(await sync(), []);
  // A fresh push is read again until GitHub has had a day to recount.
  f.state.repos[1].pushed_at = "2026-12-03T23:00:00Z";
  f.state.repos[1].languages = { Elixir: 7 };
  assert.deepEqual(await sync(), ["r1"]);
  assert.deepEqual(await sync(), ["r1"]);
  assert.deepEqual(await sync(), []);
  assert.deepEqual(
    f.sync.pinmon(key).languages.map((l) => [l.name, l.bytes]),
    [
      ["Elixir", 7],
      ["Go", 3],
    ],
  );
  f.state.repos.pop();
  assert.deepEqual(await sync(), []);
  assert.equal(f.cached(), 3);
  assert.equal(f.sync.status(key).preview.xp.repositories, 15);
  assert.equal((await sync(31 * day)).length, 3);
});

test("rate limits that make progress do not use up retries", async (t) => {
  const f = setup(t, 50);
  f.sync.schedule(key);
  for (let window = 0; window < 5; window++) {
    f.state.budget = 10;
    await f.sync.tick();
    f.advance(3600000);
  }
  assert.equal(f.sync.status(key).state, "ready");
  assert.equal(f.take().length, 50);

  // Without progress the usual two retries still apply.
  f.state.repos.push({
    id: 99,
    name: "new",
    pushed_at: "2026-12-01T00:00:00Z",
    languages: {},
  });
  f.advance(day);
  f.sync.schedule(key);
  for (let i = 0; i < 3; i++) {
    f.state.budget = 0;
    assert.equal(f.sync.status(key).state, "queued");
    await f.sync.tick();
    f.advance(3600000);
  }
  assert.equal(f.sync.status(key).state, "failed");
});
