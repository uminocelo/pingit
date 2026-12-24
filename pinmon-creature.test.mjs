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
  created: 1767225600000,
  ...change,
});
const polyglot = { polyglot: true };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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
test("each element has its own gear, and stage 0 has none", () => {
  const g = genes.create(player(3), { arms: 2 });
  const draw = (stage, element) =>
    JSON.stringify(creature.build(stage, g, [].concat(element)));
  for (const stage of [1, 2, 3, 4])
    assert.equal(
      new Set(genes.elements.map((e) => draw(stage, e))).size,
      genes.elements.length,
    );
  assert.equal(new Set(genes.elements.map((e) => draw(0, e))).size, 1);
  assert(draw(2, "unknown") === draw(2, "neutral"));
  assert(draw(2, []) === draw(2, "neutral"));
  // Learned elements change the charms and nothing else.
  const parts = (known) =>
    Object.fromEntries(
      creature.build(4, g, known).map((p) => [p.name, JSON.stringify(p)]),
    );
  const before = parts(["fire"]),
    after = parts(["fire", "water"]);
  assert.deepEqual(
    Object.keys(after).filter((name) => after[name] !== before[name]),
    ["orbit"],
  );
});
const place = (parts, angles, name) => {
  const i = parts.findIndex((p) => p.name === name);
  return [...body.arrange(parts, identity, angles)[i].slice(12, 15)];
};
test("height changes the whole body, not only the legs", () => {
  const size = (height, name) => {
    const g = genes.create(player(1), {
      ...{ orientation: "vertical", legs: 2, arms: 2, build: "compact" },
      height,
    });
    const parts = creature.build(0, g);
    const data = parts.find((p) => p.name === name).solid;
    const ys = data.filter((_, i) => i % 9 === 1);
    return Math.max(...ys) - Math.min(...ys);
  };
  for (const name of ["legL0", "torso", "head", "armL0", "foreL0"])
    assert(size(9, name) > size(0, name) * 1.2, name);
  // Small pinmons have the larger head for their body.
  assert(
    size(0, "head") / size(0, "torso") > size(9, "head") / size(9, "torso"),
  );
});
test("a snake's head sits on its neck, also when it moves", () => {
  for (const [height, form] of [
    [0, "snake"],
    [5, "snake"],
    [9, "snake"],
    [4, "sea snake"],
    [6, "seahorse"],
  ]) {
    const g = genes.create(player(1), { form, height });
    const parts = creature.build(1, g);
    for (const time of [0, 400, 900]) {
      const angles = creature.pose(g, time, true, false);
      const head = place(parts, angles, "head"),
        neck = place(parts, angles, "scarf");
      assert(Math.hypot(head[0] - neck[0], head[2] - neck[2]) < 0.04);
      assert(head[1] > neck[1] + 0.1);
    }
  }
});
test("bodies have the parts their genes ask for and stand on the ground", () => {
  for (let id = 1; id <= 90; id++) {
    const g = genes.create(
        player(id, { created: 1300000000000 + id * 86399000 }),
        {},
        polyglot,
      ),
      stage = id % 5,
      parts = creature.build(stage, g, genes.elements.slice(id % 6));
    const count = (name) =>
      parts.filter((p) => new RegExp("^" + name + "\\d*$").test(p.name)).length;
    assert.equal(count("leg[LR]"), g.legs);
    assert.equal(count("shin[LR]"), g.legs);
    assert.equal(count("arm[LR]"), g.arms);
    assert.equal(count("tail"), g.tails);
    assert.equal(count("wing[LR]"), g.wings === "none" ? 0 : 2);
    // Seahorses have their own fins, and fish have arms instead.
    const swims = ["fish", "shark", "whale", "seahorse"].includes(g.form);
    const soft = ["squid", "octopus", "jellyfish"].includes(g.form);
    const own = swims || soft;
    assert.equal(
      count("flip[LR]"),
      g.form === "seahorse" || (!own && /side|full/.test(g.fins)) ? 2 : 0,
    );
    assert.equal(count("sail"), !own && /sail|full/.test(g.fins) ? 6 : 0);
    assert.equal(count("scarf"), stage ? 1 : 0);
    assert.equal(count("orbit"), stage > 1 ? 1 : 0);
    assert.equal(new Set(parts.map((p) => p.name)).size, parts.length);
    for (const { solid, flat } of parts)
      for (const data of [solid, flat]) {
        assert.equal(data.length % 27, 0);
        assert(data.every(Number.isFinite));
      }
    const note = `${id}: ${JSON.stringify(g)}`;
    // Swimmers float just over the ground, and everyone else stands on it.
    const low = lowest(parts, {});
    assert(swims ? low > -0.03 && low < 0.3 : Math.abs(low) < 0.03, low + note);
    for (const time of [90, 260, 430, 700])
      assert(
        lowest(parts, creature.pose(g, time, true, false)) > -0.09,
        `${time} ${lowest(parts, creature.pose(g, time, true, false))} ${note}`,
      );
    assert(
      same(creature.pose(g, 90, true, true), creature.pose(g, 900, true, true)),
    );
  }
});
