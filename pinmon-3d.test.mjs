import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const body = vm.runInNewContext(
  read("./planet.js") + read("./pinmon-3d.js") + "pinmonBody",
);
const base = {
  eyes: "tall",
  ears: "pointed",
  silhouette: "compact",
  markings: "diamonds",
  pattern: 9,
};
const accents = { movement: "#a797c4", markings: "#ff9762" };
const make = (stage, change = {}) =>
  body.build(stage, { base: { ...base, ...change }, accents });
const flatten = (parts) =>
  JSON.stringify(parts.map(({ pivot, solid, flat }) => [pivot, solid, flat]));
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// The highest and lowest points once every joint is in place.
function reach(parts, angles) {
  let low = Infinity,
    high = -Infinity;
  for (const [i, m] of body.arrange(parts, identity, angles).entries())
    for (const data of [parts[i].solid, parts[i].flat])
      for (let k = 0; k < data.length; k += 9) {
        const y =
          m[1] * data[k] + m[5] * data[k + 1] + m[9] * data[k + 2] + m[13];
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
  return { low, high };
}
test("every stage and gene makes a complete, valid body standing on the ground", () => {
  const variants = [
    ...["tall", "round", "square", "wide"].map((eyes) => ({ eyes })),
    ...["pointed", "folded", "rounded", "tufted"].map((ears) => ({ ears })),
    ...["compact", "pear", "broad", "tall"].map((silhouette) => ({
      silhouette,
    })),
    ...["diamonds", "chevrons", "bands", "freckles"].map((markings) => ({
      markings,
    })),
  ];
  for (let stage = 0; stage < 5; stage++)
    for (const variant of variants) {
      const parts = make(stage, variant);
      for (const { solid, flat } of parts)
        for (const data of [solid, flat]) {
          assert.equal(data.length % 27, 0);
          assert(data.every(Number.isFinite));
        }
      const { low, high } = reach(parts, {});
      assert(Math.abs(low) < 0.01, `feet at ${low}`);
      assert(high > 0.95 && high < 1.5, `top at ${high}`);
    }
});
test("each gene changes the body, and the same genes repeat it", () => {
  assert.equal(flatten(make(1)), flatten(make(1)));
  for (const change of [
    { eyes: "wide" },
    { ears: "folded" },
    { silhouette: "pear" },
    { markings: "bands" },
    { pattern: 4 },
  ])
    assert.notEqual(flatten(make(1, change)), flatten(make(1)));
  // Missing or unsafe genes fall back to a plain pinmon.
  assert(body.build(0, null).length > 0);
  assert(body.build(4, { accents: { movement: "url(x)" } }).length > 0);
});
test("stages add gear without losing anatomy", () => {
  const names = [0, 1, 2, 3, 4].map((s) => make(s).map(({ name }) => name));
  for (const list of names)
    for (const name of ["torso", "head", "eyes", "earL", "earR", "legL"])
      assert(list.includes(name));
  for (let s = 1; s < 5; s++)
    assert(names[s - 1].every((name) => names[s].includes(name)));
  for (const [stage, gear] of [
    [1, "scarf"],
    [2, "finL"],
    [3, "ribbonR"],
    [4, "halo"],
  ]) {
    assert(names[stage].includes(gear));
    assert(!names[stage - 1].includes(gear));
  }
});
test("limbs bend at joints that hang from the body", () => {
  const parts = make(1);
  const order = parts.map(({ name }) => name);
  for (const end of ["L", "R"])
    for (const [lower, upper] of [
      ["shin" + end, "leg" + end],
      ["fore" + end, "arm" + end],
    ]) {
      const part = parts.find(({ name }) => name === lower);
      assert.equal(part.parent, upper);
      assert(order.indexOf(upper) < order.indexOf(lower));
    }
  // Knees only fold backward and elbows only fold forward.
  for (let time = 0; time < 1200; time += 40) {
    const angles = body.pose(time, true, false);
    for (const end of ["L", "R"]) {
      assert(angles["shin" + end].turn[0] >= 0);
      assert(angles["fore" + end].turn[0] < 0);
    }
  }
});
test("the chest emblem stays in front of the belly on every body shape", () => {
  const front = (data) => {
    let z = -Infinity;
    for (let k = 0; k < data.length; k += 9) z = Math.max(z, data[k + 2]);
    return z;
  };
  for (const silhouette of ["compact", "pear", "broad", "tall"]) {
    const torso = make(3, { silhouette }).find(({ name }) => name === "torso");
    assert(front(torso.solid) > front(torso.flat) + 0.005, silhouette);
  }
});
test("walking moves the legs in turn, and reduced motion stays still", () => {
  const { legL, legR } = body.pose(140, true, false);
  assert.equal(legL.turn[0], -legR.turn[0]);
  assert.notEqual(legL.turn[0], 0);
  assert.deepEqual(Object.keys(body.pose(140, true, true)), []);
  const parts = make(4);
  for (let time = 0; time < 6000; time += 70)
    for (const walking of [true, false]) {
      const { low } = reach(parts, body.pose(time, walking, false));
      assert(low > -0.06, `foot sinks to ${low} at ${time}`);
    }
});
