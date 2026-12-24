import test from "node:test";
import assert from "node:assert/strict";
import goals from "./goals.js";
import { pinmonPieces } from "./pinmon-core/index.mjs";
import { routes } from "./evolution/atlas.mjs";

test("every goal gives real pieces, and every language piece has one goal", () => {
  const given = goals.list.flatMap(({ pieces }) => pieces);
  assert.equal(new Set(given).size, given.length);
  assert.deepEqual(
    given.sort(),
    pinmonPieces.list
      .filter(({ place }) => place !== "shoulders")
      .map(({ id }) => id)
      .sort(),
  );
  for (const key of ["id", "text"])
    assert.equal(
      new Set(goals.list.map((goal) => goal[key])).size,
      goals.list.length,
    );
});

test("goals follow the routes, and browsers cannot report a postcard", () => {
  assert.deepEqual(
    goals.list
      .filter(({ kind }) => kind.startsWith("postcard-"))
      .map(({ kind }) => kind.slice(9)),
    routes.map(([id]) => id),
  );
  assert(!goals.reported.has("postcard-first-route"));
  assert(goals.reported.has("climb") && goals.reported.has("trip-systems"));
});
