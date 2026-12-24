import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { clientAddress, createLimiter, proxyHops } from "./limits.mjs";
import { createSync } from "./sync.mjs";
import skills from "./skills.js";
import { evaluate, publicDataClient } from "./public-data.mjs";
import {
  deleteProfile,
  languageCache,
  migrate,
  onlineSaves,
  purgeNicknames,
  retainNickname,
  saveSnapshot,
  spendSpark,
  chooseSkills,
  chooseOutfit,
  recordFeat,
} from "./storage.mjs";

const day = 86400000;

test("limits reset per window and stay bounded", () => {
  let time = 0;
  const take = createLimiter(2, 60000, () => time, 2);
  assert.deepEqual([take("a"), take("a"), take("a")], [0, 0, 60]);
  assert.equal(take("b"), 0);
  time = 59001;
  assert.equal(take("a"), 1);
  time = 60000;
  assert.equal(take("a"), 0);
  take("c");
  take("d");
  assert.equal(take("d"), 0);
});

test("forwarded addresses count only behind configured proxies", () => {
  const from = (remoteAddress, forwarded, hops) =>
    clientAddress(
      {
        socket: { remoteAddress },
        headers: forwarded ? { "x-forwarded-for": forwarded } : {},
      },
      hops,
    );
  assert.equal(from("::ffff:10.0.0.1", "1.1.1.1", 0), "10.0.0.1");
  assert.equal(from("10.0.0.1", "6.6.6.6, 2.2.2.2", 1), "2.2.2.2");
  assert.equal(from("10.0.0.1", "6.6.6.6, 2.2.2.2, 10.0.0.9", 2), "2.2.2.2");
  assert.equal(from("10.0.0.1", "2.2.2.2", 2), "10.0.0.1");
  assert.equal(from("10.0.0.1", "nonsense", 1), "10.0.0.1");
  assert.equal(from("2001:db8:1:2:3:4:5:6", "", 0), "2001:db8:1:2::/64");
  assert.equal(from("2001:db8:1:2::9", "", 0), "2001:db8:1:2::/64");
  assert.equal(from("fe80::1%en0", "", 0), "fe80:0:0:0::/64");
  assert.equal(proxyHops(""), 0);
  assert.throws(() => proxyHops("true"));
});

function database(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  return db;
}
function populate(db, id, login) {
  db.prepare("INSERT INTO profiles VALUES(?,?)").run(id, login);
  db.prepare("INSERT INTO evolution_cache(profile) VALUES(?)").run(id);
  db.prepare("INSERT INTO sessions(hash,profile,expires) VALUES(?,?,?)").run(
    createHash("sha256").update(login).digest("hex"),
    id,
    Date.now() + day,
  );
  const data = {
    repositories: 1,
    stars: 1000,
    publicCommits: 5,
    languageBytes: { Go: 1 },
  };
  saveSnapshot(db, id, { ...data, ...evaluate(data) }, Date.now());
  languageCache(db, id).set(1, 1, { Go: 1 });
  onlineSaves(db).put(id, "", { best: 1 });
  if (id.startsWith("github:")) spendSpark(db, id, "skyrunner", "receipt");
  if (id.startsWith("github:")) chooseSkills(db, id, skills.empty);
  if (id.startsWith("github:")) chooseOutfit(db, id, { chest: "" });
  if (id.startsWith("github:")) recordFeat(db, id, "climb", 60);
  if (id.startsWith("github:"))
    db.prepare("INSERT INTO sharing VALUES(?,?,1,1)").run(
      id,
      login.padEnd(24, "x"),
    );
}
// Read the schema, so a new table cannot be forgotten in account deletion.
function owned(db, id) {
  const found = {};
  for (const { name } of db
    .prepare("SELECT name FROM sqlite_schema WHERE type='table'")
    .all()) {
    const column =
      name === "profiles"
        ? "id"
        : db
            .prepare("SELECT name FROM pragma_table_info(?)")
            .all(name)
            .find((c) => c.name === "profile")?.name;
    if (!column) continue;
    found[name] = db
      .prepare(`SELECT count(*) AS n FROM ${name} WHERE ${column}=?`)
      .get(id).n;
  }
  return found;
}

