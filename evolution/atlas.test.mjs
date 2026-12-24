import test from "node:test";
import assert from "node:assert/strict";
import catalog from "./languages.json" with { type: "json" };
import { createAtlas, routes } from "./atlas.mjs";

const atlas = createAtlas(catalog);
test("the standard route follows both documented steps even with a shortcut", () => {
  const stops = atlas.route(["Erlang", "Elixir", "GleamLang"]);
  assert.deepEqual(
    stops.map((s) => s.name),
    ["Erlang", "Elixir", "Gleam"],
  );
  assert.deepEqual(
    stops.map((s) => s.scenery),
    ["1980s", "2010s", "2010s"],
  );
  assert.deepEqual(
    stops.map((s) => s.challenge.answers),
    [[".erl"], [".ex", ".exs"], [".gleam"]],
  );
  assert.deepEqual(stops[0].credits.designedBy, ["Robert Virding"]);
  assert.deepEqual(stops[0].credits.createdBy, []);
  assert.ok(stops[0].credits.developedBy.includes("Ericsson"));
  for (const i of [1, 2])
    assert.deepEqual(
      new Set(stops[i].evidence),
      new Set([stops[i - 1].source, stops[i].source]),
    );
  assert.equal(atlas.route(["Gleam", "Elixir"]), null);
});
test("each catalog edge retains its direction, source and corresponding incoming link", () => {
  for (const row of catalog.languages) {
    const entry = atlas.lookup(row.name);
    assert.equal(entry.source, row.url);
    assert.ok(entry.challenge.answers.length);
    assert.equal(
      new Set(entry.influenced.map((x) => x.source)).size,
      entry.influenced.length,
    );
    for (const edge of entry.influenced) {
      assert.notEqual(edge.source, row.url);
      assert.ok(edge.evidence.length);
      const reverse = atlas
        .lookup(edge.name)
        .influencedBy.find((e) => e.source === row.url);
      assert.deepEqual(reverse.evidence, edge.evidence);
    }
  }
});
test("ambiguous names, shared credits, repeated evidence and cycles", () => {
  const graph = createAtlas({
    languages: [
      {
        name: "A",
        url: "a",
        createdBy: ["Pat"],
        influenced: ["A", "b", "B", "shared", "Twin", "unknown"],
      },
      {
        name: "B",
        url: "b",
        aliases: ["shared"],
        influencedBy: ["A"],
        influenced: ["A"],
      },
      {
        name: "C",
        url: "c",
        createdBy: ["Pat"],
        aliases: ["shared"],
        influencedBy: ["B"],
      },
      { name: "Twin", url: "d" },
      { name: "twin", url: "e" },
    ],
  });
  assert.equal(graph.lookup("shared"), null);
  assert.equal(graph.lookup("Twin"), null);
  assert.deepEqual(graph.lookup("A").influenced, [
    { name: "B", source: "b", evidence: ["a", "b"] },
  ]);
  assert.equal(graph.route(["A", "B", "A"]), null);
  assert.equal(graph.route(["A", "C"]), null);
  assert.equal(graph.route(["B", "A"]).length, 2);
  assert.deepEqual(graph.route(["A", "B", "C"])[2].evidence, ["c"]);
  const stop = graph.lookup("C");
  assert.equal(stop.scenery, "timeless");
  assert.equal(stop.challenge.kind, "name");
  assert.deepEqual(stop.challenge.answers, ["C"]);
});

test("regions overlap and the full directory reaches even unclassified entries", () => {
  const rows = atlas.destinations;
  assert.equal(rows.length, catalog.languages.length);
  for (const row of rows) assert.equal(atlas.lookup(row.name).name, row.name);
  const regions = (name) => rows.find((d) => d.name === name).regions;
  assert.deepEqual(regions("Elixir"), ["Functional", "Concurrent"]);
  assert.ok(regions("Rust").includes("Systems"));
  assert.deepEqual(regions("Smalltalk"), ["Object-oriented", "Historical"]);
  assert.ok(rows.some((d) => !d.year && !d.regions.length));
  assert.ok(
    rows.every(
      (d) =>
        d.regions.includes("Historical") ===
        (Number.isInteger(d.year) && d.year < 1980),
    ),
  );
});

test("every Skyrunner route is documented and has one right answer per stop", () => {
  assert.equal(new Set(routes.map(([id]) => id)).size, routes.length);
  for (const [id, , languages] of routes) {
    const stops = atlas.route(languages);
    assert.equal(stops?.length, 3, id);
    assert.ok(
      stops.slice(1).every((stop) => stop.evidence.length > 0),
      id,
    );
    // The game offers each stop's first answer as the choices.
    const choices = stops.map((stop) => stop.challenge.answers[0]);
    for (const [i, stop] of stops.entries())
      assert.deepEqual(
        choices.filter((value) => stop.challenge.answers.includes(value)),
        [choices[i]],
        id,
      );
  }
});
