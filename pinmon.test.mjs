import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, saveSnapshot } from "./storage.mjs";
import { evaluate } from "./public-data.mjs";

test("pinmon API isolates identities, returns earned progress and queues refresh without GitHub I/O", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pinmon-api-"));
  const file = join(dir, "api.sqlite");
  const db = new DatabaseSync(file);
  migrate(db);
  const verified = "github:77",
    nick = "nickname:alice";
  const now = Date.now();
  for (const [profile, login] of [
    [verified, "alice"],
    [nick, "alice"],
    ["github:8", "other"],
  ]) {
    db.prepare("INSERT INTO profiles VALUES(?,?)").run(profile, login);
    db.prepare("INSERT INTO evolution_cache(profile) VALUES(?)").run(profile);
    db.prepare("INSERT INTO sessions(hash,profile,expires) VALUES(?,?,?)").run(
      createHash("sha256").update(profile.split(":")[1]).digest("hex"),
      profile,
      now + 60000,
    );
  }
  function persist(profile, stars, time) {
    const input = {
      stars,
      repositories: 2,
      publicCommits: 3,
      created: 1300000000000,
      languageBytes: { Elixir: 90, Go: 10 },
    };
    saveSnapshot(db, profile, { ...input, ...evaluate(input) }, time);
  }
  persist(verified, 40, now - 1);
  persist(verified, 1, now);
  persist(nick, 2000, now);
  db.prepare("INSERT INTO unlocks VALUES (?,?,?)").run(
    verified,
    "first-route",
    now,
  );
  const origin = "http://localhost:3000";
  Object.assign(process.env, {
    DB_PATH: file,
    GITHUB_DATA_TOKEN: "test-only",
    APP_URL: origin,
  });
  const { createPingitServer } = await import("./server.mjs");
  const server = createPingitServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/pinmon";
  function call(key = "", path = "", method = "GET", source = origin) {
    return fetch(base + path, {
      method,
      headers: { cookie: "pingo_sid=" + key, origin: source },
    });
  }
  const read = async (key) => (await call(key)).json();
  assert.equal((await call()).status, 401);
  assert.equal((await call("", "/refresh", "POST")).status, 401);
  assert.equal((await call("77", "/refresh")).status, 405);
  assert.equal((await call("77", "", "POST")).status, 405);
  assert.equal(
    (await call("77", "/refresh", "POST", "https://unrelated.example")).status,
    403,
  );
  assert.equal((await read("8")).preview, null);
  const [a, b] = await Promise.all([read("77"), read("77")]);
  assert.deepEqual(a, b);
  assert.equal(a.genetics.version, 1);
  assert.equal((await read("8")).genetics, null);
  assert.equal(a.synced, now);
  assert.equal(a.preview.total, 30.5);
  assert.equal(a.preview.xp.commits, 1.5);
  assert.deepEqual(a.earned, { total: 615.5 });
  assert.equal(a.languages[0].share, 0.9);
  assert(a.traits.paradigms["functional programming"] > 0);
  assert.deepEqual(a.unlocks, [{ reward: "first-route", unlockedAt: now }]);
  const spoof = await call("alice", "/refresh?profile=github:77", "POST");
  assert.equal(spoof.status, 202);
  const preview = await spoof.json();
  assert.equal(preview.state, "queued");
  assert.equal(preview.verified, false);
  assert.equal(preview.genetics, null);
  assert.equal(preview.earned, null);
  assert.deepEqual(preview.unlocks, []);
  assert.deepEqual(await read("77"), a);
  const refresh = await call("77", "/refresh", "POST");
  assert.equal(refresh.status, 202);
  const queued = await refresh.json();
  assert.equal(queued.state, "queued");
  assert.deepEqual(queued.earned, a.earned);
  assert.deepEqual(queued, await read("77"));
  assert.equal((await call("77", "/refresh", "POST")).status, 202);
  persist(verified, 2000, now + 1);
  const final = await read("77");
  assert.deepEqual(final.genetics, a.genetics);
  assert.ok(final.earned.total > 30000);
  assert.equal(final.sparks.rank, 0);
  assert.equal((await call("77", "/refresh", "POST")).status, 200);

  db.prepare("UPDATE sparks SET spent=? WHERE profile=?").run(377, verified);
  persist(verified, 2000, now + 2);
  function seen(key, rank, source = origin) {
    return fetch(base + "/reveal?rank=" + encodeURIComponent(rank), {
      method: "POST",
      headers: {
        cookie: "pingo_sid=" + key,
        origin: source,
        "X-Pingit-Profile": verified,
      },
    });
  }
  assert.equal((await seen("alice", "Unranked")).status, 403);
  assert.equal((await seen("77", "Iron", "https://example.com")).status, 403);
  assert.equal((await seen("77", "unknown")).status, 400);
  assert.equal((await seen("77", "Platinum")).status, 400);
  assert.equal((await seen("77", "Iron")).status, 204);
  const partial = (await read("77")).history;
  assert.deepEqual(
    partial.map((row) => !!row.revealedAt),
    [true, true, false, false],
  );
  await seen("77", "Iron");
  assert.deepEqual((await read("77")).history, partial);
  await seen("77", "Gold");
  assert((await read("77")).history.every((row) => row.revealedAt));
  assert.deepEqual((await read("alice")).history, []);

  const hatch = (key, choice, source = origin, profile = verified) =>
    fetch(base + "/hatch?choice=" + choice, {
      method: "POST",
      headers: {
        cookie: "pingo_sid=" + key,
        origin: source,
        "X-Pingit-Profile": profile,
      },
    }).then(({ status }) => status);
  const born = (await read("77")).origin;
  assert.deepEqual([born.hatched, born.asked], [false, false]);
  assert.equal(await hatch("", "hatch"), 401);
  assert.equal(await hatch("alice", "hatch"), 403);
  assert.equal(await hatch("77", "hatch", "https://example.com"), 403);
  assert.equal(await hatch("77", "hatch", origin, "github:1"), 409);
  assert.equal(await hatch("77", "eat"), 400);
  assert.equal((await call("77", "/hatch?choice=hatch")).status, 405);
  assert.deepEqual((await read("77")).origin, born);
  assert.equal(await hatch("77", "keep"), 204);
  assert.equal((await read("77")).origin.hatched, false);
  assert.equal(await hatch("77", "hatch"), 204);
  assert.equal(await hatch("77", "keep"), 409);
  const after = await read("77");
  assert.deepEqual(after.origin, { ...born, hatched: true, asked: true });
  assert.deepEqual(after.earned, final.earned);
});
