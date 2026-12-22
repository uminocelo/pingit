const { test } = require("node:test");
const assert = require("node:assert/strict");
const { draw, svg } = require("./sprite.js");
const poses = ["idle", "jump", "fall", "land", "breathe", "blink"];
const traits = {
  paradigms: { "functional programming": 0.5, "concurrent computing": 0.5 },
};
const base = {
  eyes: "square",
  ears: "folded",
  silhouette: "pear",
  markings: "diamonds",
  pattern: 46949,
};
const accents = { movement: "#a797c4", markings: "#a9ada7" };
test("all stages and genetic combinations keep a transparent border and fixed feet", () => {
  for (const eyes of ["square", "round", "wide", "tall"])
    for (const ears of ["pointed", "folded", "rounded", "tufted"])
      for (const silhouette of ["compact", "pear", "broad", "tall"])
        for (const markings of ["bands", "freckles", "diamonds", "chevrons"])
          for (let stage = 0; stage < 5; stage++)
            for (const pose of poses) {
              const grid = draw(
                stage,
                {
                  base: { ...base, eyes, ears, silhouette, markings },
                  accents,
                },
                traits,
                pose,
              );
              assert.equal(grid.length, 48);
              for (const row of grid) {
                assert.equal(row.length, 48);
                assert(!row[0] && !row[47]);
              }
              assert(!grid[0].some(Boolean) && !grid.at(-1).some(Boolean));
              if (!["jump", "fall"].includes(pose)) assert(grid[40][16]);
            }
});
test("genetic features, motion accents and stages have visible effects", () => {
  const frame = (variant, pose = "idle", stage = 1) =>
    svg(stage, { base: { ...base, ...variant }, accents }, traits, pose);
  for (const variant of [
    { eyes: "wide" },
    { ears: "rounded" },
    { silhouette: "broad" },
    { markings: "freckles" },
    { pattern: 2 },
  ])
    assert.notEqual(frame(variant), frame({}));
  assert.equal(new Set(poses.map((p) => frame({}, p))).size, 6);
  assert.equal(
    new Set([0, 1, 2, 3, 4].map((i) => frame({}, "idle", i))).size,
    5,
  );
  assert(frame({}).includes(accents.markings));
  assert(frame({}, "jump").includes(accents.movement));
  assert(svg(0, null, null).includes("<svg"));
});