test("deletion removes every owned row and leaves other accounts alone", async (t) => {
  const db = database(t);
  populate(db, "github:1", "one");
  populate(db, "github:2", "two");
  const before = owned(db, "github:2");
  assert.ok(
    Object.entries(owned(db, "github:1")).every(
      ([table, n]) => n > 0 || table === "nickname_expiry",
    ),
  );
  // A sync already running when the account goes must not bring it back.
  let release;
  const s = createSync(db, {
    configured: true,
    collectCommits: () => new Promise((resolve) => (release = resolve)),
    collectRepositories: async () => ({
      repositories: 0,
      stars: 0,
      languageBytes: {},
    }),
  });
  s.schedule("github:1", true);
  const running = s.tick();
  deleteProfile(db, "github:1");
  release({ publicCommits: 1 });
  await running;
  assert.ok(Object.values(owned(db, "github:1")).every((n) => n === 0));
  assert.deepEqual(owned(db, "github:2"), before);
});

test("nicknames expire only after retention and without a live session", (t) => {
  const db = database(t);
  const now = Date.now();
  for (const name of ["idle", "live"]) {
    populate(db, "nickname:" + name, name);
    retainNickname(db, "nickname:" + name, now);
  }
  populate(db, "github:1", "one");
  assert.equal(purgeNicknames(db, now + 60 * day - 1), 0);
  db.prepare("UPDATE sessions SET expires=? WHERE profile='nickname:live'").run(
    now + 61 * day,
  );
  assert.equal(purgeNicknames(db, now + 60 * day), 1);
  assert.ok(Object.values(owned(db, "nickname:idle")).every((n) => n === 0));
  assert.equal(owned(db, "nickname:live").public_snapshots, 1);
  assert.equal(owned(db, "github:1").pinmons, 1);
});

test("nickname previews have a bounded queue and verified players go first", async (t) => {
  const db = database(t);
  const order = [];
  const s = createSync(db, {
    configured: true,
    collectCommits: async (login) => {
      order.push(login);
      return { publicCommits: 0 };
    },
    collectRepositories: async () => ({
      repositories: 0,
      stars: 0,
      languageBytes: {},
    }),
  });
  const add = (id, login) =>
    db.prepare("INSERT INTO profiles VALUES(?,?)").run(id, login);
  for (let i = 0; i < 51; i++) {
    add("nickname:n" + i, "n" + i);
    s.schedule("nickname:n" + i);
  }
  assert.equal(s.status("nickname:n49").state, "queued");
  assert.equal(s.status("nickname:n50").state, "busy");
  add("github:1", "owner");
  assert.equal(s.schedule("github:1").state, "queued");
  await s.tick();
  await s.tick();
  assert.equal(order[0], "owner");
  assert.match(order[1], /^n\d+$/);
  assert.equal(s.schedule("nickname:n50").state, "queued");
});

test("previews leave a fifth of GitHub's allowance to verified players", async (t) => {
  const reset = Math.floor(Date.now() / 1000) + 600;
  let remaining = 1001;
  const client = publicDataClient("mock", async (url) => {
    remaining--;
    return Response.json(
      url.pathname.endsWith("/repos")
        ? [1, 2, 3].map((id) => ({
            id,
            name: "r" + id,
            fork: false,
            private: false,
            visibility: "public",
            stargazers_count: 0,
            owner: { login: "cat", id: 9 },
          }))
        : { Go: 1 },
      {
        headers: {
          "x-ratelimit-limit": "5000",
          "x-ratelimit-remaining": String(remaining),
          "x-ratelimit-reset": String(reset),
        },
      },
    );
  });
  await assert.rejects(
    client.collectRepositories("cat"),
    (e) => e.reserved && e.resetAt === reset,
  );
  assert.equal(remaining, 999);
  assert.equal((await client.collectRepositories("cat", 9)).repositories, 3);

  // The preview waits. The queue stays open for verified players.
  const db = database(t);
  for (const id of ["nickname:cat", "github:9"])
    db.prepare("INSERT INTO profiles VALUES(?,'cat')").run(id);
  const s = createSync(db, {
    configured: true,
    collectCommits: async () => ({ publicCommits: 0 }),
    collectRepositories: client.collectRepositories,
  });
  s.schedule("nickname:cat");
  await s.tick();
  assert.equal(s.status("nickname:cat").state, "waiting");
  assert.equal(s.status("nickname:cat").retryAt, reset * 1000);
  s.schedule("github:9");
  await s.tick();
  assert.equal(s.status("github:9").state, "ready");
});

