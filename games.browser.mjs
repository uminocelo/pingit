import { chromium } from "playwright";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { migrate, rememberOrigin, saveSnapshot } from "./storage.mjs";
import { evaluate } from "./public-data.mjs";
import sparks from "./sparks.js";
import { pinmonPieces } from "./pinmon-core/index.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
// Pass "controller" for the gamepad journey or "online" for online saves, "robots" for the capsule and medals, "sparks" for levels, "rewards" for pieces from the games. Each journey has its own port
// and database, so both can run at the same time.
const journey = process.argv[2] ?? "main";
const port = {
  main: 18757,
  controller: 18758,
  online: 18759,
  robots: 18760,
  sparks: 18761,
  rewards: 18762,
}[journey];
assert.ok(port);
const origin = "http://127.0.0.1:" + port;
const directory = mkdtempSync(join(tmpdir(), "test-evo-"));
const file = join(directory, "demo.sqlite");
Object.assign(process.env, {
  DB_PATH: file,
  APP_URL: origin,
  GITHUB_DATA_TOKEN: "",
});
const db = new DatabaseSync(file);
migrate(db);
// Players start at Silver, so pinmon has gear to look at.
function seed(i, total, level = 55) {
  const key = "github:" + i;
  db.prepare("INSERT OR IGNORE INTO profiles VALUES(?,?)").run(
    key,
    "tester" + i,
  );
  db.prepare("INSERT OR IGNORE INTO evolution_cache(profile) VALUES(?)").run(
    key,
  );
  db.prepare(
    "INSERT OR IGNORE INTO sessions(hash,profile,expires) VALUES(?,?,?)",
  ).run(
    createHash("sha256").update(String(i)).digest("hex"),
    key,
    Date.now() + 100000,
  );
  if (total === null) return; // Fresh verified player, before the first sync.
  const data = {
    publicCommits: total * 2,
    created: 1300000000000,
    repositories: 0,
    stars: 0,
    languageBytes: {
      Go: 40,
      Elixir: 60,
      Ruby: 1,
      Python: 1,
      Java: 1,
      C: 1,
      Swift: 1,
      JavaScript: 1,
      TypeScript: 1,
      PHP: 1,
      Scala: 1,
      Rust: 1,
    },
  };
  const old = { ...data, publicCommits: data.publicCommits - 5 };
  saveSnapshot(
    db,
    key,
    {
      ...old,
      ...evaluate(old),
      asOf: "2026-06-01T00:00:00Z",
      years: [{ year: 2026, commits: old.publicCommits }],
    },
    Date.now() - 86400000,
  );
  db.prepare("UPDATE sparks SET spent=? WHERE profile=?").run(
    sparks.cost(level),
    key,
  );
  saveSnapshot(
    db,
    key,
    {
      ...data,
      ...evaluate(data),
      asOf: "2026-06-01T00:00:00Z",
      years: [{ year: 2026, commits: data.publicCommits }],
    },
    Date.now(),
  );
  // Players of these journeys own the pieces from games already, so no new one
  // interrupts them. The main one still gets two from postcards.
  const missing = {
    main: ["left-data", "chest-data"],
    controller: [],
    online: [],
  };
  if (missing[journey])
    for (const { id } of pinmonPieces.list)
      if (!missing[journey].includes(id))
        db.prepare(
          "INSERT OR IGNORE INTO pieces(profile,piece,got_at) VALUES(?,?,0)",
        ).run(key, id);
}
const server = (await import("./server.mjs"))
  .createPingitServer()
  .listen(port, "127.0.0.1");
