// Offline what-if model only. Never imported by the service or either game.
import { hatch, update } from "../pingo-tamagotchi/game.js";
import { createGame, tick, dt } from "../pingo-skyrunner/physics.js";
import { stages } from "./progression.mjs";

const dayMs = 86_400_000;
const sources = ["care-pair", "three-skies"];
export const caps = Object.freeze({
  perSourceHalf: 1,
  dayHalf: 2,
  sevenDaysHalf: 10,
  lifetimeHalf: 100,
});

// Inputs represent synthetic, already adjudicated server events in receipt order.
// A real verifier cannot rely on a flag or timestamps supplied by a browser.
export function simulate(events) {
  const seen = new Set();
  const balances = new Map();
  let previous = -1;
  const decisions = events.map(({ profile, id, source, at, evidence }) => {
    if (!Number.isSafeInteger(at) || at < previous)
      throw Error("Expected chronological server time");
    previous = at;
    if (
      !/^github:[1-9][0-9]*$/.test(profile) ||
      evidence !== "server" ||
      typeof id !== "string" ||
      !id.trim() ||
      !sources.includes(source)
    )
      return "ineligible";
    if (seen.has(id)) return "replay";
    // Consume even capped events. They cannot become eligible tomorrow.
    seen.add(id);
    const day = Math.floor(at / dayMs);
    if (!balances.has(profile)) balances.set(profile, { half: 0, awards: [] });
    const account = balances.get(profile);
    if (account.half >= caps.lifetimeHalf) return "lifetime";
    const recent = account.awards.filter((a) => a.day >= day - 6);
    const today = recent.filter((a) => a.day === day);
    if (today.length >= caps.dayHalf) return "day";
    if (today.filter((a) => a.source === source).length >= caps.perSourceHalf)
      return "source";
    if (recent.length >= caps.sevenDaysHalf) return "seven-days";
    account.awards.push({ day, source });
    account.half++;
    return "awarded";
  });
  return { decisions, xp: (profile) => (balances.get(profile)?.half ?? 0) / 2 };
}

// No idle regeneration, external snacks or upgrades.
export function careSample(cycles) {
  const pet = hatch(0);
  for (let i = 0; i < cycles; i++) {
    for (const action of ["play", "feed", "rest"]) update(pet, 0, action);
  }
  return pet.xp;
}

// A repeatable fixture using the real physics and three ordinary 90-unit
// climbs. No puzzle, reading or network time is included.
export function climbSample() {
  const state = createGame();
  const targets = [300, 200, 300];
  state.islands = state.islands.slice(0, 4);
  for (let i = 1; i <= 3; i++)
    Object.assign(state.islands[i], {
      x: targets[i - 1],
      y: i * 90,
      w: 72,
      item: -1,
    });
  // Keep random additional ledges well above the fixture.
  state.islands.push({ ...state.islands[3], y: 1100 });
  let highest = 0,
    stops = 0,
    steps = 0;
  while (!state.dead && stops < 3 && steps * dt < 10) {
    const dx = targets[stops] - state.x;
    tick(state, Math.abs(dx) > 2 ? Math.sign(dx) : 0);
    steps++;
    if (state.hit !== null && state.y > highest) {
      highest = state.y;
      stops++;
    }
  }
  return {
    stops,
    seconds: Number((steps * dt).toFixed(3)),
    metres: Math.floor(state.top / 10),
  };
}

export function scenario(days, games = sources) {
  const profile = "github:1";
  const events = [];
  for (let day = 0; day < days; day++)
    for (const source of games)
      events.push({
        profile,
        id: day + "-" + source,
        source,
        at: day * dayMs,
        evidence: "server",
      });
  return simulate(events).xp(profile);
}

if (import.meta.main) {
  console.log("Synthetic fixtures only. Live evolution XP from gameplay: 0.");
  console.log("100 care cycles at a fixed clock:", careSample(100), "local XP");
  console.log("Three higher landings:", climbSample());
  console.table(
    [1, 7, 30, 70, 365].map((days) => ({
      days,
      oneGame: scenario(days, [sources[0]]),
      bothGames: scenario(days),
    })),
  );
  console.table(
    stages.slice(1).map(([stage, threshold], i) => {
      const gap = threshold - stages[i][1];
      return {
        stage,
        gap,
        maximumShare: ((100 * caps.lifetimeHalf) / 2 / gap).toFixed(2) + "%",
      };
    }),
  );
}
