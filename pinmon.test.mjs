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
  assert.equal(typeof a.armor.head, "string");
  assert.equal((await read("8")).armor, null);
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
  assert.equal(preview.origin, null);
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
  assert.deepEqual(final.origin, a.origin);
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

  const send = (key, path, source = origin, profile = verified) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        cookie: "pingo_sid=" + key,
        origin: source,
        "X-Pingit-Profile": profile,
      },
    }).then(({ status }) => status);
  db.prepare("UPDATE origins SET met=0,elements=? WHERE profile=?").run(
    '["fire","water"]',
    verified,
  );
  const before = (await read("77")).origin;
  assert.deepEqual([before.met, before.element], [false, "fire"]);
  for (const path of [
    "/element?element=water",
    "/met",
    "/outfit?head=functional",
    "/feat?kind=climb&n=60",
    "/seen?pieces=head-web",
  ]) {
    assert.equal(await send("", path), 401);
    assert.equal(await send("alice", path), 403);
    assert.equal(await send("77", path, "https://example.com"), 403);
    assert.equal(await send("77", path, origin, "github:1"), 409);
    assert.equal((await call("77", path)).status, 405);
  }
  // Only a learned element has a medal.
  for (const name of ["wind", "metal", ""])
    assert.equal(await send("77", "/element?element=" + name), 400);
  assert.deepEqual((await read("77")).origin, before);
  assert.equal(await send("77", "/element?element=water"), 204);
  assert.equal(await send("77", "/met"), 204);
  const after = await read("77");
  assert.deepEqual(after.origin, { ...before, element: "water", met: true });
  assert.deepEqual(after.earned, final.earned);
  // Only owned pieces can be worn, and nobody sees another player's.
  assert.deepEqual(after.outfit, {});
  const [own] = after.pieces.filter((id) => id.startsWith("head-"));
  const kind = own.slice(5);
  assert.equal(await send("77", `/outfit?head=${kind}&chest=`), 204);
  for (const bad of ["head=gold", "tail=web", "head=" + kind + "&__proto__=x"])
    assert.equal(await send("77", "/outfit?" + bad), 400);
  assert.deepEqual((await read("77")).outfit, { head: kind, chest: "" });
  assert.equal((await read("alice")).outfit, null);
  assert.equal(await send("77", "/feat?kind=climb&n=60"), 204);
  for (const bad of ["kind=climb", "kind=climb&n=x", "kind=tail", ""])
    assert.equal(
      await send("77", "/feat?" + bad),
      bad === "kind=climb" ? 204 : 400,
    );
  const { counts, fresh } = await read("77");
  assert.equal(counts.climb, 60);
  assert(fresh.includes("head-web"));
  assert.equal(await send("77", "/seen?pieces=" + fresh), 204);
  assert.deepEqual((await read("77")).fresh, []);
  assert.deepEqual((await read("alice")).fresh, []);
  assert.equal(await send("77", "/outfit"), 204);
  assert.deepEqual((await read("77")).outfit, {});
});