test("HTTP limits, health and account deletion", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pingit-hosting-"));
  const http = createServer();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const origin = "http://127.0.0.1:" + http.address().port;
  const file = join(dir, "test.sqlite");
  const db = new DatabaseSync(file);
  migrate(db);
  populate(db, "github:1", "one");
  Object.assign(process.env, {
    APP_URL: origin,
    DB_PATH: file,
    GITHUB_CLIENT_ID: "fixture",
    GITHUB_CLIENT_SECRET: "fixture",
    GITHUB_DATA_TOKEN: "",
    TRUST_PROXY: "1",
  });
  const { createPingitServer } = await import("./server.mjs?hosting");
  http.on("request", createPingitServer().listeners("request")[0]);
  t.after(() => {
    http.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const call = (path, method = "GET", headers = {}, body) =>
    fetch(origin + path, {
      method,
      redirect: "manual",
      headers: { origin, ...headers },
      body,
    });
  assert.equal((await call("/healthz")).status, 200);

  const enter = (address) =>
    call(
      "/auth/nickname",
      "POST",
      { "x-forwarded-for": address },
      new URLSearchParams({ login: "guest" }),
    );
  for (let i = 0; i < 20; i++)
    assert.equal((await enter("6.6.6." + i + ", 1.1.1.1")).status, 303);
  const blocked = await enter("7.7.7.7, 1.1.1.1");
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  assert.match(await blocked.text(), /Too many sign-ins/);
  assert.equal(
    (await call("/auth/login", "GET", { "x-forwarded-for": "1.1.1.1" })).status,
    429,
  );
  assert.equal((await enter("1.1.1.2")).status, 303);

  const cookie = "pingo_sid=one";
  const profile = { "x-pingit-profile": "github:1" };
  let last;
  for (let i = 0; i < 121; i++)
    last = await call("/api/evolution", "POST", { cookie });
  assert.equal(last.status, 429);

  const remove = (headers, method = "DELETE") =>
    call("/api/account", method, headers);
  const card = "/p/" + "one".padEnd(24, "x") + "/card.svg";
  assert.equal((await call(card)).status, 200);
  assert.equal((await remove(profile)).status, 401);
  assert.equal((await remove({ cookie, ...profile }, "POST")).status, 405);
  assert.equal(
    (await remove({ cookie, ...profile, origin: "https://example.com" }))
      .status,
    403,
  );
  assert.equal(
    (await remove({ cookie, "x-pingit-profile": "github:2" })).status,
    409,
  );
  const guest = (await enter("1.1.1.3")).headers
    .get("set-cookie")
    .split(";")[0];
  assert.equal(
    (await remove({ cookie: guest, "x-pingit-profile": "nickname:guest" }))
      .status,
    403,
  );
  assert.equal(owned(db, "github:1").pinmons, 1);
  assert.equal((await remove({ cookie, ...profile })).status, 204);
  assert.ok(Object.values(owned(db, "github:1")).every((n) => n === 0));
  assert.equal((await call(card)).status, 404);
  assert.equal(
    (await (await call("/api/session", "GET", { cookie })).json()).user,
    null,
  );
});
