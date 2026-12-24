import test from "node:test";
import assert from "node:assert/strict";
import card from "./card.js";
import { DatabaseSync } from "node:sqlite";
import { createSeal } from "./seal.mjs";
import { migrate } from "./storage.mjs";
import { languageTraits } from "./evolution/progression.mjs";
import { catalog } from "./public-data.mjs";
import game from "./pingo-tamagotchi/game.js";

const now = Date.parse("2026-12-24T00:00:00Z");
const pet = { ...game.hatch(now - 5000), xp: 42, food: 9, skills: [0, 1] };
const save = {
  owner: "tester1",
  pet,
  events: ["1", "22"],
  best: 120,
  postcards: ["first-route"],
};
function database(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  return db;
}
const traits = languageTraits([{ share: 1, types: ["static"], paradigms: [] }]);
const look = {
  owner: "tester1",
  level: 57,
  total: 640.5,
  traits,
  origin: {
    id: 583231,
    created: 1767225600000,
    elements: ["fire", "water"],
    element: "water",
  },
  armor: { head: "web", arms: "data", legs: "web" },
  outfit: { head: "data", chest: "", legs: "future" },
};
const text = (change = {}) =>
  JSON.stringify({ ...card.make(save, now), ...change });

test("a card keeps the pet, claimed events, best score and postcards", () => {
  const loaded = card.parse(text(), now);
  assert.deepEqual(loaded.pet, pet);
  assert.deepEqual(loaded.events, ["1", "22"]);
  assert.equal(loaded.best, 120);
  assert.deepEqual(loaded.postcards, ["first-route"]);
  assert.equal(card.make({ ...save, pet: undefined }, now).pet, null);
});

test("events claimed by older saves move out of the pet", () => {
  const made = card.make({ ...save, pet: { ...pet, seen: ["22", "333"] } });
  assert.deepEqual(made.events, ["1", "22", "333"]);
  assert.deepEqual(made.pet.seen, []);
});

test("a full card fits the file limit once sealed", (t) => {
  const events = Array.from(
    { length: 25000 },
    (_, i) =>
      String(10 ** 19 + i * 1e6)
        .padStart(20, "1")
        .slice(0, 14) + String(i).padStart(6, "0"),
  );
  const made = card.make({ ...save, events }, now);
  assert.equal(made.events.length, 20000);
  const { seal } = createSeal(database(t));
  assert.ok(seal("card", JSON.stringify(made)).length <= card.maxBytes);
});

test("a clock ahead of this browser cannot freeze the pet", () => {
  const loaded = card.parse(
    text({ pet: { ...pet, at: now + 1e9, synced: now + 1e9 } }),
    now,
  );
  assert.equal(loaded.pet.at, now);
  assert.equal(loaded.pet.synced, now);
});

test("other files and newer cards are explained", () => {
  for (const other of ["", "{", "null", "[]", "3", "{}"])
    assert.throws(() => card.parse(other), /not a Pingit memory card/);
  assert.throws(() => card.parse(text({ version: 2 })), /newer Pingit/);
});

test("edited cards cannot add unexpected values", () => {
  const markup = '"><img src=x onerror=alert(1)>';
  for (const change of [
    { owner: markup },
    { best: -1 },
    { best: "5" },
    { events: ["1", "1"] },
    { events: [markup] },
    { events: null },
    { postcards: ["../x"] },
    { pet: undefined },
    { pet: 5 },
    { pet: { ...pet, full: markup } },
    { pet: { ...pet, joy: 101 } },
    { pet: { ...pet, food: 1.5 } },
    { pet: { ...pet, xp: 1e12 } },
    { pet: { ...pet, skills: [0, 0] } },
    { pet: { ...pet, skills: [markup] } },
    { pet: { ...pet, at: null } },
  ])
    assert.throws(
      () => card.parse(text(change), now),
      /damaged/,
      JSON.stringify(change),
    );
  const extra = card.parse(text({ earned: 1, pet: { ...pet, stage: 4 } }), now);
  assert.equal("earned" in extra, false);
  assert.equal("stage" in extra.pet, false);
});

