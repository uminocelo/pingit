import test from "node:test";
import assert from "node:assert/strict";
import card from "./card.js";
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

test("a full card fits the file limit", () => {
  const events = Array.from(
    { length: 25000 },
    (_, i) =>
      String(10 ** 19 + i * 1e6)
        .padStart(20, "1")
        .slice(0, 14) + String(i).padStart(6, "0"),
  );
  const made = card.make({ ...save, events }, now);
  assert.equal(made.events.length, 20000);
  assert.ok(JSON.stringify(made).length <= card.maxBytes);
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
