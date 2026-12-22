import test from "node:test";
import assert from "node:assert/strict";
import {
  careSample,
  climbSample,
  simulate,
  scenario,
  caps,
} from "./gameplay-balance.mjs";
import { createEvaluator, stages } from "./progression.mjs";

const profile = "github:7",
  other = "github:8";
const day = 86_400_000;
function event(id, at, source = "care-pair", owner = profile) {
  return { id, at, profile: owner, source, evidence: "server" };
}

test("real game loops repeat quickly without issuing evolution XP", () => {
  assert.equal(careSample(100), 200);
  assert.deepEqual(climbSample(), { stops: 3, seconds: 2.1, metres: 31 });
  const evaluate = createEvaluator({ languages: [] });
  const sample = {
    stars: 0,
    publicCommits: 999,
    repositories: 0,
    languageBytes: {},
  };
  const result = evaluate({
    ...sample,
    careXP: 200,
    score: 31,
    gameplayXP: 50,
    unlocks: ["first-route"],
  });
  assert.deepEqual(result, evaluate(sample));
  assert.equal(result.stage, "Intern");
  assert.equal(result.remaining, 0.5);
});

test("model ignores nickname, unproven, malformed and arbitrary score events", () => {
  const result = simulate([
    event("a", 0, "care-pair", "nickname:alice"),
    event("b", 0, "care-pair", "github:0"),
    { ...event("c", 0), evidence: "client" },
    event("d", 0, "score"),
    event("", 0),
    { ...event("e", 0), amount: 1000 },
  ]);
  assert.deepEqual(result.decisions, [
    ...Array(5).fill("ineligible"),
    "awarded",
  ]);
  assert.equal(result.xp(profile), 0.5);
  assert.throws(
    () => simulate([event("later", 1), event("earlier", 0)]),
    /chronological/,
  );
});

test("UTC rollover does not revive spent or capped receipts, even across games and accounts", () => {
  const events = [
    event("a", day - 1),
    event("b", day - 1),
    event("c", day - 1, "three-skies"),
    event("d", day - 1, "three-skies"),
    event("e", day - 1, "three-skies", other),
    event("a", day),
    event("b", day),
    event("a", day, "three-skies", other),
    event("f", day),
  ];
  const account = simulate(events);
  assert.deepEqual(account.decisions, [
    "awarded",
    "source",
    "awarded",
    "day",
    "awarded",
    "replay",
    "replay",
    "replay",
    "awarded",
  ]);
  assert.equal(account.xp(profile), 1.5);
  assert.equal(account.xp(other), 0.5);
  assert.equal(
    simulate([...events, ...events.map((e) => ({ ...e, at: 2 * day }))]).xp(
      profile,
    ),
    1.5,
  );
});

test("caps apply to consecutive UTC dates across month and week boundaries", () => {
  const start = Date.UTC(2026, 11, 29);
  const events = [];
  for (let i = 0; i < 8; i++)
    for (const game of ["care-pair", "three-skies"])
      events.push(event(game + i, start + i * day, game));
  const result = simulate(events);
  assert.deepEqual(result.decisions.slice(10), [
    ...Array(4).fill("seven-days"),
    "awarded",
    "awarded",
  ]);
  assert.equal(result.xp(profile), 6);
  assert.equal(scenario(30, ["care-pair"]), 15);
  assert.equal(scenario(30), 22);
  assert.equal(scenario(365), 50);
  assert.equal(scenario(365, ["three-skies"]), 50);
  assert.ok(caps.lifetimeHalf / 2 <= stages[1][1] * 0.1);
});