test("a card carries the evolved form with checked artwork values", () => {
  assert.deepEqual(card.make({ ...save, look }, now).look, look);
  // Every documented language trait must survive the check.
  const languages = catalog.languages;
  assert.ok(languages.length > 50);
  const all = languageTraits(
    languages.map((row) => ({ ...row, share: 1 / languages.length })),
  );
  assert.deepEqual(
    card.make({ ...save, look: { ...look, traits: all } }, now).look.traits,
    all,
  );
  // Older cards still open. They have no origin or armor, and may carry the
  // genes of the first pinmons.
  const { origin, armor, outfit, ...older } = look;
  const genetics = { version: 1, base: { ears: "folded" } };
  const first = card.make({ ...save, look: { ...older, genetics } }, now).look;
  assert.deepEqual(first, {
    ...older,
    ...{ origin: null, armor: null, outfit: null },
  });
  const { element, ...hatched } = { ...origin, polyglot: true, hatched: true };
  const before = card.make(
    { ...save, look: { ...older, origin: hatched } },
    now,
  );
  assert.deepEqual(before.look.origin, { ...origin, element: "fire" });
  const blank = { ...hatched, elements: [] };
  assert.equal(
    card.make({ ...save, look: { ...look, origin: blank } }, now).look.origin
      .element,
    null,
  );
  for (const change of [
    { origin: "x" },
    { origin: { ...origin, id: 0 } },
    { origin: { ...origin, created: 1.5 } },
    { origin: { ...origin, created: "<b>" } },
    { origin: { ...origin, elements: ["fire", "fire"] } },
    { origin: { ...origin, elements: ["metal"] } },
    { origin: { ...origin, element: "wind" } },
    { origin: { ...origin, elements: null } },
    { armor: "web" },
    { armor: { ...armor, head: "<b>" } },
    { armor: { head: "web" } },
    { outfit: { head: "<b>" } },
    { outfit: { "<b>": "web" } },
    { outfit: { head: 1 } },
    { level: 0 },
    { level: 1.5 },
    { level: "57" },
    { level: 1e9 },
    { level: undefined, stage: "Wizard" },
    { level: undefined, stage: "constructor" },
    { total: -1 },
    { traits: { types: { "<img>": 1 }, paradigms: {} } },
  ])
    assert.throws(
      () => card.make({ ...save, look: { ...look, ...change } }, now),
      /damaged/,
      JSON.stringify(change),
    );
});

test("a card from before ranks opens at the first level of its stage", () => {
  const { level, ...old } = look;
  for (const [stage, expected] of [
    ["Intern", 1],
    ["Junior", 55],
    ["Mid-level", 110],
    ["Senior", 200],
    ["Specialist", 350],
  ]) {
    const opened = card.parse(text({ look: { ...old, stage } }), now).look;
    assert.equal(opened.level, expected);
    assert.equal("stage" in opened, false);
  }
});

test("a sealed card hides its contents and rejects any change", (t) => {
  const db = database(t);
  const { seal, open } = createSeal(db);
  const sealed = seal("card", text());
  assert.equal(open("card", sealed), text());
  assert.doesNotMatch(
    Buffer.from(sealed.split(".")[1], "base64url").toString("latin1"),
    /tester1|first-route/,
  );
  assert.notEqual(seal("card", text()), sealed);
  const [head, body] = sealed.split(".");
  const bytes = Buffer.from(body, "base64url");
  for (let i = 0; i < bytes.length; i++) {
    const edited = Buffer.from(bytes);
    edited[i] ^= 1;
    assert.equal(open("card", head + "." + edited.toString("base64url")), null);
  }
  for (const other of [null, "", text(), "pingit1.", sealed.slice(0, -4)])
    assert.equal(open("card", other), null);
  assert.equal(open("look", sealed), null);
  // The key survives a restart.
  assert.equal(createSeal(db).open("card", sealed), text());
});

test("only Pingits that share a card key open each other's cards", (t) => {
  const mine = database(t);
  const key = "cousins-memory-card-key";
  const before = createSeal(mine).seal("card", "old");
  assert.equal(createSeal(database(t)).open("card", before), null);
  const shared = createSeal(mine, key);
  assert.equal(shared.open("card", before), "old");
  assert.equal(
    createSeal(database(t), key).open("card", shared.seal("card", "new")),
    "new",
  );
  assert.throws(() => createSeal(mine, "short"), /CARD_KEY/);
});
