import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import skills from "./skills.js";
import sparks from "./sparks.js";
import { routes } from "./evolution/atlas.mjs";
import {
  chooseSkills,
  deleteProfile,
  migrate,
  readSkills,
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
const ids = skills.tree.flatMap((branch) => branch.skills.map(([id]) => id));

test("a level gives a point every five levels until Master", () => {
  assert.deepEqual(
    [1, 4, 5, 9, 10, 55, 349, 350, 351, 9000].map(skills.levelPoints),
    [0, 0, 1, 1, 2, 11, 69, 70, 70, 70],
  );
});
test("every skill has its own id, and Tamagotchi knows the care skills", () => {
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
  assert.equal(skills.tree[0].skills.length, 4);
});
test("points limit the choice, and moving them is free", (t) => {
  const db = database(t, 15);
  const read = () => readSkills(db, player);
  assert.equal(read().left, 3);
  assert.equal(chooseSkills(db, player, ["picnic", "slow-burn"]).left, 0);
  for (const refused of [
    ["picnic", "slow-burn", "zoomies"],
    ["picnic", "picnic"],
    ["unknown"],
    ["constructor"],
    "picnic",
  ])
    assert.equal(chooseSkills(db, player, refused), null);
  assert.deepEqual(read().learned, ["picnic", "slow-burn"]);
  assert.equal(chooseSkills(db, player, ["catnap"]).left, 1);
  assert.equal(chooseSkills(db, player, []).left, 3);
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
    skills.view(level, { postcards: 0, keeper: 0 }, ["catnap"]);
  assert.deepEqual(view(1).learned, []);
  assert.deepEqual(view(10).learned, ["catnap"]);
});
