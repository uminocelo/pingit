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
test("the ID, first login and seed each change the pinmon, and repeat it", () => {
  const one = genes.create(player(583231));
  assert(same(one, genes.create(player(583231))));
  for (const change of [
    { id: 583232 },
    { firstLogin: 1767225600001 },
    { seed: "abd" },
  ])
    assert(!same(one, genes.create({ ...player(583231), ...change })));
  // A changed recipe would silently redraw every pinmon.
  assert.deepEqual({ ...one }, JSON.parse(read("./pinmon-genes.sample.json")));
});
test("bodies follow the rules and every option appears", () => {
  const seen = {};
  for (let id = 1; id <= 4000; id++) {
    const g = genes.create(player(id));
    assert([0, 2, 4, 6, 8].includes(g.legs));
    if (g.orientation === "vertical") assert([2, 4].includes(g.legs));
    assert([0, 2, 4, 6].includes(g.arms));
    assert(Number.isInteger(g.height) && g.height >= 0 && g.height <= 9);
    assert(Number.isInteger(g.tails) && g.tails >= 0 && g.tails <= 9);
    assert(!(g.wings !== "none" && g.back === "shell"));
    for (const color of [g.coat, g.second, g.accent])
      assert.match(color, /^#[0-9a-f]{6}$/);
    for (const gene in genes.limits) (seen[gene] ??= new Set()).add(g[gene]);
  }
  assert.equal(seen.legs.size, 5);
  for (const gene of ["height", "tails"]) assert.equal(seen[gene].size, 10);
  for (const [gene, list] of Object.entries(genes.limits))
    if (Array.isArray(list)) assert.equal(seen[gene].size, list.length, gene);
});
test("fixed genes are kept only when the body allows them", () => {
  const spider = { orientation: "horizontal", legs: 8, tails: 9 };
  const kept = genes.create(player(1), spider);
  assert.equal(kept.legs, 8);
  assert.equal(kept.tails, 9);
  for (const legs of [1, 3, 9, -2, "8", null]) {
    const g = genes.create(player(1), { orientation: "horizontal", legs });
    assert([0, 2, 4, 6, 8].includes(g.legs));
  }
  assert.match(genes.create(player(1), { coat: "url(x)" }).coat, /^#/);
});
test("bodies have the parts their genes ask for and stand on the ground", () => {
  for (let id = 1; id <= 60; id++) {
    const g = genes.create(player(id)),
      stage = id % 5,
      parts = creature.build(stage, g);
    const count = (name) =>
      parts.filter((p) => new RegExp("^" + name + "\\d*$").test(p.name)).length;
    assert.equal(count("leg[LR]"), g.legs);
    assert.equal(count("shin[LR]"), g.legs);
    assert.equal(count("arm[LR]"), g.arms);
    assert.equal(count("tail"), g.tails);
    assert.equal(count("wing[LR]"), g.wings === "none" ? 0 : 2);
    assert.equal(count("scarf"), stage ? 1 : 0);
    assert.equal(new Set(parts.map((p) => p.name)).size, parts.length);
    for (const { solid, flat } of parts)
      for (const data of [solid, flat]) {
        assert.equal(data.length % 27, 0);
        assert(data.every(Number.isFinite));
      }
    const note = `${id}: ${JSON.stringify(g)}`;
    assert(Math.abs(lowest(parts, {})) < 0.03, `${lowest(parts, {})} ${note}`);
    for (const time of [90, 260, 430, 700])
      assert(
        lowest(parts, creature.pose(g, time, true, false)) > -0.09,
        `${time} ${lowest(parts, creature.pose(g, time, true, false))} ${note}`,
      );
    assert.deepEqual(Object.keys(creature.pose(g, 90, true, true)), []);
  }
});
