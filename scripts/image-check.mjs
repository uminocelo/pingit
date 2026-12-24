import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

assert.notEqual(process.getuid(), 0);
for (const file of [
  ".env",
  ".git",
  "pingit.sqlite",
  "games.browser.mjs",
  "scripts",
])
  assert.equal(existsSync(file), false, file);
async function get(path, authenticated = true, status = 200) {
  const response = await fetch("http://127.0.0.1:3000" + path, {
    headers: authenticated ? { cookie: "pingo_sid=fixture" } : {},
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, status, path);
  return response;
}
for (let attempt = 0; ; attempt++) {
  try {
    assert.match(await (await get("/", false)).text(), /Pingit/);
    break;
  } catch (error) {
    if (attempt >= 49 || error.cause?.code !== "ECONNREFUSED") throw error;
    await sleep(200);
  }
}
assert.equal(await (await get("/healthz", false)).text(), "ok");
await get("/api/pinmon", false, 401);
const session = await (await get("/api/session")).json();
assert.equal(session.user.saveKey, "github:42");
assert.equal(session.evolution.configured, false);
const pet = await (await get("/api/pinmon")).json();
assert.equal(pet.earned.total, 507.5);
assert.equal(pet.sparks.level, 3);
assert.equal(pet.history[0].rank, "Unranked");
assert.equal(pet.comparison.total, 1);
assert.equal(pet.comparison.xp.commits, 1);
assert.deepEqual(pet.comparison.cutoffs, {
  previous: "2026-12-20T00:00:00Z",
  current: "2026-12-21T00:00:00Z",
});
assert.deepEqual(pet.comparison.years, [
  { year: 2026, delta: 2, window: "advanced" },
]);
assert.ok(pet.unlocks.some((item) => item.reward === "commits-1000"));
const route = await (await get("/api/atlas")).json();
assert.deepEqual(
  route.map((stop) => stop.name),
  ["Erlang", "Elixir", "Gleam"],
);
for (const entry of [
  "/",
  "/pingo-tamagotchi/index.html",
  "/pingo-skyrunner/index.html",
]) {
  const html = await (await get(entry)).text();
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)];
  assert.ok(assets.length > 0, entry);
  for (const [, file] of assets) {
    const url = new URL(file, "http://localhost" + entry);
    const asset = await get(url.pathname);
    assert.ok((await asset.text()).length > 0, file);
  }
}
console.log("Packaged hub, restored profile, atlas and both games passed");