const b = await chromium.launch();
try {
  const errors = [];
  async function open(i, url = "", options = {}, setup) {
    const ctx = await b.newContext(options);
    if (setup) await ctx.addInitScript(setup);
    await ctx.addCookies([
      { name: "pingo_sid", value: String(i), url: origin },
    ]);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e);
    });
    p.setDefaultTimeout(5000);
    await p.goto(origin + "/" + url);
    return p;
  }
  // Hub, both games and Three skies using only a scripted controller.
  async function controllerJourney() {
    seed(4, 600);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const page = await open(4, "", {}, () => {
      window.__pad = null;
      window.__rumbles = 0;
      window.__polls = 0;
      Navigator.prototype.getGamepads = () => {
        if (window.__peek) return [window.__pad];
        window.__polls++;
        const pad = window.__pad;
        // A tap lasts exactly one read, so it can neither be missed nor
        // held long enough to repeat, however slow the machine is.
        if (window.__tap) {
          window.__tap = false;
          window.__pad = window.__neutral;
        }
        return [pad];
      };
    });
    await page.route("https://api.github.com/**", (route) => route.abort());
    const setPad = async (down, axes = [0, 0], tap = false) => {
      const seen = await page.evaluate(
        ([down, axes, tap]) => {
          const make = (down) => ({
            index: 0,
            connected: true,
            mapping: "standard",
            axes,
            buttons: Array.from({ length: 16 }, (_, i) => ({
              pressed: down.includes(i),
            })),
            vibrationActuator: {
              playEffect: async () => void window.__rumbles++,
            },
          });
          window.__neutral = make([]);
          window.__pad = down && make(down);
          window.__tap = tap;
          return window.__polls;
        },
        [down, axes, tap],
      );
      // Continue only once the hub or game has handled this state, and for a
      // tap also its release.
      await page.waitForFunction((n) => window.__polls >= n, seen + 2 + tap);
    };
    const press = (button) => setPad([button], [0, 0], true);
    const [A, B, X, START, UP, DOWN, LEFT, RIGHT] = [
      0, 1, 2, 9, 12, 13, 14, 15,
    ];
    const frame = page.frameLocator("iframe");
    const inGame = (fn) => page.frames()[1].evaluate(fn);
    const item = () => page.evaluate(() => list()[positions[category]][0]);
    const goHome = async () => {
      await setPad([B]);
      await page.waitForSelector("iframe", { state: "detached" });
      const before = await item();
      await page.waitForTimeout(150);
      assert.equal(await item(), before);
      assert.equal(await page.evaluate(() => modal.open), false);
      await setPad([]);
      await page.waitForTimeout(90);
    };
    await page.waitForFunction(() => currentStage === 2);
    await setPad([]);
    // Holding a direction repeats, then stops at the last category entry.
    await setPad([DOWN]);
    await page.waitForFunction(() => positions[category] === 2);
    await setPad([]);
    await press(UP);
    assert.match(await page.locator("footer").innerText(), /Ⓐ Select/);
    assert.equal(await item(), "Pingit Skyrunner");

    // Keep A down through launch. It must not start the climb.
    await setPad([A]);
    await frame.locator("#route").waitFor();
    await page.waitForTimeout(250);
    assert.equal(await inGame(() => mode), "ready");
    await setPad([]);
    await page.waitForTimeout(90);
    await inGame(() => {
      for (const [i, island] of state.islands.entries()) {
        island.x = 200;
        island.y = i * 90;
      }
    });
    await frame.locator("#spark").waitFor();
    for (const id of ["start", "spark", "route"]) {
      await press(DOWN);
      assert.equal(await inGame(() => document.activeElement.id), id);
    }
    await press(A);
    await frame.locator("#stop.picking").waitFor();
    assert.equal(await frame.locator("#answers button").count(), 5);
    // B leaves the picker without leaving the game.
    await press(B);
    assert.equal(await inGame(() => mode), "ready");
    assert.equal(await inGame(() => document.activeElement.id), "route");
    await press(A);
    await press(DOWN);
    await press(UP);
    assert.match(
      await inGame(() => document.activeElement.textContent),
      /^Three skies/,
    );
    await press(A);
    for (const answer of [".erl", ".ex", ".gleam"]) {
      await frame.locator("#stop").waitFor();
      await page.waitForTimeout(90);
      const button = frame.getByRole("button", { name: answer, exact: true });
      for (let i = 0; i < 3; i++) {
        if (await button.evaluate((b) => b === document.activeElement)) break;
        await press(RIGHT);
      }
      await press(A);
    }
    await frame.getByText("Keep climbing").waitFor();
    await press(A);
    assert.equal(await inGame(() => mode), "play");
    // Leave the climb in a safe state, then steer and use a stored item.
    await inGame(() => {
      state.y = state.top;
      state.v = 0;
      state.flight = 360;
    });
    const x = await inGame(() => state.x);
    await setPad([], [0.8, 0]);
    await page.waitForTimeout(120);
    assert.equal(await inGame(() => direction()), 1);
    assert.notEqual(await inGame(() => state.x), x);
    await setPad([]);
    await inGame(() => {
      state.flight = 0;
      state.bag = [1, 0, 0];
    });
    await press(X);
    assert.equal(await inGame(() => state.bag[0]), 0);
    await press(START);
    assert.equal(await inGame(() => mode), "paused");
    await press(START);
    await inGame(() => (state.flight = 360));
    assert.equal(await inGame(() => mode), "play");
    await setPad(null);
    await page.waitForTimeout(120);
    assert.equal(await inGame(() => mode), "paused");
    await setPad([]);
    await goHome();

    await press(UP);
    assert.equal(await item(), "Pingit Tamagotchi");
    await press(A);
    await frame.locator("#stats progress").first().waitFor();
    await page.waitForTimeout(90);
    await press(DOWN);
    const focused = () => inGame(() => document.activeElement.id);
    assert.equal(await focused(), "feed");
    await press(RIGHT);
    assert.equal(await focused(), "play");
    await press(A);
    await frame.locator("#message").filter({ hasText: "+1" }).waitFor();
    await press(LEFT);
    await press(A);
    await frame.locator("#message").filter({ hasText: "Yum!" }).waitFor();
    assert.ok((await page.evaluate(() => window.__rumbles)) >= 2);
    await goHome();

    // Learn Picnic in the skill tree, and Tamagotchi knows it.
    await press(LEFT);
    await press(DOWN);
    await press(DOWN);
    assert.equal(await item(), "Skills");
    await press(A);
    const picnic = page.locator('#perks [data-skill="picnic"]');
    await picnic.waitFor();
    assert.equal(await picnic.getAttribute("aria-pressed"), "false");
    for (let i = 0; i < 9; i++)
      if (
        (await page.evaluate(() => document.activeElement.dataset.skill)) !==
        "picnic"
      )
        await press(DOWN);
    await press(A);
    await page.locator('#perks [aria-pressed="true"]').waitFor();
    // The redrawn tree keeps the place, and the stick reaches every button.
    const chosen = () =>
      page.evaluate(() => document.activeElement.dataset.skill);
    assert.equal(await chosen(), "picnic");
    await press(DOWN);
    assert.equal(await chosen(), "zoomies");
    await press(B);
    assert.equal(await page.evaluate(() => skillTree.open), false);
    await press(RIGHT);
    await press(A);
    await frame
      .locator("#tree .known", { hasText: "Picnic" })
      .waitFor({ timeout: 5000 });
    assert.equal(await frame.locator("#tree button:enabled").count(), 0);
    await goHome();

    // Walk the atlas planet with the stick and talk to Maxi. Walking reads
    // the pad on every frame, which must not use up a one-read tap.
    await page.evaluate(() => {
      const read = planetInput;
      planetInput = () => {
        window.__peek = true;
        try {
          return read();
        } finally {
          window.__peek = false;
        }
      };
    });
    await press(DOWN);
    await press(DOWN);
    assert.equal(await item(), "Language atlas");
    await press(A);
    await page.getByRole("button", { name: "Talk to Maxi" }).waitFor();
    await press(A);
    await page.locator(".maxi").waitFor();
    await press(B);
    await page.locator(".maxi").waitFor({ state: "detached" });
    const from = await page.evaluate(() => [...planet.player.at]);
    await setPad([], [0, -1]);
    await page.waitForFunction(
      (from) => planetMath.angle(from, planet.player.at) > 0.1,
      from,
    );
    await setPad([]);
    await press(B);
    assert.equal(await page.evaluate(() => world.open), false);

    // The Memory Card is the last item in Settings, three categories left.
    for (let i = 0; i < 3; i++) await press(LEFT);
    for (let i = 0; i < 4; i++) await press(DOWN);
    assert.equal(await item(), "Memory Card");
    await press(A);
    const inHub = () => page.evaluate(() => document.activeElement.id);
    await page.waitForFunction(
      () => document.activeElement.id === "memory-save",
    );
    await press(RIGHT);
    assert.equal(await inHub(), "memory-load");
    // Playwright's own calls count as clicks. A controller press does not.
    await page.evaluate(() =>
      Object.defineProperty(navigator, "userActivation", {
        value: { isActive: false },
      }),
    );
    await press(A);
    await page.getByText("Choosing a file needs a keyboard").waitFor();
    await press(B);
    assert.equal(await page.evaluate(() => memory.open), false);
    assert.equal(await item(), "Memory Card");
    await page.context().close();
  }
  if (journey === "controller") {
    await controllerJourney();
    assert.deepEqual(errors, []);
    console.log("Controller browser checks passed");
  } else if (journey === "online") {
    await onlineJourney();
    assert.deepEqual(errors, []);
    console.log("Online save browser checks passed");
  } else if (journey === "robots") {
    await robotJourney();
    assert.deepEqual(errors, []);
    console.log("Robot browser checks passed");
  } else if (journey === "rewards") {
    await rewardsJourney();
    assert.deepEqual(errors, []);
    console.log("Pieces from the games passed");
  } else if (journey === "sparks") {
    await sparksJourney();
    assert.deepEqual(errors, []);
    console.log("Spark browser checks passed");
  } else await mainJourney();
  async function sparksJourney() {
    seed(1, 600, 1);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const record = () =>
      db
        .prepare("SELECT balance,spent FROM sparks WHERE profile='github:1'")
        .get();
    // The two syncs in the fixture: ten to welcome, and five new commits.
    assert.equal(record().balance, 15);
    const p = await open(1);
    const pet = p.frameLocator("iframe");
    const text = (id) => p.locator(id).textContent();
    await p.waitForFunction(() => snapshot?.sparks);
    assert.equal(await text("#level"), "pinmon · Lv 1");
    await p.keyboard.press("ArrowLeft");
    await p.keyboard.press("ArrowDown");
    const item = p.locator('section [aria-current="true"]');
    assert.match(await item.innerText(), /Sparks\s+15 saved · 3 free today/);
    await p.keyboard.press("Enter");
    assert.match(
      await p.locator("main dialog").innerText(),
      /1 Spark to Lv 3 · Iron at Lv 30/,
    );
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/sparks-menu.png" });
    await p.keyboard.press("Escape");

    // Feeding a Spark raises the level and leaves the snacks alone.
    await p.evaluate(() => (location.hash = "tamagotchi"));
    await pet.locator("#level").filter({ hasText: "LV 1" }).waitFor();
    assert.equal(await pet.locator("#pantry").isVisible(), false);
    const snacks = await pet.locator("#food").innerText();
    await pet.locator("#spark").click();
    await pet.locator("#message").filter({ hasText: "Level 3!" }).waitFor();
    assert.equal(await pet.locator("#level").innerText(), "LV 3");
    assert.equal(await pet.locator("#spark-count").innerText(), "17 left");
    assert.equal(await pet.locator("#food").innerText(), snacks);
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/sparks-pet.png" });

    // The server takes the Spark, but its answer is lost. Trying again
    // repeats the same receipt.
    await p.route("**/api/sparks/spend?**", async (route) => {
      await route.fetch();
      await route.abort();
    });
    await pet.locator("#spark").click();
    await pet
      .locator("#message")
      .filter({ hasText: "no Spark is lost" })
      .waitFor();
    assert.equal(record().spent, 2);
    await p.unroute("**/api/sparks/spend?**");
    await pet.locator("#spark").click();
    await pet.locator("#message").filter({ hasText: "Level 5!" }).waitFor();
    assert.equal(record().spent, 2);

    // A Spark climb starts by itself. A normal climb stays free.
    await p.evaluate(() => (location.hash = "skyrunner"));
    await pet.locator("#spark").filter({ hasText: "16 left" }).waitFor();
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/sparks-sky.png" });
    const sky = () => p.frame({ url: /pingo-skyrunner/ });
    await pet.locator("#spark").click();
    await sky().waitForFunction(() => golden && mode === "play");
    assert.equal(record().spent, 3);
    await p.waitForTimeout(500);
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/sparks-climb.png" });
    await sky().evaluate(() => change("over"));
    await pet.locator("#start").click();
    assert.equal(await sky().evaluate(() => golden), false);
    assert.equal(record().spent, 3);
    await sky().evaluate(() => change("over"));

    // Another tab used the rest.
    db.exec("UPDATE sparks SET balance=0,freeUsed=3");
    await pet.locator("#spark").click();
    await pet.locator("#spark").filter({ hasText: "No Sparks left" }).waitFor();
    assert.equal(await pet.locator("#spark").isDisabled(), true);
    assert.equal(await sky().evaluate(() => mode), "over");
    await p.evaluate(() => (location.hash = ""));
    await p.locator("#level").filter({ hasText: "Lv 6" }).waitFor();
    await p.context().close();

    // The Spark that reaches Silver changes the body, and Home shows it.
    seed(2, 600, 29);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    db.prepare("UPDATE sparks SET spent=? WHERE profile='github:2'").run(
      sparks.cost(55) - 1,
    );
    const riser = await open(2, "#tamagotchi");
    const fed = riser.frameLocator("iframe");
    await fed.locator("#level").filter({ hasText: "LV 54" }).waitFor();
    assert.equal(await riser.evaluate(() => currentStage), 1);
    await fed.locator("#spark").click();
    await fed.locator("#level").filter({ hasText: "LV 55" }).waitFor();
    await riser.waitForFunction(() => currentStage === 2);
    assert.equal(await riser.evaluate(() => evolution.open), false);
    await riser.evaluate(() => (location.hash = ""));
    await riser
      .locator("#evolution button", { hasText: "Continue" })
      .waitFor({ timeout: 9000 });
    assert.equal(await riser.locator("#form-name").innerText(), "Silver");
    assert.match(await riser.locator("#evolution").innerText(), /LV 55/i);
    if (process.env.SHOTS)
      await riser.screenshot({ path: process.env.SHOTS + "/rank-up.png" });
    const saved = riser.waitForResponse(/reveal/);
    await riser.locator("#evolution button").click();
    await saved;
    assert.deepEqual(
      db
        .prepare(
          "SELECT rank FROM rank_history WHERE profile='github:2' AND revealed_at IS NOT NULL ORDER BY rowid",
        )
        .all()
        .map((row) => row.rank),
      ["Unranked", "Iron", "Silver"],
    );
    await riser.evaluate(() => openJournal());
    await riser.locator("#form", { hasText: "Silver" }).waitFor();
    await riser.locator("#views button").last().click();
    assert.match(
      await riser.locator("#report").innerText(),
      /Gold\s+Reach level 70/,
    );
    if (process.env.SHOTS)
      await riser.screenshot({ path: process.env.SHOTS + "/rank-list.png" });
    await riser.context().close();

    // Points come from levels and goals, and can be moved for free.
    seed(3, 600, 15);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const planner = await open(3);
    await planner.waitForFunction(() => snapshot?.skills);
    const skill = (id) => planner.locator(`#perks [data-skill="${id}"]`);
    const status = planner.locator("#skill-status");
    await planner.evaluate(() => openSkills());
    await status.filter({ hasText: "3 of 3 points left" }).waitFor();
    await skill("slow-burn").click();
    await status.filter({ hasText: "1 of 3" }).waitFor();
    assert.equal(await skill("catnap").getAttribute("aria-disabled"), "true");
    await skill("catnap").click({ force: true });
    await skill("picnic").click();
    await status.filter({ hasText: "0 of 3" }).waitFor();
    if (process.env.SHOTS)
      await planner.screenshot({ path: process.env.SHOTS + "/skills.png" });
    // A lost answer changes nothing on the screen.
    await planner.route("**/api/skills?**", (route) => route.abort());
    await skill("slow-burn").click();
    await status.filter({ hasText: "did not work" }).waitFor();
    await planner.unroute("**/api/skills?**");
    await skill("slow-burn").click();
    await status.filter({ hasText: "2 of 3" }).waitFor();
    await skill("catnap").click();
    await status.filter({ hasText: "0 of 3" }).waitFor();
    assert.match(
      await planner.locator("#perks").innerText(),
      /Pick a class at Silver/,
    );
    assert.equal(
      db.prepare("SELECT learned FROM skills WHERE profile='github:3'").get()
        .learned,
      '["picnic","catnap"]',
    );
    // A pet from before keeps what it learned, and pays nothing for it.
    await planner.evaluate(async () => {
      await withPets("readwrite", (pets) => {
        pets.put(
          { ...hatch(Date.now()), full: 90, skills: [1, 2] },
          account.saveKey,
        );
      });
      location.hash = "tamagotchi";
    });
    const home = planner.frameLocator("iframe");
    await home.locator("#tree .known").nth(3).waitFor();
    if (process.env.SHOTS)
      await planner.screenshot({ path: process.env.SHOTS + "/skills-pet.png" });
    // The hours away count with the skills, also right after a reload.
    await planner.evaluate(async () => {
      await withPets("readwrite", (pets) => {
        pets.put(
          { ...hatch(Date.now() - 36e5), energy: 0, skills: [] },
          account.saveKey,
        );
      });
    });
    await planner.reload();
    await home.locator("#tree .known").nth(1).waitFor();
    const energy = await home
      .locator("#stats progress")
      .last()
      .evaluate((bar) => bar.value);
    assert.ok(energy >= 40 && energy < 41, String(energy));
    await planner.context().close();

    // At Silver, a player picks a class, a role and skills for a match.
    seed(4, 600, 200);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const hero = await open(4);
    await hero.waitForFunction(() => snapshot?.classes?.length === 3);
    assert.equal(await hero.evaluate(() => skillSummary()), "Pick your class");
    await hero.evaluate(() => openSkills());
    const pick = (key) => hero.locator(`#perks [data-skill="${key}"]`);
    const offers = hero.locator('#perks [data-skill^="class-"]');
    assert.equal(await offers.count(), 3);
    const [first, second] = await hero.evaluate(() => snapshot.classes);
    const points = hero.locator("#skill-status");
    const heroSkills = await hero.evaluate(
      (id) => pingitSkills.classSkills(id).map((skill) => skill[0]),
      first,
    );
    await pick("class-" + first).click();
    await pick(heroSkills[0]).click();
    await points.filter({ hasText: "32 of 40" }).waitFor();
    await pick("role-support").click();
    await hero
      .locator('[data-skill="role-support"][aria-pressed="true"]')
      .waitFor();
    // The match skill took a free place by itself.
    await pick("match-" + heroSkills[0]).click();
    await hero.getByText("For a match · 0 of 4").waitFor();
    const element = await hero.evaluate(() => {
      const [known] = snapshot.origin.elements;
      return pingitSkills.elements[known][0];
    });
    await pick(element).click();
    await hero.getByText("For a match · 1 of 4").waitFor();
    if (process.env.SHOTS) {
      await hero.setViewportSize({ width: 1280, height: 1800 });
      await hero.screenshot({ path: process.env.SHOTS + "/build.png" });
      await hero.setViewportSize({ width: 390, height: 844 });
      await hero.screenshot({ path: process.env.SHOTS + "/build-phone.png" });
      await hero.setViewportSize({ width: 1280, height: 720 });
    }
    // Arrows walk through the whole screen and back up.
    const at = () =>
      hero.evaluate(() => document.activeElement.dataset.skill ?? "back");
    for (let i = 0; i < 20; i++) await hero.keyboard.press("ArrowDown");
    assert.match(await at(), /^place-/);
    for (let i = 0; i < 20; i++) await hero.keyboard.press("ArrowUp");
    assert.equal(await at(), "back");
    // Another class gives the points back, and the rest stays.
    await pick("class-" + second).click();
    await points.filter({ hasText: "35 of 40" }).waitFor();
    await hero.reload();
    await hero.waitForFunction(() => snapshot?.skills);
    assert.deepEqual(
      await hero.evaluate(() => {
        const { class: name, role, learned, equipped } = skillView();
        return [name, role, learned, equipped.filter(Boolean)];
      }),
      [second, "support", [element], [element]],
    );
    await hero.context().close();

    // A nickname has the free ones, and keeps its level in this browser.
    db.exec("INSERT INTO profiles VALUES('nickname:sam','sam')");
    db.prepare(
      "INSERT INTO sessions(hash,profile,expires) VALUES(?,'nickname:sam',?)",
    ).run(createHash("sha256").update("9").digest("hex"), Date.now() + 100000);
    const guest = await open(9, "#tamagotchi");
    const own = guest.frameLocator("iframe");
    for (const left of [2, 1, 0]) {
      await own.locator("#spark").click();
      await own
        .locator("#spark-count")
        .filter({ hasText: left + " left" })
        .waitFor();
    }
    await guest.reload();
    await own.locator("#level").filter({ hasText: "LV 6" }).waitFor();
    assert.equal(await own.locator("#spark").isDisabled(), true);
    // Level 6 gives one point, kept in this browser too.
    await guest.evaluate(() => (location.hash = ""));
    await guest.evaluate(() => openSkills());
    await guest.locator('#perks [data-skill="zoomies"]').click();
    await guest.locator('#perks [data-skill="role-mid"]').click();
    await guest.reload();
    await guest.waitForFunction(() => snapshot);
    await guest.evaluate(() => openSkills());
    await guest
      .locator('#perks [data-skill="zoomies"][aria-pressed="true"]')
      .waitFor();
    assert.equal(await guest.evaluate(() => skillView().role), "mid");
    assert.match(await guest.locator("#skill-goals").innerText(), /3 of 50/);
    // Alone, the game still has its pantry and no Sparks.
    await guest.goto(origin + "/pingo-tamagotchi/index.html");
    await guest.locator("#level").filter({ hasText: "LV 1" }).waitFor();
    assert.equal(await guest.locator("#pantry").isVisible(), true);
    assert.equal(await guest.locator("#sparks").isVisible(), false);
    await guest.context().close();
  }
  async function robotJourney() {
    seed(1, 600, 110);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const row = () =>
      db.prepare("SELECT * FROM origins WHERE profile='github:1'").get();
    db.prepare(
      "UPDATE origins SET met=0,elements=? WHERE profile='github:1'",
    ).run('["fire","water"]');
    const art = (page) => page.evaluate(() => poseArt(currentStage));
    const done = (page) =>
      page.locator("#evolution button", { hasText: "Continue" });
    // A player from before sees the change, and nothing else is different.
    let p = await open(1);
    await p.locator("#evolution .rank", { hasText: "CAPSULE" }).waitFor();
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/capsule.png" });
    await done(p).waitFor({ timeout: 9000 });
    assert.match(
      await p.locator("#evolution p").innerText(),
      /robot now.*rank, skills and pet/,
    );
    assert.equal(await p.locator("#form-name").innerText(), "Platinum");
    assert.equal(row().met, 0);
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/robot.png" });
    await done(p).click();
    await p.waitForTimeout(200);
    assert.equal(row().met, 1);
    const fire = await art(p);
    await p.reload();
    await p.waitForFunction(() => snapshot?.origin?.met);
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => evolution.open), false);
    assert.equal(await art(p), fire);
    await p.evaluate(() => openJournal());
    await p.locator("#views button").nth(2).click();
    assert.match(await p.locator("#report").innerText(), /robot with \d legs/);
    await p.keyboard.press("Escape");

    // The Medals page switches the element, the class and the role.
    await p.evaluate(() => {
      move(2 - category, 0);
      move(
        0,
        list().findIndex(([name]) => name === "Medals"),
      );
      openItem();
    });
    const medal = (key) => p.locator(`[data-medal="${key}"]`);
    const pressed = (key) =>
      p.locator(`[data-medal="${key}"][aria-pressed="true"]`).waitFor();
    await pressed("element-fire");
    assert.equal(await p.locator('[data-medal^="element-"]').count(), 2);
    assert.equal(await p.locator('[data-medal^="class-"]').count(), 3);
    assert.equal(await p.locator('[data-medal^="role-"]').count(), 5);
    const empty = await p.locator("#medal-cards .medal").nth(1).innerHTML();
    // The keyboard reaches the choices, and a failed answer changes nothing.
    assert.equal(
      await p.evaluate(() => document.activeElement.dataset.medal),
      "element-fire",
    );
    await p.route("**/api/pinmon/element*", (route) => route.abort(), {
      times: 1,
    });
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("Enter");
    await p.locator("#medal-status", { hasText: "Try again" }).waitFor();
    assert.equal(await art(p), fire);
    await medal("element-water").click();
    await pressed("element-water");
    assert.equal(row().element, "water");
    const [offer] = await p.evaluate(() => snapshot.classes);
    await medal("class-" + offer).click();
    await pressed("class-" + offer);
    await medal("role-mid").click();
    await pressed("role-mid");
    assert.notEqual(
      await p.locator("#medal-cards .medal").nth(1).innerHTML(),
      empty,
    );
    if (process.env.SHOTS) {
      await p.screenshot({ path: process.env.SHOTS + "/medals.png" });
      await p.setViewportSize({ width: 390, height: 844 });
      await p.screenshot({ path: process.env.SHOTS + "/medals-phone.png" });
      await p.setViewportSize({ width: 1280, height: 720 });
    }
    await p.keyboard.press("Escape");
    // The header, the games and the planet show the new color.
    const water = await art(p);
    assert.notEqual(water, fire);
    await p.reload();
    await p.waitForFunction(() => snapshot?.origin?.element === "water");
    assert.equal(await art(p), water);

    // A match skill sits on the head, and can move to the legs.
    await p.evaluate(() => openSkills());
    const skill = (key) => p.locator(`#perks [data-skill="${key}"]`);
    await skill("puddle").click();
    await skill("place-head").filter({ hasText: "Puddle" }).waitFor();
    assert.notEqual(await art(p), water);
    await skill("place-head").click();
    await skill("place-legs").click();
    await skill("place-legs").filter({ hasText: "Puddle" }).waitFor();
    await skill("place-head").filter({ hasText: "Free" }).waitFor();
    if (process.env.SHOTS) {
      await skill("place-legs").scrollIntoViewIfNeeded();
      await p.screenshot({ path: process.env.SHOTS + "/places.png" });
    }
    const placed = await art(p);
    await p.reload();
    await p.waitForFunction(() => snapshot?.skills);
    assert.deepEqual(await p.evaluate(() => skillView().equipped), [
      ...["", "", "", "puddle"],
    ]);
    assert.equal(await art(p), placed);

    // Pressing a place, then a piece, dresses the robot.
    await p.evaluate(() => openWardrobe());
    const place = (id) => p.locator(`#stand [data-place="${id}"]`);
    const piece = (id) => p.locator(`#pieces [data-piece="${id}"]`);
    const robot = () => p.locator("#mannequin").innerHTML();
    const outfit = () =>
      JSON.parse(
        db.prepare("SELECT worn FROM outfits WHERE profile='github:1'").get()
          ?.worn ?? "null",
      );
    await piece("auto").waitFor();
    assert.equal(await p.locator("#stand button").count(), 8);
    assert.equal(await p.locator("#pieces button").count(), 8);
    const plainRobot = await robot();
    const [mine, locked] = await p.evaluate(() => {
      const has = ({ id }) => ownedPieces().includes(id);
      const heads = pinmonPieces.list.filter(({ place }) => place === "head");
      const auto = wornKinds({}).head;
      return [
        heads.find((one) => has(one) && one.kind !== auto).kind,
        heads.find((one) => !has(one)).kind,
      ];
    });
    // Looking at a piece saves nothing.
    await piece(mine).focus();
    await p.locator("#wardrobe-status", { hasText: "Trying" }).waitFor();
    const tried = await robot();
    assert.notEqual(tried, plainRobot);
    assert.equal(outfit(), null);
    await piece(locked).click({ force: true });
    await p.locator("#wardrobe-status", { hasText: "on GitHub" }).waitFor();
    assert.equal(await robot(), plainRobot);
    assert.equal(outfit(), null);
    await p.route("**/api/pinmon/outfit*", (route) => route.abort(), {
      times: 1,
    });
    await piece(mine).focus();
    await p.keyboard.press("Enter");
    await p.locator("#wardrobe-status", { hasText: "Try again" }).waitFor();
    assert.equal(await art(p), placed);
    await piece(mine).focus();
    await p.keyboard.press("Enter");
    await p.locator("#wardrobe-status", { hasText: "wears it now" }).waitFor();
    assert.deepEqual(outfit(), { head: mine });
    assert.equal(await robot(), tried);
    assert.equal(
      await p.evaluate(() => document.activeElement.dataset.piece),
      mine,
    );
    if (process.env.SHOTS) {
      await p.screenshot({ path: process.env.SHOTS + "/armor.png" });
      await p.setViewportSize({ width: 390, height: 844 });
      await p.screenshot({ path: process.env.SHOTS + "/armor-phone.png" });
      await p.setViewportSize({ width: 1280, height: 720 });
    }
    // An empty chest, and a back piece that waits for its rank.
    await place("chest").click();
    await piece("").click();
    await place("chest").filter({ hasText: "Empty" }).waitFor();
    await place("back").click();
    await p
      .locator("#wardrobe-status", { hasText: "It shows from Diamond" })
      .waitFor();
    await place("head").click();
    await piece("auto").click();
    await piece("auto").and(p.locator('[aria-pressed="true"]')).waitFor();
    assert.deepEqual(outfit(), { chest: "" });
    // Arrows go from the places to the pieces, and Escape closes the page.
    await place("head").focus();
    for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowDown");
    assert.notEqual(
      await p.evaluate(() => document.activeElement.dataset.piece),
      undefined,
    );
    await p.keyboard.press("Escape");
    const dressedArt = await art(p);
    await p.reload();
    await p.waitForFunction(() => snapshot?.outfit);
    assert.equal(await art(p), dressedArt);
    await p.context().close();

    // On a phone, the first tap shows a piece and the second wears it.
    p = await open(1, "", {
      ...{ hasTouch: true, isMobile: true },
      viewport: { width: 390, height: 844 },
    });
    await p.waitForFunction(() => snapshot?.outfit);
    await p.evaluate(() => openWardrobe());
    await piece(mine).tap();
    await p.locator("#wardrobe-status", { hasText: "Trying" }).waitFor();
    await p.waitForTimeout(150);
    assert.deepEqual(outfit(), { chest: "" });
    await piece(mine).tap();
    await p.locator("#wardrobe-status", { hasText: "wears it now" }).waitFor();
    assert.deepEqual(outfit(), { chest: "", head: mine });
    await p.context().close();

    // A new player sees a capsule until the first sync, then it opens.
    seed(2, null);
    rememberOrigin(db, "github:2", 1300000000000);
    p = await open(2, "", {}, () => {
      const real = window.fetch;
      // This server has no data token, so it cannot say that a sync waits.
      window.fetch = async (...args) => {
        const response = await real(...args);
        if (args[0] !== "/api/pinmon") return response;
        return Response.json({ ...(await response.json()), state: "queued" });
      };
    });
    await p.waitForFunction(() => snapshot && inCapsule());
    const shell = await art(p);
    assert.equal(
      await p.evaluate(() => pinmonPicture.capsule(capsuleGenes())),
      shell,
    );
    await p.evaluate(() => avatar.click());
    await p.locator("main dialog p", { hasText: "is inside" }).waitFor();
    await p.keyboard.press("Escape");
    seed(2, 600);
    await p.locator("#evolution .rank", { hasText: "CAPSULE" }).waitFor();
    await done(p).waitFor({ timeout: 12000 });
    assert.equal(await p.locator("#form-name").innerText(), "Silver");
    await done(p).click();
    assert.notEqual(await art(p), shell);
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => evolution.open), false);

    // New ranks wait while the account date is still unknown.
    seed(5, 600);
    db.exec("UPDATE origins SET created=NULL,met=0 WHERE profile='github:5'");
    p = await open(5);
    await p.waitForFunction(() => snapshot && inCapsule());
    await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => evolution.open), false);
    db.exec(
      "UPDATE origins SET created=1300000000000 WHERE profile='github:5'",
    );
    await p.reload();
    await done(p).waitFor({ timeout: 12000 });

    // A nickname has the starter robot and may pick a role.
    db.exec("INSERT INTO profiles VALUES('nickname:ana','ana')");
    db.prepare("INSERT INTO sessions(hash,profile,expires) VALUES(?,?,?)").run(
      createHash("sha256").update("3").digest("hex"),
      "nickname:ana",
      Date.now() + 100000,
    );
    p = await open(3);
    await p.waitForFunction(() => snapshot);
    assert.equal(await art(p), await p.evaluate(() => pinmonLook.of(0, null)));
    await p.evaluate(() => openMedals());
    await p
      .locator("#medal-cards", { hasText: "Sign in with GitHub" })
      .waitFor();
    await medal("role-top").click();
    await pressed("role-top");
    await p.reload();
    await p.waitForFunction(() => snapshot);
    assert.equal(await p.evaluate(() => medalSummary()), "Top");
    await p.keyboard.press("Escape");
    // It can dress in the first pieces, and the choice stays in the browser.
    await p.evaluate(() => openWardrobe());
    assert.equal(await p.locator('#pieces [aria-disabled="true"]').count(), 5);
    await p.locator('#stand [data-place="chest"]').click();
    await p.locator('#pieces [data-piece=""]').click();
    await p.locator("#wardrobe-status", { hasText: "wears it now" }).waitFor();
    await p.reload();
    await p.waitForFunction(() => snapshot);
    assert.deepEqual(await p.evaluate(() => wornOutfit()), { chest: "" });
  }
  // One GitHub account in two browsers.
  async function rewardsJourney() {
    seed(1, 600, 110);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const row = (query) => db.prepare(query).get();
    const feat = (kind) =>
      db
        .prepare("SELECT n FROM feats WHERE profile='github:1' AND kind=?")
        .get(kind)?.n;
    const worn = () =>
      JSON.parse(
        row("SELECT worn FROM outfits WHERE profile='github:1'")?.worn ?? "{}",
      );
    const fresh = () => row("SELECT count(*) AS n FROM pieces WHERE fresh=1").n;
    const p = await open(1);
    await p.waitForFunction(() => snapshot?.counts);
    const key = await p.evaluate(() => account.saveKey);
    const leave = async (game, change) => {
      await p.evaluate((name) => (location.hash = name), game);
      await p.waitForSelector("iframe");
      await p.waitForFunction(
        () =>
          document.querySelector("iframe").contentDocument?.readyState ===
          "complete",
      );
      await p.evaluate(change, key);
      await p.evaluate(() => (location.hash = ""));
    };
    const prize = p.locator("#prize");
    // A climb that passes 50 m gives two pieces. One of them came with Go.
    await leave("skyrunner", (key) =>
      localStorage.setItem("pingoBest:" + key, 70),
    );
    await p.locator("#prize[open]").waitFor();
    assert.equal(feat("climb"), 70);
    assert.match(await prize.innerText(), /Climb 50 m in Skyrunner · Done/);
    assert.equal(await p.locator("#prizes button").count(), 1);
    if (process.env.SHOTS)
      await p.screenshot({ path: process.env.SHOTS + "/prize.png" });
    const before = await p.evaluate(() => poseArt(currentStage));
    await p.keyboard.press("Enter");
    await prize.getByText("Your robot wears it").waitFor();
    assert.deepEqual(worn(), { head: "web" });
    assert.notEqual(await p.evaluate(() => poseArt(currentStage)), before);
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => !prize.open);
    await p.waitForTimeout(200);
    assert.equal(fresh(), 0);
    // The same climb gives nothing again.
    await p.reload();
    await p.waitForFunction(() => snapshot?.counts?.climb === 70);
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => prize.open), false);

    // Good care counts once a day, and only when pinmon is well.
    const pet = (full, xp) =>
      p.evaluate(
        ([key, full, xp]) =>
          withPets("readwrite", (pets) => {
            pets.put(
              { ...hatch(Date.now()), full, joy: 80, energy: 80, xp },
              key,
            );
          }),
        [key, full, xp],
      );
    await leave("tamagotchi", () => {});
    await p.waitForTimeout(300);
    await pet(20, 3);
    await p.evaluate(() => refresh());
    await p.waitForTimeout(400);
    assert.equal(feat("care"), undefined);
    await pet(80, 4);
    await p.evaluate(() => refresh());
    await p.locator("#prize[open]").waitFor();
    assert.equal(feat("care"), 1);
    assert.equal(await p.locator("#prizes button").count(), 2);
    await p.keyboard.press("Escape");
    await pet(80, 5);
    await p.evaluate(() => refresh());
    await p.waitForTimeout(400);
    assert.equal(feat("care"), 1);

    // A lost answer is sent again at the next visit home.
    await p.route("**/api/pinmon/feat*", (route) => route.abort());
    await leave("skyrunner", (key) =>
      localStorage.setItem("pingoBest:" + key, 230),
    );
    await p.waitForTimeout(300);
    assert.equal(feat("climb"), 70);
    await p.unroute("**/api/pinmon/feat*");
    await p.evaluate(() => refresh());
    await p.locator("#prize[open]").waitFor();
    assert.equal(feat("climb"), 230);
    await p.keyboard.press("Escape");

    // A Memory Card brings its score, but no pieces.
    const owned = row("SELECT count(*) AS n FROM pieces").n;
    await p.evaluate(async () => {
      const card = await readLocal();
      await insertCard({ ...card, best: 700, pet: { ...card.pet, xp: 90 } });
      refresh();
    });
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => bestClimb()), 700);
    assert.equal(feat("climb"), 230);
    assert.equal(row("SELECT count(*) AS n FROM pieces").n, owned);

    // Maxi's trips count when they arrive, and the piece shows at home.
    await p.evaluate(() => openWorld());
    await p.waitForFunction(() => planetOpen());
    await p.locator(".planet-stop").nth(4).click({ force: true });
    await p.locator(".maxi", { hasText: "Enter Historical" }).waitFor({
      timeout: 25000,
    });
    await p.waitForFunction(() => snapshot.counts["trip-historical"]);
    assert.equal(await p.evaluate(() => prize.open), false);
    await p.evaluate(() => world.close());
    await p.locator("#prize[open]").waitFor();
    await p.keyboard.press("Escape");

    // The Armor page tells what comes next.
    await p.evaluate(() => openWardrobe());
    const goals = await p.locator("#piece-goals").innerText();
    assert.match(goals, /Climb 300 m in Skyrunner \(230 of 300\)/);
    assert.match(goals, /on 3 days.*\(1 of 3\)/);
    assert.match(goals, /Maxi/);
    assert.match(goals, /postcard/);
    if (process.env.SHOTS) {
      await p.locator("#piece-goals").scrollIntoViewIfNeeded();
      await p.screenshot({ path: process.env.SHOTS + "/goals.png" });
    }
    await p.context().close();
  }
  async function onlineJourney() {
    seed(7, 600);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const key = "github:7";
    const evolution = () =>
      db.prepare("SELECT best_half_xp n FROM pinmons").get().n;
    const evolved = evolution();
    const enter = async () => {
      const page = await open(7);
      await page.waitForFunction(() => routes.length && currentStage === 2);
      return page;
    };
    // Changes the pet as Tamagotchi would, without the online copy knowing.
    const care = (page, xp, best = 0) =>
      page.evaluate(
        async ([key, xp, best]) => {
          if (best) localStorage["pingoBest:" + key] = best;
          await withPets("readwrite", async (pets, events) => {
            pets.put({ ...hatch(Date.now()), xp }, key);
            events.put(true, [key, String(xp)]);
          });
        },
        [key, xp, best],
      );
    const local = (page) =>
      page.evaluate(async () => {
        const { pet, best } = await withPets("readonly", readCard);
        return [pet?.xp ?? null, best];
      });
    const sync = (page) =>
      page.evaluate(async () => {
        await syncOnline();
        return onlineState;
      });
    const stored = () => {
      const row = db.prepare("SELECT card FROM saves").get();
      if (!row) return null;
      const { pet, best } = JSON.parse(row.card);
      return [pet.xp, best];
    };
    const status = (page) => page.locator("#memory-status");
    const choose = (page, name) =>
      page.getByRole("button", { name, exact: true }).click();

    // Nothing leaves the browser until the player turns it on.
    const first = await enter();
    await care(first, 42, 120);
    assert.equal(await sync(first), "off");
    assert.equal(stored(), null);
    await first.evaluate(() => openMemory());
    await choose(first, "Online save · Off");
    await choose(first, "Not now");
    assert.equal(stored(), null);
    await choose(first, "Online save · Off");
    await choose(first, "Turn on");
    await status(first).filter({ hasText: "Online save is on" }).waitFor();
    assert.deepEqual(stored(), [42, 120]);
    await first.keyboard.press("Escape");

    // An empty browser picks the save up by itself.
    const second = await enter();
    await second.waitForFunction(() => onlineState === "on");
    assert.deepEqual(await local(second), [42, 120]);

    // Real play uploads by itself, and an open game shows the update.
    await first.evaluate(() => (location.hash = "tamagotchi"));
    const game = first.frameLocator("iframe");
    await game.locator("#points").filter({ hasText: "Care 9" }).waitFor();
    await second.evaluate(() => (location.hash = "tamagotchi"));
    await second.frameLocator("iframe").locator("#play").click();
    for (let i = 0; i < 40 && stored()[0] !== 43; i++)
      await second.waitForTimeout(100);
    assert.deepEqual(stored(), [43, 120]);
    assert.equal(await sync(first), "on");
    assert.deepEqual(await local(first), [43, 120]);
    await game.locator("#food").filter({ hasText: "4 snacks" }).waitFor();
    for (const page of [first, second]) {
      await page.evaluate(() => (location.hash = ""));
      await page.waitForSelector("iframe", { state: "detached" });
      await sync(page);
    }

    // The higher score wins without touching the pet.
    await second.evaluate(
      (key) => (localStorage["pingoBest:" + key] = 500),
      key,
    );
    await sync(second);
    await sync(first);
    assert.deepEqual(await local(first), [43, 500]);

    // Both change while one is offline. Neither is replaced without asking.
    await first.route("**/api/save**", (route) => route.abort());
    await care(first, 50);
    assert.equal(await sync(first), "offline");
    await care(second, 60);
    assert.equal(await sync(second), "on");
    await first.unroute("**/api/save**");
    assert.equal(await sync(first), "conflict");
    await first.getByText("Your pet changed in two places").waitFor();
    assert.deepEqual(
      [await local(first), stored()],
      [
        [50, 500],
        [60, 500],
      ],
    );
    // Leaving the question open changes nothing.
    await first.keyboard.press("Escape");
    assert.equal(await sync(first), "conflict");
    assert.deepEqual(
      [await local(first), stored()],
      [
        [50, 500],
        [60, 500],
      ],
    );
    await first.evaluate(() => openMemory());
    await choose(first, "Keep this browser");
    await status(first).filter({ hasText: "now online" }).waitFor();
    assert.deepEqual(stored(), [50, 500]);
    assert.equal(await first.evaluate(() => previousCard().pet.xp), 60);
    await first.keyboard.press("Escape");
    assert.equal(await sync(second), "on");
    assert.deepEqual(await local(second), [50, 500]);

    // The other answer takes the online save and keeps the local one.
    await care(first, 70);
    await sync(first);
    await care(second, 80);
    assert.equal(await sync(second), "conflict");
    await second.getByText("Your pet changed in two places").waitFor();
    await choose(second, "Use online save");
    await status(second).filter({ hasText: "Online save loaded" }).waitFor();
    assert.deepEqual(await local(second), [70, 500]);
    assert.equal(await second.evaluate(() => previousCard().pet.xp), 80);
    await second.keyboard.press("Escape");

    // A browser that lost its pet gets it back instead of uploading nothing.
    await second.evaluate(
      (key) => withPets("readwrite", async (pets) => void pets.delete(key)),
      key,
    );
    assert.equal(await sync(second), "on");
    assert.deepEqual(
      [await local(second), stored()],
      [
        [70, 500],
        [70, 500],
      ],
    );

    // A server restored from an old backup must not undo newer care.
    const old = JSON.parse(db.prepare("SELECT card FROM saves").get().card);
    db.prepare("UPDATE saves SET revision='old',saved_at=1,card=?").run(
      JSON.stringify({ ...old, pet: { ...old.pet, xp: 10 } }),
    );
    assert.equal(await sync(first), "conflict");
    assert.deepEqual(await local(first), [70, 500]);
    await choose(first, "Keep this browser");
    await status(first).filter({ hasText: "now online" }).waitFor();
    assert.deepEqual(stored(), [70, 500]);

    // Turning it off deletes the online copy and nothing else.
    await choose(first, "Online save · On");
    await choose(first, "Turn off");
    await status(first).filter({ hasText: "Online save is off" }).waitFor();
    assert.equal(stored(), null);
    assert.equal(await sync(second), "off");
    assert.equal(stored(), null);
    assert.deepEqual(await local(first), [70, 500]);
    assert.deepEqual(await local(second), [70, 500]);
    // Care XP and online saves never touch evolution.
    assert.equal(evolution(), evolved);

    // Nicknames have no online save.
    db.exec("INSERT INTO profiles VALUES('nickname:guest','guest')");
    db.prepare("INSERT INTO sessions(hash,profile,expires) VALUES(?,?,?)").run(
      createHash("sha256").update("8").digest("hex"),
      "nickname:guest",
      Date.now() + 100000,
    );
    const guest = await open(8);
    await guest.waitForFunction(() => routes.length && snapshot);
    await guest.evaluate(() => openMemory());
    await guest.locator("#memory article").waitFor();
    assert.equal(await guest.locator("#memory-online").isVisible(), false);
  }
  async function mainJourney() {
    seed(1, 1673.5);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const p = await open(1);
    await p.waitForFunction(() => currentStage === 2);
    async function explore(page) {
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      const world = page.locator("#world");
      await world.locator(".planet canvas").waitFor();
      // Hold a key to walk. Pinmon moves and Maxi can be met on the way.
      const at = () => page.evaluate(() => [...planet.player.at]);
      const start = await at();
      await world.getByRole("button", { name: "Talk to Maxi" }).waitFor();
      await page.keyboard.down("ArrowUp");
      await page.waitForFunction(
        (from) => planetMath.angle(from, planet.player.at) > 0.1,
        start,
      );
      await page.keyboard.up("ArrowUp");
      const stopped = await at();
      await page.waitForTimeout(80);
      assert.ok(
        await page.evaluate(
          (from) => planetMath.angle(from, planet.player.at) < 0.1,
          stopped,
        ),
      );
      // Tapping the ground walks there.
      const ground = await world.locator(".planet canvas").boundingBox();
      const tapped = await at();
      await page.mouse.click(
        ground.x + ground.width * 0.5,
        ground.y + ground.height * 0.65,
      );
      await page.waitForFunction(
        (from) => planetMath.angle(from, planet.player.at) > 0.1,
        tapped,
      );
      // Maxi leads to a stop, which opens the same region screen.
      await page.evaluate(() => talkToMaxi());
      const maxi = world.locator(".maxi");
      assert.equal(await maxi.getByRole("button").count(), 8);
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await maxi
        .getByRole("button", { name: "Enter Systems" })
        .waitFor({ timeout: 20000 });
      await page.keyboard.press("Enter");
      await world.getByRole("searchbox").waitFor();
      assert.equal(await world.locator("h2").innerText(), "Systems");
      await world.locator("#world-back").click();
      await world.getByRole("button", { name: "Enter Systems" }).waitFor();
      await world.getByRole("button", { name: "List view" }).click();
      await world.locator(".world-grid button").first().waitFor();
      assert.equal(await world.locator(".world-grid button").count(), 6);
      await page.keyboard.press("ArrowRight");
      assert.match(
        await page.evaluate(() => document.activeElement.textContent),
        /Functional/,
      );
      await world.getByRole("button", { name: /^Concurrent/ }).click();
      await world.getByRole("searchbox").fill("elix");
      await world.getByRole("button", { name: /Elixir/ }).click();
      await world.getByRole("button", { name: "Gleam", exact: true }).click();
      await world.getByRole("link").waitFor();
      assert.equal(await world.locator("h2").innerText(), "Gleam");
      await world.locator("#world-back").click();
      await world.getByRole("link").waitFor();
      await world.locator("#world-back").click();
      assert.equal(await world.getByRole("searchbox").inputValue(), "elix");
      await world.locator("#world-back").click();
      await world.getByRole("button", { name: /All languages/ }).click();
      await world.getByRole("button", { name: /Next/ }).click();
      assert.match(await world.locator("[role=status]").innerText(), /11–20/);
      await world.getByRole("searchbox").fill("C++");
      await world
        .locator(".world-results button")
        .filter({ hasText: /^C\+\+1983/ })
        .click();
      await world.getByRole("link").waitFor();
      await world.locator("#world-close").click();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowUp");
    }
    await p.keyboard.press("ArrowLeft");
    await p.keyboard.press("Enter");
    await p.locator("#journal[open]").waitFor();
    await p.locator("#views button").last().click();
    assert.match(await p.locator("#report").innerText(), /\+2\.5 XP/);
    assert.match(
      await p.locator("#report").innerText(),
      /2026 public commits\s*\+5/,
    );
    assert.match(await p.locator("#report").innerText(), /same time window/);
    await p.keyboard.press("Escape");
    await p.keyboard.press("ArrowRight");
    await explore(p);
    for (const key of ["ArrowLeft", "ArrowLeft", "ArrowDown", "Enter"])
      await p.keyboard.press(key);
    await p.locator("#badges[open]").waitFor();
    assert.equal(await p.locator("#medals button").count(), 6);
    assert.equal(await p.locator('#medals [aria-disabled="false"]').count(), 2);
    await p.locator('[data-badge="pages"]').press("Enter");
    assert.equal(await p.locator("#pin").isVisible(), false);
    await p.locator('[data-badge="languages-10"]').click();
    await p.locator("#pin .insignia").waitFor();
    await p.keyboard.press("Escape");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await p.locator("#share-preview").waitFor();
    assert.match(await p.locator("#share-info").innerText(), /Private/);
    assert.equal(await p.locator("#share-handle").isChecked(), false);
    await p.locator("#share-handle").check();
    await p.locator("#share-xp").check();
    await p.locator("#share-action").click();
    await p.locator("#share-links").waitFor();
    await p.locator("#share-preview").waitFor();
    const url = await p.locator("#share-url").inputValue();
    assert.equal(
      await p.locator("#share-code").inputValue(),
      "[![My pinmon](" + url + "/card.svg)](" + url + ")",
    );
    const visitor = await b.newPage({ viewport: { width: 375, height: 740 } });
    await visitor.goto(url);
    assert.match(await visitor.locator("main").innerText(), /@tester1/);
    assert.match(await visitor.locator("main").innerText(), /1,697.5 XP/);
    await visitor.goto(url + "/card.svg");
    assert.equal(
      await visitor.evaluate(() => document.documentElement.localName),
      "svg",
    );
    await p.locator("#share-action").click();
    await p.locator("#share-links").waitFor({ state: "hidden" });
    await p.locator("#share-preview").waitFor();
    assert.match(await p.locator("#share-info").innerText(), /Private/);
    assert.equal((await visitor.reload()).status(), 404);
    await visitor.close();
    await p.keyboard.press("Escape");
    await p.reload();
    await p.locator("#pin .insignia").waitFor();
    await p.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open("pingo-tamagotchi", 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore("pets");
          req.result.createObjectStore("events");
        };
        req.onsuccess = () => resolve(req.result);
      });
      const tx = db.transaction(["pets", "events"], "readwrite");
      tx.objectStore("pets").put({ ...hatch(Date.now()), xp: 42 }, "tester1");
      tx.objectStore("events").put(true, ["tester1", "888"]);
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
      localStorage.pingoBest = 91;
      localStorage["pingoBest:github:1"] = 11;
    });
    async function go(hash) {
      await p.evaluate((h) => (location.hash = h), hash);
    }
    const game = () => p.frames()[1];
    const progression = async () => {
      const { earned, history, preview } = await p.evaluate(async () =>
        (await fetch("/api/pinmon")).json(),
      );
      return { earned, history, preview };
    };
    const beforePlay = await progression();
    assert.ok(beforePlay.earned);
    await go("tamagotchi");
    const pet = p.frameLocator("iframe");
    await pet.locator("#copy").click();
    await pet.locator("#pet image").waitFor();
    await game().waitForFunction(
      () => document.querySelector("#points").textContent === "Care 9",
    );
    const art = await pet.locator("#pet image").getAttribute("href");
    assert.equal(
      decodeURIComponent(art.split(",")[1]).replace(
        'width="48" height="48" ',
        "",
      ),
      await p.evaluate(() => poseArt(2, "idle", "front")),
    );
    const saves = () =>
      game().evaluate(async () => {
        const tx = db.transaction(["pets", "events"]);
        const get = (r) =>
          new Promise((resolve) => (r.onsuccess = () => resolve(r.result)));
        return Promise.all([
          get(tx.objectStore("pets").get("tester1")),
          get(tx.objectStore("pets").get("github:1")),
          get(tx.objectStore("events").count()),
        ]);
      });
    let [original, copy, count] = await saves();
    assert.deepEqual(original, copy);
    assert.equal(count, 2);
    await pet.locator("#play").click();
    await pet.locator("#message").filter({ hasText: "+1 care" }).waitFor();
    await pet.locator("#feed").click();
    await pet.locator("#message").filter({ hasText: "Yum!" }).waitFor();
    assert.equal((await saves())[1].xp, original.xp + 2);
    assert.deepEqual(await progression(), beforePlay);
    await go("skyrunner");
    await pet.locator("canvas").waitFor();
    await game().waitForFunction(() => costume?.image.naturalWidth === 48);
    assert.deepEqual(await game().evaluate(() => [costume.image.src, best]), [
      art,
      11,
    ]);
    // The robot reaches the header, both games and the planet.
    const robot = await open(1);
    await robot.waitForFunction(() => snapshot?.origin?.created);
    const drawn = await robot.evaluate(() => poseArt(currentStage));
    assert.match(drawn, /viewBox="0 0 96 96"/);
    assert.equal(
      await robot.evaluate(() => avatar.querySelector("svg").children.length),
      drawn.split("<path").length - 1,
    );
    const front = await robot.evaluate(() =>
      poseArt(currentStage, "idle", "front"),
    );
    assert.notEqual(front, drawn);
    for (const name of ["tamagotchi", "skyrunner"]) {
      await robot.evaluate((name) => (location.hash = name), name);
      const image = await (name === "skyrunner"
        ? robot
            .waitForFunction(() =>
              document
                .querySelector("iframe")
                ?.contentWindow.eval(
                  "typeof costume === 'object' && costume.image.naturalWidth && costume.image.src",
                ),
            )
            .then((value) => value.jsonValue())
        : robot
            .frameLocator("iframe")
            .locator("#pet image")
            .getAttribute("href"));
      if (process.env.SHOTS)
        await robot.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
      assert.equal(
        decodeURIComponent(image.slice(image.indexOf(",") + 1)).replace(
          'width="48" height="48" ',
          "",
        ),
        front,
      );
    }
    await robot.evaluate(() => (location.hash = ""));
    await robot.evaluate(() => openWorld());
    await robot.waitForFunction(() => planetOpen());
    if (process.env.SHOTS) {
      await robot.waitForTimeout(400);
      await robot.screenshot({ path: process.env.SHOTS + "/planet.png" });
    }
    await robot.context().close();
    async function runRoute(page) {
      const frame = page.frameLocator("iframe");
      await frame.locator("#route").waitFor();
      const sky = page.frames()[1];
      // Align three ledges so the real jump loop can run without timed input.
      await sky.evaluate(() => {
        for (const [i, island] of state.islands.entries()) {
          island.x = 200;
          island.y = i * 90;
        }
      });
      await frame.locator("#route").click();
      await frame.getByRole("button", { name: /^Three skies/ }).click();
      for (const answer of [".erl", ".ex", ".gleam"]) {
        await frame.locator("#stop").waitFor();
        if (answer === ".erl") {
          await frame.getByRole("button", { name: ".ex", exact: true }).click();
          assert.match(await frame.locator("#task").innerText(), /Try again/);
        }
        await frame.getByRole("button", { name: answer, exact: true }).click();
      }
      await frame.getByText("Keep climbing").waitFor();
      assert.match(await frame.locator("#task").innerText(), /collected/);
      return sky.evaluate(() => score());
    }
    // A new postcard gives a piece at home.
    const newPiece = async (name) => {
      await p.locator("#prize[open]", { hasText: name }).waitFor();
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !prize.open);
    };
    const firstScore = await runRoute(p);
    assert.equal(await game().evaluate(() => echo > 0 && ripple > 0), true);
    await go("");
    await p.waitForSelector("iframe", { state: "detached" });
    await newPiece("Three skies");
    await go("skyrunner");
    assert.equal(await runRoute(p), firstScore);
    assert.match(await pet.locator("#task").innerText(), /already collected/);
    assert.deepEqual(await progression(), beforePlay);
    await go("");
    await p.waitForSelector("iframe", { state: "detached" });
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await p.locator("#gallery[open]").waitFor();
    await p.locator('[data-route="first-route"]').waitFor();
    assert.match(await p.locator("#gallery-status").innerText(), /^1 of 4/);
    assert.equal(await p.locator("#gallery .missing").count(), 3);
    await p.keyboard.press("Escape");

    // A second route has its own postcard and leaves the first alone.
    await go("skyrunner");
    await pet.locator("#route").waitFor();
    await game().evaluate(() => {
      for (const [i, island] of state.islands.entries()) {
        island.x = 200;
        island.y = i * 90;
      }
    });
    await pet.locator("#route").click();
    assert.match(
      await pet.getByRole("button", { name: /^Three skies/ }).innerText(),
      /Collected/,
    );
    await pet.getByRole("button", { name: /^Message isles/ }).click();
    for (const answer of ["Simula", ".st", ".rb"]) {
      await pet.locator("#stop").waitFor();
      await pet.getByRole("button", { name: answer, exact: true }).click();
    }
    await pet.getByText("Postcard collected!").waitFor();
    await go("");
    await p.waitForSelector("iframe", { state: "detached" });
    await newPiece("Message isles");
    await p.evaluate(() => openGallery());
    await p.locator('[data-route="message-isles"]:not(.missing)').waitFor();
    assert.match(await p.locator("#gallery-status").innerText(), /^2 of 4/);
    await p.keyboard.press("Escape");
    await go("tamagotchi");
    await pet.locator("#pet image").waitFor();
    await game().waitForFunction(
      () => document.querySelector("#points").textContent === "Care 9",
    );
    assert.equal(await pet.locator("#legacy").isVisible(), false);
    await game().evaluate(
      () =>
        new Promise((resolve) => {
          const tx = db.transaction("pets", "readwrite");
          tx.objectStore("pets").delete("github:1");
          tx.oncomplete = resolve;
        }),
    );
    await go("");
    await p.waitForSelector("iframe", { state: "detached" });
    await go("tamagotchi");
    await pet.locator("#fresh").click();
    await game().waitForFunction(
      () => document.querySelector("#points").textContent === "Care 1",
    );
    const after = await saves();
    assert.deepEqual(after[0], original);
    assert.equal(after[1].xp, 0);
    const direct = await p.context().newPage();
    await direct.goto(origin + "/pingo-skyrunner/index.html");
    assert.equal(await direct.evaluate(() => best), 91);
    await direct.goto(origin + "/pingo-tamagotchi/index.html");
    assert.equal(await direct.locator("#pet path").count(), 3);
    assert.equal(await direct.evaluate(() => window.pingitProfile), undefined);
    seed(2, null);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    await p
      .context()
      .addCookies([{ name: "pingo_sid", value: "2", url: origin }]);
    await p.evaluate(() => recheck());
    await p.waitForFunction(
      () => window.location.hash === "" && account?.saveKey === "github:2",
    );
    await go("skyrunner");
    await pet.locator("canvas").waitFor();
    assert.equal(await game().evaluate(() => best), 0);
    assert.equal(await runRoute(p), firstScore);
    assert.equal((await progression()).earned, null);
    const nick = "nickname:tester1";
    db.prepare("INSERT INTO profiles VALUES(?,?)").run(nick, "tester1");
    db.prepare("INSERT INTO sessions(hash,profile,expires) VALUES(?,?,?)").run(
      createHash("sha256").update("3").digest("hex"),
      nick,
      Date.now() + 100000,
    );
    const mobile = await open(3, "#skyrunner", {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    assert.equal(await runRoute(mobile), firstScore);
    assert.equal(await mobile.evaluate(() => hasPostcard("first-route")), true);
    assert.equal(
      db
        .prepare("SELECT count(*) n FROM unlocks WHERE reward='first-route'")
        .get().n,
      2,
    );
    await mobile.locator("#game button").tap();
    await mobile.locator("nav button").nth(2).tap();
    await mobile.locator("nav button").nth(1).tap();
    const entry = mobile.locator("section button").nth(1);
    await entry.tap();
    await entry.tap();
    await mobile.locator("#badges[open]").waitFor();
    assert.equal(
      await mobile.locator('#medals [aria-disabled="true"]').count(),
      6,
    );
    assert.match(await mobile.locator("#badge-status").innerText(), /Preview/);
    await mobile.context().close();
    // Carry a pet to another browser with a card file, then switch back.
    const putSave = (page, key, xp, ids, best) =>
      page.evaluate(
        async ([key, xp, ids, best]) => {
          localStorage["pingoBest:" + key] = best;
          await withPets("readwrite", async (pets, events) => {
            pets.put({ ...hatch(Date.now()), xp }, key);
            for (const id of ids) events.put(true, [key, id]);
          });
        },
        [key, xp, ids, best],
      );
    const getSave = (page) =>
      page.evaluate(async () => {
        const { pet, events, best } = await withPets("readonly", readCard);
        return [pet?.xp ?? null, events, best];
      });
    seed(6, 600);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const first = await open(6);
    await first.waitForFunction(() => routes.length && currentStage === 2);
    await first.evaluate(() => openMemory());
    await first.locator("#memory article").waitFor();
    assert.equal(await first.locator("#memory-save").isDisabled(), true);
    await first.keyboard.press("Escape");
    await putSave(first, "github:6", 42, ["888", "999"], 120);
    for (let i = 0; i < 3; i++) await first.keyboard.press("ArrowLeft");
    for (let i = 0; i < 4; i++) await first.keyboard.press("ArrowDown");
    await first.keyboard.press("Enter");
    const saving = first.waitForEvent("download");
    await first.locator("#memory-save").click();
    const file = await (await saving).path();
    assert.match(
      (await saving).suggestedFilename(),
      /^pingit-tester6-.*pingit$/,
    );
    const sealed = readFileSync(file, "utf8");
    // Random encrypted text can contain any few letters, so look for whole
    // values, also in the decoded bytes.
    const bytes = Buffer.from(sealed.split(".")[1], "base64url");
    for (const seen of [sealed, bytes.toString("latin1")])
      assert.doesNotMatch(seen, /tester6|"999"/);
    const formArt = await first.evaluate(() => poseArt(2));

    const second = await open(3, "", {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    await second.waitForFunction(() => routes.length && snapshot);
    await putSave(second, nick, 5, ["7"], 300);
    await second.evaluate(() => openMemory());
    await second.locator("#memory article").waitFor();
    assert.equal(await second.locator("#memory-restore").isVisible(), false);
    const status = second.locator("#memory-status");
    await second.locator("#memory-file").setInputFiles({
      name: "edited.pingit",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(sealed.slice(0, 40) + "AAAA" + sealed.slice(40)),
    });
    await status.filter({ hasText: "It was changed" }).waitFor();
    await second.locator("#memory-file").setInputFiles(file);
    await second.getByText("Card from @tester6").waitFor();
    assert.equal(await second.locator("#memory article").count(), 2);
    await second.locator("#memory-keep").tap();
    assert.deepEqual(await getSave(second), [5, ["7"], 300]);
    await second.locator("#memory-file").setInputFiles(file);
    await second.locator("#memory-use").tap();
    await status.filter({ hasText: "Card loaded" }).waitFor();
    // Claimed events travel with the pet. The higher score stays.
    assert.deepEqual(await getSave(second), [42, ["888", "999"], 300]);
    // The nickname shows the evolved form from the card, even after a reload.
    await second.reload();
    await second.waitForFunction(() => currentStage === 2);
    assert.equal(await second.evaluate(() => poseArt(currentStage)), formArt);
    await second.locator("#avatar").tap();
    await second.locator("#form-name").filter({ hasText: "Silver" }).waitFor();
    await second.keyboard.press("Escape");
    await second.evaluate(() => openJournal());
    await second.locator("#form").filter({ hasText: "Silver" }).waitFor();
    assert.match(await second.locator("#level").innerText(), /Lv 55/);
    assert.match(
      await second.locator("#owner").innerText(),
      /@tester1 · Card from @tester6/,
    );
    for (const tab of await second.locator("#views button").all())
      await tab.tap();
    await second.keyboard.press("Escape");
    // A card made here passes the same form on.
    assert.equal(
      await second.evaluate(async () => {
        const card = await withPets("readonly", readCard);
        const again = await askCards("seal", JSON.stringify(card));
        return JSON.parse(await askCards("open", again)).look.owner;
      }),
      "tester6",
    );
    await second.evaluate(() => openMemory());
    await second.locator("#memory-restore").tap();
    await second.locator("#memory-use").tap();
    await status.filter({ hasText: "restored" }).waitFor();
    assert.deepEqual(await getSave(second), [5, ["7"], 300]);
    assert.equal(await second.evaluate(() => currentStage), 0);
    await second.locator("#memory-restore").tap();
    await second.locator("#memory-use").tap();
    await status.filter({ hasText: "restored" }).waitFor();
    // Without room to keep the current save, nothing is replaced.
    await second.locator("#memory-file").setInputFiles(file);
    await putSave(second, nick, 6, [], 300);
    await second.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw Error("full");
      };
    });
    await second.locator("#memory-use").tap();
    await status.filter({ hasText: "did not work" }).waitFor();
    assert.equal((await getSave(second))[0], 6);
    await second.goto(origin + "/#tamagotchi");
    await second.reload();
    await second
      .frameLocator("iframe")
      .locator("#points")
      .filter({ hasText: "Care 2" })
      .waitFor();
    await second.context().close();
    await first.context().close();
    // Delete one account with its local saves. Others stay intact.
    seed(5, 600);
    db.exec("UPDATE rank_history SET revealed_at=earned_at");
    const leaving = await open(5);
    await leaving.waitForFunction(() => currentStage === 2);
    await leaving.evaluate(async () => {
      localStorage["pingoBest:github:5"] = 7;
      localStorage["pingoBest:github:6"] = 8;
      localStorage["pingit:iron-peaks:github:5"] = 1;
      localStorage["pingit:previous-save:github:5"] = 1;
      const db = await new Promise((resolve) => {
        const req = indexedDB.open("pingo-tamagotchi", 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore("pets");
          req.result.createObjectStore("events");
        };
        req.onsuccess = () => resolve(req.result);
      });
      const tx = db.transaction(["pets", "events"], "readwrite");
      for (const key of ["github:5", "github:6"]) {
        tx.objectStore("pets").put(hatch(Date.now()), key);
        tx.objectStore("events").put(true, [key, "1"]);
      }
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
      openRemoval();
    });
    assert.equal(await leaving.locator("#removal-action").isDisabled(), true);
    await leaving.locator("#removal-local").check();
    await leaving.locator("#removal-confirm").check();
    await leaving.locator("#removal-action").click();
    await leaving.waitForFunction(() => document.title.includes("Welcome"));
    assert.deepEqual(
      await leaving.evaluate(async () => {
        const db = await new Promise((resolve) => {
          const req = indexedDB.open("pingo-tamagotchi", 1);
          req.onsuccess = () => resolve(req.result);
        });
        const tx = db.transaction(["pets", "events"]);
        const keys = (name) =>
          new Promise((resolve) => {
            const req = tx.objectStore(name).getAllKeys();
            req.onsuccess = () => resolve(req.result);
          });
        return [
          await keys("pets"),
          await keys("events"),
          localStorage["pingoBest:github:5"] ??
            localStorage["pingit:iron-peaks:github:5"] ??
            localStorage["pingit:previous-save:github:5"] ??
            null,
          localStorage["pingoBest:github:6"],
        ];
      }),
      [["github:6"], [["github:6", "1"]], null, "8"],
    );
    assert.equal(
      db.prepare("SELECT count(*) n FROM profiles WHERE id='github:5'").get().n,
      0,
    );
    await leaving.context().close();
    await p.evaluate(() => logout());
    await p.waitForFunction(() => document.title.includes("Welcome"));
    await p.waitForSelector("iframe", { state: "detached" });
    assert.deepEqual(errors, []);
    console.log("Game and atlas browser checks passed");
  }
} finally {
  await b.close();
  server.close();
  db.close();
  rmSync(directory, { recursive: true });
}
