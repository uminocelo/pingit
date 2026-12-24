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
function lowest(parts, angles) {
  let low = Infinity;
  for (const [i, m] of body.arrange(parts, identity, angles).entries()) {
    const data = parts[i].solid;
    for (let k = 0; k < data.length; k += 9)
      low = Math.min(
        low,
        m[1] * data[k] + m[5] * data[k + 1] + m[9] * data[k + 2] + m[13],
      );
  }
  return low;
}
const own = genes.limits.form.slice(2);
test("every form is complete and stays over the ground", () => {
  const drawn = new Set();
  for (const [i, form] of own.entries())
    for (const height of [0, 9]) {
      const g = genes.create(player(i + 1), {
        ...{ form, height },
        build: genes.limits.build[(i + height) % 8],
      });
      const parts = creature.build(height ? 4 : 0, g, ["water", "fire"]);
      const has = (name) => parts.some((p) => p.name === name);
      assert.equal(new Set(parts.map((p) => p.name)).size, parts.length);
      assert.equal(has("tail0"), g.tails > 0);
      assert.equal(has("beak"), form === "bird");
      assert.equal(has("domeL"), form === "frog" || form === "toad");
      assert.equal(has("abdomen"), g.wings === "insect");
      assert.equal(has("fluke"), ["fish", "shark", "whale"].includes(form));
      assert.equal(has("curl"), form === "seahorse");
      assert.equal(has("coil0"), /snake|caecilian/.test(form));
      assert.equal(
        has("mantle"),
        ["squid", "octopus", "jellyfish"].includes(form),
      );
      if (!height) drawn.add(JSON.stringify(parts));
      for (const { solid, flat, parent } of parts) {
        assert(parent === null || has(parent));
        for (const data of [solid, flat]) assert(data.every(Number.isFinite));
      }
      for (const [time, walking, calm] of [
        [0, false, true],
        [300, true, false],
        [800, true, false],
        [1500, false, false],
      ]) {
        const low = lowest(parts, creature.pose(g, time, walking, calm));
        assert(low > -0.09, `${low} ${JSON.stringify(g)}`);
      }
    }
  assert.equal(drawn.size, own.length);
});
test("each form moves in its own way", () => {
  const moves = (form, part) => {
    const g = genes.create(player(1), { form });
    return [300, 500].map(
      (time) => creature.pose(g, time, true, false)[part]?.turn,
    );
  };
  // Fish bend side to side, and whales up and down.
  const [shark] = moves("shark", "fluke"),
    [whale] = moves("whale", "fluke");
  assert(shark[0] === 0 && shark[1] !== 0);
  assert(whale[0] !== 0 && whale[1] === 0);
  for (const [form, part] of [
    ["octopus", "shinL0"],
    ["seahorse", "curl"],
  ]) {
    const [a, b] = moves(form, part);
    assert.notDeepEqual([...a], [...b]);
  }
  // Frogs hop with both hind legs together, and salamanders take turns.
  const legs = (form) => {
    const g = genes.create(player(1), { form, legs: 4 });
    const pose = creature.pose(g, 150, true, false);
    return ["legL1", "legR1"].map((name) => JSON.stringify(pose[name].turn));
  };
  assert.equal(...legs("frog"));
  assert.notEqual(...legs("newt"));
});
test("a frog's hind legs are longer than its front ones", () => {
  const reach = (form, i) => {
    const g = genes.create(player(1), { form, legs: 4, height: 5 });
    const parts = creature.build(0, g);
    return ["shinL", "footL"]
      .map((n) => parts.find((p) => p.name === n + i).pivot)
      .reduce((sum, pivot) => sum + Math.hypot(...pivot), 0);
  };
  assert(reach("frog", 1) > reach("frog", 0) * 1.5);
  // A salamander's four legs are the same.
  assert(Math.abs(reach("newt", 1) / reach("newt", 0) - 1) < 0.1);
});
