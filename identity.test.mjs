import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { saveSnapshot } from "./storage.mjs";
import { evaluate } from "./public-data.mjs";

test("GitHub ownership survives rename and restart, isolated from nickname sessions", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pingit-test-"));
  const http = createServer();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const origin = "http://127.0.0.1:" + http.address().port;
  Object.assign(process.env, {
    APP_URL: origin,
    DB_PATH: join(dir, "test.sqlite"),
    GITHUB_CLIENT_ID: "fixture",
    GITHUB_DATA_TOKEN: "",
    GITHUB_CLIENT_SECRET: "fixture",
  });
  const request = global.fetch;
  t.after(() => {
    http.close();
    global.fetch = request;
    rmSync(dir, { recursive: true, force: true });
  });
  let created_at = "2011-01-25T18:44:36Z",
    login = "TestUser",
    challenge;
  global.fetch = async (url, options) => {
    if (url === "https://github.com/login/oauth/access_token") {
      assert.equal(
        createHash("sha256")
          .update(options.body.get("code_verifier"))
          .digest("base64url"),
        challenge,
      );
      return Response.json({ access_token: "fixture-token" });
    }
    assert.equal(url, "https://api.github.com/user");
    return Response.json({ id: 123, login, created_at });
  };
  async function start(version) {
    const { createPingitServer } = await import("./server.mjs?test=" + version);
    http.removeAllListeners("request");
    http.on("request", createPingitServer().listeners("request")[0]);
  }
  await start(1);
  const get = (path, cookie = "", body) =>
    request(origin + path, {
      redirect: "manual",
      headers: { cookie, origin },
      ...(body !== undefined ? { method: "POST", body } : {}),
    });
  const cookie = (r) => r.headers.get("set-cookie").split(";")[0];
  const session = async (sid) =>
    (await (await get("/api/session", sid)).json()).user;
  async function oauth() {
    const r = await get("/auth/login");
    const url = new URL(r.headers.get("location"));
    assert.equal(
      url.searchParams.get("redirect_uri"),
      origin + "/auth/callback",
    );
    challenge = url.searchParams.get("code_challenge");
    const callback =
      "/auth/callback?code=fixture&state=" + url.searchParams.get("state");
    const failed = await get(callback + "x", cookie(r));
    assert.equal(failed.headers.get("location"), "/?login=state");
    const page = await (await get("/?login=state")).text();
    assert.match(page, /Sign in with GitHub/);
    assert(!page.includes("fixture"));
    const success = await get(callback, cookie(r));
    assert.equal(success.headers.get("location"), "/");
    assert.equal(
      (await get(callback, cookie(r))).headers.get("location"),
      "/?login=cookie",
    );
    return cookie(success);
  }
  const verified = await oauth();
  const originOf = async (sid) =>
    (await (await get("/api/pinmon", sid)).json()).origin;
  const born = await originOf(verified);
  assert.equal(born.id, 123);
  // A new player never had another body, so there is no change to show.
  assert.equal(born.met, true);
  assert.equal(born.element, null);
  assert.equal(born.created, Date.UTC(2011, 0, 25, 18, 44, 36));
  assert.equal((await get("/api/evolution")).status, 401);
  assert.equal((await get("/api/evolution/refresh", verified)).status, 405);
  assert.equal((await get("/api/evolution/refresh", verified, "")).status, 200);
  assert.equal(
    (await (await get("/api/evolution", verified)).json()).state,
    "unavailable",
  );
  assert.equal(
    (
      await request(origin + "/api/evolution/refresh", {
        method: "POST",
        headers: { cookie: verified, origin: "https://example.com" },
      })
    ).status,
    403,
  );
  assert.deepEqual(
    (await (await get("/api/session", verified)).json()).evolution,
    { configured: false, languageCount: 1689 },
  );
  for (const path of ["/public-data.mjs", "/evolution/languages.json", "/.env"])
    assert.equal((await get(path, verified)).status, 404);
  assert.deepEqual(await session(verified), {
    id: 123,
    login,
    verified: true,
    saveKey: "github:123",
  });
  const postcard = (
    cookie,
    answers = [".erl", ".exs", ".gleam"],
    profile = "github:123",
  ) => {
    const query = new URLSearchParams(
      answers.map((value) => ["answer", value]),
    );
    return request(origin + "/api/atlas/postcard?" + query, {
      method: "POST",
      headers: { cookie, origin, "x-pingit-profile": profile },
    });
  };
  assert.equal((await postcard("")).status, 401);
  assert.equal((await postcard(verified, [".erl"])).status, 400);
  assert.equal(
    (await postcard(verified, [".ex", ".erl", ".gleam"])).status,
    400,
  );
  assert.equal((await postcard(verified, undefined, "github:456")).status, 409);
  assert.equal((await postcard(verified)).status, 201);
  await start(2);
  assert.equal((await postcard(verified)).status, 204);
  const achievements = await (await get("/api/pinmon", verified)).json();
  assert.deepEqual(
    achievements.unlocks.map((x) => x.reward),
    ["first-route"],
  );
  assert.equal(achievements.earned, null);
  assert.equal((await session(verified)).saveKey, "github:123");
  const nick = cookie(
    await get("/auth/nickname", "", new URLSearchParams({ login })),
  );
  assert.equal((await postcard(nick)).status, 403);
  const routes = await (await get("/api/atlas?routes", nick)).json();
  assert.deepEqual(
    routes.map((route) => route.id),
    ["first-route", "iron-peaks", "message-isles", "lambda-heights"],
  );
  const collect = (route, answers) =>
    request(
      origin +
        "/api/atlas/postcard?" +
        new URLSearchParams([
          ["route", route],
          ...answers.map((value) => ["answer", value]),
        ]),
      {
        method: "POST",
        headers: {
          cookie: verified,
          origin,
          "x-pingit-profile": "github:123",
        },
      },
    );
  const metal = [".c", ".go", ".zig"];
  assert.equal((await collect("unknown", metal)).status, 400);
  assert.equal((await collect("stars-1000", metal)).status, 400);
  assert.equal((await collect("message-isles", metal)).status, 400);
  assert.equal((await collect("iron-peaks", metal)).status, 201);
  assert.equal((await collect("iron-peaks", metal)).status, 204);
  assert.deepEqual(
    (await (await get("/api/pinmon", verified)).json()).unlocks
      .map((x) => x.reward)
      .sort(),
    ["first-route", "iron-peaks"],
  );
  assert.equal((await session(nick)).saveKey, "nickname:testuser");
  // A form sent by the browser is never sealed into a card.
  const cards = (path, body, sid = nick, profile = "nickname:testuser") =>
    request(origin + "/api/card/" + path, {
      method: "POST",
      headers: { cookie: sid, origin, "x-pingit-profile": profile },
      body,
    });
  const forged = JSON.stringify({
    format: "pingit-memory-card",
    version: 1,
    owner: "somebody",
    savedAt: 1,
    pet: null,
    events: [],
    best: 5,
    postcards: [],
    look: {
      owner: "somebody",
      stage: "Specialist",
      total: 99999,
      genetics: {
        version: 1,
        base: {
          eyes: "round",
          ears: "folded",
          silhouette: "tall",
          markings: "bands",
          pattern: 1,
        },
        accents: { markings: "#aabbcc", movement: "#aabbcc" },
      },
      traits: { types: {}, paradigms: {} },
    },
    seal: "pingit1.forged",
  });
  const sealed = await (await cards("seal", forged)).text();
  assert.match(sealed, /^pingit1\./);
  const opened = await (await cards("open", sealed)).json();
  assert.equal(opened.owner, "testuser");
  assert.equal(opened.best, 5);
  assert.equal(opened.look, null);
  // A player's own card carries where the pinmon comes from. Someone else can
  // show it, and pass it on, but nobody can edit it.
  const db = new DatabaseSync(process.env.DB_PATH);
  const data = {
    repositories: 1,
    stars: 0,
    publicCommits: 5,
    languageBytes: { Haskell: 5 },
  };
  db.exec("INSERT INTO evolution_cache(profile) VALUES('github:123')");
  saveSnapshot(db, "github:123", { ...data, ...evaluate(data) }, Date.now());
  db.close();
  const mine = await cards("seal", forged, verified, "github:123");
  const lent = await (await cards("open", await mine.text())).json();
  const known = { ...born, elements: ["water"], element: "water" };
  const { met, ...lentOrigin } = known;
  assert.deepEqual(lent.look.origin, lentOrigin);
  assert.equal(lent.look.armor.head, "functional");
  const passed = await cards("seal", JSON.stringify(lent));
  const again = await (await cards("open", await passed.text())).json();
  assert.deepEqual(again.look, lent.look);
  lent.look.origin.created = 1;
  const edited = await cards("seal", JSON.stringify(lent));
  const kept = await (await cards("open", await edited.text())).json();
  assert.equal(kept.look.origin.created, born.created);
  assert.equal((await cards("open", forged)).status, 422);
  assert.equal((await cards("open", sealed + "AAAA")).status, 422);
  assert.equal((await cards("seal", "{}")).status, 400);
  assert.equal((await cards("seal", "x".repeat(1000001))).status, 413);
  assert.equal((await cards("seal", forged, "")).status, 401);
  assert.equal((await cards("seal", forged, nick, "github:123")).status, 409);
  // Sparks: three free ones, and ten from the first sync above.
  const spend = (query, sid = verified, headers = {}, method = "POST") =>
    request(origin + "/api/sparks/spend?" + query, {
      method,
      headers: {
        cookie: sid,
        origin,
        "x-pingit-profile": "github:123",
        ...headers,
      },
    });
  const receipt = "receipt-0000000000";
  const climb = "game=skyrunner&receipt=" + receipt;
  assert.equal((await spend(climb, "")).status, 401);
  assert.equal((await spend(climb, verified, {}, "PUT")).status, 405);
  assert.equal((await spend(climb, nick)).status, 403);
  assert.equal(
    (await spend(climb, verified, { origin: "https://x.test" })).status,
    403,
  );
  assert.equal(
    (await spend(climb, verified, { "x-pingit-profile": "github:9" })).status,
    409,
  );
  for (const bad of ["", "game=chess&receipt=" + receipt, "game=skyrunner"])
    assert.equal((await spend(bad)).status, 400);
  // Two tabs that send the same receipt at once spend one Spark.
  for (const answer of await Promise.all([spend(climb), spend(climb)]))
    assert.equal((await answer.json()).spent, 1);
  for (let i = 1; i < 13; i++)
    assert.equal((await spend(climb + i)).status, 200);
  assert.equal((await spend(climb + "x")).status, 402);
  assert.equal((await spend(climb)).status, 200);
  const spent = await (await get("/api/pinmon", verified)).json();
  assert.equal(spent.sparks.spent, 13);
  assert.equal(spent.sparks.balance + spent.sparks.free, 0);
  assert.equal((await (await get("/api/pinmon", nick)).json()).sparks, null);
  const save = (method, revision, body, sid = verified, headers = {}) =>
    request(origin + "/api/save?revision=" + revision, {
      method,
      headers: {
        cookie: sid,
        origin,
        "x-pingit-profile": "github:123",
        ...headers,
      },
      body,
    });
  assert.equal(await (await save("GET", "")).json(), null);
  assert.equal((await save("PUT", "", forged, nick)).status, 403);
  assert.equal((await save("PUT", "", forged, "")).status, 401);
  assert.equal(
    (await save("PUT", "", forged, verified, { origin: "https://x.test" }))
      .status,
    403,
  );
  assert.equal(
    (await save("GET", "", undefined, verified, { "x-pingit-profile": "x" }))
      .status,
    409,
  );
  assert.equal((await save("PUT", "", "{}")).status, 400);
  assert.equal((await save("PUT", "", "x".repeat(500001))).status, 413);
  const { revision } = await (await save("PUT", "", forged)).json();
  assert.equal((await save("PUT", "", forged)).status, 412);
  assert.equal((await save("GET", revision)).status, 204);
  const stored = (await (await save("GET", "")).json()).save;
  assert.equal(stored.owner.toLowerCase(), login.toLowerCase());
  assert.equal(stored.look, null);
  assert.equal((await save("DELETE", "")).status, 204);
  assert.equal(await (await save("GET", revision)).json(), null);
  assert.equal((await get("/api/atlas")).status, 401);
  assert.equal((await get("/api/atlas?regions")).status, 401);
  const regions = await (await get("/api/atlas?regions", nick)).json();
  assert.equal(regions.length, 1689);
  assert.ok(
    regions.find((x) => x.name === "Elixir").regions.includes("Concurrent"),
  );
  assert.equal(
    (await get("/api/atlas?language=missing-xyz", nick)).status,
    404,
  );
  assert.equal(
    (await (await get("/api/atlas?language=GleamLang", verified)).json()).name,
    "Gleam",
  );
  assert.deepEqual(
    (await (await get("/api/atlas", nick)).json()).map((stop) => stop.name),
    ["Erlang", "Elixir", "Gleam"],
  );
  for (const path of ["/pingo-tamagotchi/app.js", "/pingo-skyrunner/game.js"]) {
    assert.equal((await get(path)).status, 401);
    assert.match(await (await get(path, verified)).text(), /github:123/);
    assert.match(await (await get(path, nick)).text(), /nickname:testuser/);
  }
  login = "NewHandle";
  created_at = undefined;
  const renamed = await oauth();
  assert.equal((await session(renamed)).saveKey, "github:123");
  // Signing in again, renaming, restarting or a missing date keep the origin.
  assert.deepEqual(await originOf(renamed), known);
  assert.equal((await session(verified)).login, login);
  await get("/auth/logout", verified, "");
  assert.equal(await session(verified), null);
  assert.equal((await session(nick)).verified, false);
});
