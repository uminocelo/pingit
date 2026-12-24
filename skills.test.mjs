import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import skills from "./skills.js";
import sparks from "./sparks.js";
import { habits, offerClasses } from "./evolution/habits.mjs";
import { routes } from "./evolution/atlas.mjs";
import {
  chooseSkills,
  deleteProfile,
  migrate,
  readSkills,
  rememberOrigin,
  spendSpark,
} from "./storage.mjs";

const player = "github:1";
function database(t, level = 1) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','one')");
  db.prepare("INSERT INTO sparks VALUES(?,0,0,0,900,0,0,?)").run(
    player,
    sparks.cost(level),
  );
  return db;
}
const classNames = Object.keys(skills.classes);
const ids = [
  ...skills.care,
  ...Object.values(skills.elements),
  ...classNames.flatMap(skills.classSkills),
].map(([id]) => id);
const build = (change) => ({ ...skills.empty, ...change });

test("a level gives a point every five levels until Master", () => {
  assert.deepEqual(
    [1, 4, 5, 9, 10, 55, 349, 350, 351, 9000].map(skills.levelPoints),
    [0, 0, 1, 1, 2, 11, 69, 70, 70, 70],
  );
});
test("every skill has its own id, and Tamagotchi knows the care skills", () => {
  assert.equal(ids.length, 4 + 5 + 24);
  assert.equal(new Set(ids).size, ids.length);
  assert(ids.every((id) => /^[a-z-]+$/.test(id)));
  const { hatch, update } = createRequire(import.meta.url)(
    "./pingo-tamagotchi/game.js",
  );
  // The hub sends the place in the list, so the order must match the game.
  const after = (skill, action, change = {}) => {
    const pet = { ...hatch(0), full: 50, energy: 20, ...change };
    update(pet, 3600000, action, undefined, [skill]);
    return pet;
  };
  assert.equal(after(0, "feed").full, 86);
  assert.equal(after(1).full, 48);
  assert.equal(after(2, "play").joy, 82);
  assert.equal(after(3).energy, 60);
});
test("points limit the choice, and moving them is free", (t) => {
  const db = database(t, 15);
  const read = () => readSkills(db, player);
  assert.equal(read().left, 3);
  assert.equal(
    chooseSkills(db, player, build({ learned: ["picnic", "slow-burn"] })).left,
    0,
  );
  for (const refused of [
    ["picnic", "slow-burn", "zoomies"],
    ["picnic", "picnic"],
    ["unknown"],
    ["constructor"],
    "picnic",
  ])
    assert.equal(chooseSkills(db, player, build({ learned: refused })), null);
  assert.deepEqual(read().learned, ["picnic", "slow-burn"]);
  assert.equal(
    chooseSkills(db, player, build({ learned: ["catnap"] })).left,
    1,
  );
  assert.equal(chooseSkills(db, player, skills.empty).left, 3);
  deleteProfile(db, player);
  assert.equal(db.prepare("SELECT count(*) AS n FROM skills").get().n, 0);
});
test("each goal gives its points once", (t) => {
  const db = database(t);
  const points = () => readSkills(db, player).points;
  const unlock = (reward) =>
    db.prepare("INSERT INTO unlocks VALUES(?,?,1)").run(player, reward);
  unlock("stars-100");
  for (const [id] of routes.slice(0, 3)) unlock(id);
  assert.equal(points(), 0);
  unlock(routes[3][0]);
  assert.equal(points(), 2);
  const level = () =>
    db.prepare("UPDATE sparks SET spent=0 WHERE profile=?").run(player);
  for (let i = 0; i < 60; i++) {
    // Sparks spent in another game do not count for this goal.
    spendSpark(db, player, "skyrunner", "sky-" + i, 0);
    if (i < 49) spendSpark(db, player, "tamagotchi", "pet-" + i, 0);
    level();
  }
  assert.equal(points(), 2);
  spendSpark(db, player, "tamagotchi", "last", 0);
  level();
  assert.equal(points(), 4);
  assert.deepEqual(readSkills(db, player).goals, [
    { id: "postcards", have: 4 },
    { id: "keeper", have: 50 },
  ]);
});
test("choices that the points no longer reach are ignored, not deleted", () => {
  const view = (level) =>
    skills.view(
      { level, elements: [], counts: { postcards: 0, keeper: 0 } },
      build({ learned: ["catnap"], role: "mid" }),
    );
  assert.deepEqual(view(1).learned, []);
  assert.deepEqual(view(10).learned, ["catnap"]);
});

