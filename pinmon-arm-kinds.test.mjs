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
const kinds = genes.limits.armShape.flatMap((armShape) =>
  genes
    .options("armLength", { armShape })
    .map((armLength) => ({ armShape, armLength })),
);
test("every kind and length of arm clears the ground and the other arms", () => {
  assert.equal(new Set(kinds.map((k) => k.armShape)).size, 7);
  for (const [i, kind] of kinds.entries())
    for (const arms of [2, 4, 6]) {
      const height = [0, 9, 4][(i + arms / 2) % 3];
      check({ ...upright, ...kind, arms, height });
    }
  for (const armShape of genes.limits.armShape) {
    const [armLength] = genes.options("armLength", { armShape }).slice(-1);
    check({ legs: 0, arms: 4, height: 0, armShape, armLength });
    check({ legs: 8, arms: 2, height: 0, armShape, armLength });
  }
});
test("arm lengths follow the kind of arm", () => {
  const list = (armShape) => [...genes.options("armLength", { armShape })];
  assert.deepEqual(list("sloth"), ["extra long"]);
  assert.deepEqual(list("monkey"), ["long", "extra long"]);
  assert.deepEqual(list("flipper"), ["short", "medium"]);
  const size = (armLength) => {
    const g = genes.create(player(1), {
      ...{ ...upright, arms: 2, height: 9, armShape: "hands" },
      armLength,
    });
    const parts = creature.build(0, g);
    return Math.hypot(...parts.find((p) => p.name === "foreL0").pivot);
  };
  const sizes = [...genes.limits.armLength].map(size);
  assert.deepEqual(
    sizes,
    [...sizes].sort((a, b) => a - b),
  );
  assert(sizes[3] > sizes[0] * 2.5);
});
