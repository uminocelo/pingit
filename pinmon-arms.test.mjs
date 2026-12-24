import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const { genes, creature, body } = vm.runInNewContext(
  ["./planet.js", "./pinmon-3d.js", "./pinmon-genes.js", "./pinmon-creature.js"]
    .map(read)
    .join("\n") +
    "\n({ genes: pinmonGenes, creature: pinmonCreature, body: pinmonBody })",
);
const player = (id, change) => ({
  id,
  firstLogin: 1767225600000,
  seed: "abc",
  ...change,
});
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// The middle of every forearm and hand, and the lowest point of the arms.
function arms(parts, angles) {
  const placed = body.arrange(parts, identity, angles);
  const hands = [];
  let low = Infinity;
  for (const [k, { name, solid }] of parts.entries()) {
    if (!/^(arm|fore)/.test(name)) continue;
    const m = placed[k],
      sum = [0, 0, 0];
    for (let i = 0; i < solid.length; i += 9)
      for (const c of [0, 1, 2]) {
        const v =
          m[c] * solid[i] +
          m[4 + c] * solid[i + 1] +
          m[8 + c] * solid[i + 2] +
          m[12 + c];
        sum[c] += v / (solid.length / 9);
        if (c === 1) low = Math.min(low, v);
      }
    if (/^fore/.test(name)) hands.push(sum);
  }
  return { hands, low };
}
function check(fixed) {
  const g = genes.create(player(1), fixed);
  for (const gene in fixed) assert.equal(g[gene], fixed[gene]);
  const parts = creature.build(0, g);
  for (const [walking, calm] of [
    [false, true],
    [false, false],
    [true, false],
  ]) {
    const { hands, low } = arms(parts, creature.pose(g, 300, walking, calm));
    const note = JSON.stringify({ fixed, walking, calm });
    assert.equal(hands.length, g.arms);
    assert(low > -0.09, `${low} ${note}`);
    for (const a of hands)
      for (const b of hands)
        if (a !== b) {
          const apart = Math.hypot(...a.map((v, c) => v - b[c]));
          assert(apart > 0.085, `${apart} ${note}`);
        }
  }
}
const upright = { orientation: "vertical", legs: 2 };
test("arms never cover each other on any build", () => {
  const hands = { armShape: "hands", armLength: "medium" };
  for (const arms of [4, 6])
    for (const build of genes.limits.build) {
      check({ ...upright, ...hands, arms, height: 0, build });
      const level = { orientation: "horizontal", legs: 4 };
      check({ ...level, ...hands, arms, height: 9, build });
    }
});
