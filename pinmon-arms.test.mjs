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
test("arms never cover each other", () => {
  for (const arms of [4, 6])
    for (const [i, orientation] of ["vertical", "horizontal"].entries())
      for (const height of [0, 9])
        for (const build of genes.limits.build) {
          const legs = i ? (height ? 4 : 0) : 2;
          const g = genes.create(player(1), {
            ...{ orientation, legs, arms, height, build },
          });
          const parts = creature.build(0, g);
          for (const [walking, calm] of [
            [false, true],
            [false, false],
            [true, false],
          ]) {
            const angles = creature.pose(g, 300, walking, calm);
            const placed = body.arrange(parts, identity, angles);
            const hands = parts.flatMap(({ name }, k) => {
              if (!/^fore/.test(name)) return [];
              // The palm, from the elbow.
              const m = placed[k],
                y = -0.09;
              return [[0, 1, 2].map((c) => m[4 + c] * y + m[12 + c])];
            });
            assert.equal(hands.length, arms);
            for (const a of hands)
              for (const b of hands)
                if (a !== b)
                  assert(
                    Math.hypot(...a.map((v, c) => v - b[c])) > 0.085,
                    JSON.stringify({ g, walking, calm }),
                  );
          }
        }
});