test("a class needs Silver and an offer, and its skills go with it", (t) => {
  const db = database(t, 54);
  const choose = (change, offers = ["monk", "bard", "rogue"]) =>
    chooseSkills(db, player, build(change), offers);
  assert.equal(choose({ class: "monk" }), null);
  // Roles are free for everyone.
  assert.equal(choose({ role: "carry" }).role, "carry");
  assert.equal(choose({ role: "goalkeeper" }), null);
  db.prepare("UPDATE sparks SET spent=?").run(sparks.cost(55));
  assert.equal(choose({ class: "wizard" }), null);
  assert.equal(choose({ class: "constructor" }), null);
  assert.equal(choose({ learned: ["quick-strikes"] }), null);
  const monk = { class: "monk", learned: ["quick-strikes"] };
  assert.equal(choose(monk).left, 3);
  assert.equal(choose({ ...monk, class: "bard" }), null);
  // Newer habits may offer others, and the chosen class stays.
  assert.equal(choose({ ...monk, role: "top" }, ["bard"]).class, "monk");
  assert.equal(choose({ class: "bard" }, ["bard"]).left, 11);
});
test("element skills need the element, and four skills fit in a match", (t) => {
  const db = database(t, 350);
  rememberOrigin(db, player, 1);
  const known = (...elements) =>
    db.prepare("UPDATE origins SET elements=?").run(JSON.stringify(elements));
  const choose = (change) => chooseSkills(db, player, build(change), ["monk"]);
  known("fire");
  assert.equal(choose({ learned: ["puddle"] }), null);
  assert.ok(choose({ learned: ["fire-burst"], equipped: ["fire-burst"] }));
  // An empty name keeps a place free, so a skill can go on any part.
  const legs = ["", "", "", "fire-burst"];
  assert.deepEqual(
    choose({ learned: ["fire-burst"], equipped: legs }).equipped,
    legs,
  );
  assert.equal(choose({ equipped: ["", "", "", "", ""] }), null);
  assert.equal(choose({ equipped: ["fire-burst"] }), null);
  assert.equal(choose({ learned: ["picnic"], equipped: ["picnic"] }), null);
  known("fire", "water", "wind", "earth", "spirit");
  const five = Object.values(skills.elements).map(([id]) => id);
  assert.equal(choose({ learned: five, equipped: five }), null);
  assert.equal(
    choose({ learned: five, equipped: five.slice(1) }).equipped.length,
    4,
  );
  // Master has points for everything one pinmon can learn.
  const all = [
    ...skills.care,
    ...skills.matchSkills(Object.keys(skills.elements), "monk"),
  ].map(([id]) => id);
  assert.ok(choose({ class: "monk", learned: all }).left > 0);
});
test("GitHub habits offer three classes, and each class has its player", () => {
  const typical = {
    created: Date.UTC(2023, 0, 1),
    asOf: "2026-12-01T00:00:00Z",
    repositories: 12,
    publicCommits: 300,
    years: [100, 100, 100].map((commits, i) => ({ year: 2023 + i, commits })),
    languages: [
      { name: "Java", share: 0.6 },
      { name: "TypeScript", share: 0.4 },
    ],
  };
  const players = {
    barbarian: { years: [{ commits: 290 }, { commits: 5 }, { commits: 5 }] },
    bard: { hasPages: true, hasReadme: true },
    cleric: { repositories: 1 },
    druid: {
      languages: ["Java", "Kotlin", "Swift", "Dart"].map((name) => ({
        name,
        share: 0.25,
      })),
    },
    fighter: { years: Array(9).fill({ commits: 34 }) },
    monk: { languages: [{ name: "Java", share: 1 }] },
    paladin: { created: Date.UTC(2009, 0, 1) },
    ranger: { repositories: 90 },
    rogue: { languages: [{ name: "Python", share: 1 }] },
    sorcerer: { languages: [{ name: "Elixir", share: 1 }] },
    warlock: { languages: [{ name: "Rust", share: 1 }] },
    wizard: { languages: Array(20).fill({ name: "Java", share: 0.05 }) },
  };
  assert.deepEqual(Object.keys(players), classNames);
  assert.deepEqual(Object.keys(habits(typical)), classNames);
  for (const [name, change] of Object.entries(players)) {
    const offers = offerClasses({ ...typical, ...change }, 7);
    assert.equal(new Set(offers).size, 3);
    assert.ok(offers.slice(0, 2).includes(name), name + ": " + offers);
  }
  // Someone without any activity still gets three, and old results work.
  assert.equal(offerClasses({}).length, 3);
  assert.notDeepEqual(offerClasses({}, 1), offerClasses({}, 5));
  // Sorting is the same on every sync.
  assert.deepEqual(offerClasses(typical, 7), offerClasses(typical, 7));
});

test("a match skill takes the first free place, and leaves it empty", () => {
  const { take, drop } = skills;
  assert.deepEqual(take([], "a"), ["a", "", "", ""]);
  assert.deepEqual(take(["", "b"], "a"), ["a", "b", "", ""]);
  const full = ["a", "b", "c", "d"];
  assert.deepEqual(take(full, "e"), full);
  assert.deepEqual(drop(full, ["b", "d"]), ["a", "", "c", ""]);
});
