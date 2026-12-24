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
import { createServer } from "node:http";

test("sharing requires explicit owner consent and rechecks revoked or changed cards before serving cache hits", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pingit-shares-"));
  const file = join(dir, "api.sqlite");
  const db = new DatabaseSync(file);
  migrate(db);
  const owner = "github:9731221",
    nick = "nickname:alice",
    other = "github:8";
  for (const [profile, login] of [
    [owner, "alice"],
    [nick, "alice"],
    [other, "other"],
  ]) {
    db.prepare("INSERT INTO profiles VALUES (?,?)").run(profile, login);
    db.prepare("INSERT INTO evolution_cache(profile) VALUES (?)").run(profile);
    db.prepare("INSERT INTO sessions(hash,profile,expires) VALUES (?,?,?)").run(
      createHash("sha256")
        .update(login + (profile === nick ? "-nick" : ""))
        .digest("hex"),
      profile,
      Date.now() + 60000,
    );
  }
  function sync(stars) {
    const input = {
      stars,
      repositories: 3,
      publicCommits: 1200,
      languageBytes: { Elixir: 10, Go: 90 },
    };
    saveSnapshot(db, owner, { ...input, ...evaluate(input) }, Date.now());
  }
  sync(2);
  const http = createServer();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const origin = "http://127.0.0.1:" + http.address().port;
  Object.assign(process.env, {
    DB_PATH: file,
    APP_URL: origin,
    GITHUB_DATA_TOKEN: "",
  });
  t.after(() => {
    http.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  async function restart(version) {
    const { createPingitServer } = await import(
      "./server.mjs?sharing=" + version
    );
    http.removeAllListeners("request");
    http.on("request", createPingitServer().listeners("request")[0]);
  }
  await restart(1);
  const manage = (method = "GET", headers = {}, query = "") =>
    fetch(origin + "/api/sharing" + query, {
      method,
      headers: {
        cookie: "pingo_sid=alice",
        origin,
        "x-pingit-profile": owner,
        ...headers,
      },
    });
  const publish = (fields) => manage("POST", { "x-pingit-fields": fields });
  const revoke = (url) =>
    manage("DELETE", { "x-pingit-publication": url.split("/").at(-1) });
  assert.deepEqual(await (await manage()).json(), { url: null });
  assert.equal((await manage("POST", { cookie: "" })).status, 401);
  assert.equal(
    (
      await manage("POST", {
        cookie: "pingo_sid=alice-nick",
        "x-pingit-profile": nick,
      })
    ).status,
    403,
  );
  assert.equal(
    (await manage("POST", { origin: "https://other.example" })).status,
    403,
  );
  assert.equal(
    (await manage("POST", { "x-pingit-profile": other })).status,
    409,
  );
  assert.equal((await publish("pinmon,history")).status, 400);
  const preview = await manage("GET", {}, "?preview&xp&handle");
  assert.equal(preview.headers.get("cache-control"), "no-store");
  assert.match(await preview.text(), /@alice/);
  assert.equal((await (await manage()).json()).url, null);
  const { url } = await (await publish("pinmon")).json();
  assert.ok(url.startsWith(origin + "/p/"));
  assert.equal((await publish("pinmon,xp")).status, 409);
  await restart(2);
  assert.equal((await (await manage()).json()).url, url);
  const privateFields =
    /alice| XP|9731221|github:|Elixir|genetics|first-route|synced|<script/i;
  const page = await fetch(url);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await page.text(), privateFields);
  const card = url + "/card.svg";
  const first = await fetch(card);
  assert.match(first.headers.get("content-type"), /image\/svg\+xml/);
  assert.match(
    first.headers.get("cache-control"),
    /max-age=0, no-cache, must-revalidate/,
  );
  const svg = await first.text();
  assert.doesNotMatch(svg, privateFields);
  assert.match(svg, /Unranked/);
  const cached = (tag) => fetch(card, { headers: { "If-None-Match": tag } });
  const tag = first.headers.get("etag");
  assert.equal((await cached(tag)).status, 304);
  db.exec("UPDATE sparks SET spent=931");
  sync(200);
  const changed = await cached(tag);
  assert.equal(changed.status, 200);
  assert.match(await changed.text(), /Platinum/);
  const fresh = changed.headers.get("etag");
  assert.notEqual(tag, fresh);
  assert.equal(
    (
      await manage("DELETE", {
        cookie: "pingo_sid=other",
        "x-pingit-profile": other,
        "x-pingit-publication": url.split("/").at(-1),
      })
    ).status,
    409,
  );
  assert.equal((await revoke(url)).status, 200);
  assert.equal((await cached(fresh)).status, 404);
  assert.equal((await fetch(url)).status, 404);
  const second = await (await publish("pinmon,handle,xp")).json();
  assert.notEqual(second.url, url);
  assert.equal((await revoke(url)).status, 409);
  assert.equal((await fetch(card)).status, 404);
  const visible = await (await fetch(second.url + "/card.svg")).text();
  assert.match(visible, /@alice/);
  assert.match(visible, /3,619 XP/);
  assert.doesNotMatch(
    visible,
    /Elixir|9731221|github:|languageBytes|unlockedAt/,
  );
});
