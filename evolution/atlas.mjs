import { createLanguageResolver } from "./progression.mjs";

function describe(row) {
  const {
    name,
    url: source,
    createdYear = null,
    createdBy = [],
    designedBy = [],
    developedBy = [],
  } = row;
  const decade = Number.isInteger(createdYear)
    ? Math.floor(createdYear / 10) * 10
    : null;
  const extensions = [
    ...new Set(
      (row.fileExtensions ?? [])
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => (x.startsWith(".") ? x : "." + x)),
    ),
  ];
  return {
    name,
    source,
    createdYear,
    scenery: decade === null ? "timeless" : decade + "s",
    credits: { createdBy, designedBy, developedBy },
    challenge: extensions.length
      ? {
          kind: "extension",
          prompt: "Collect a file extension used by " + name + ".",
          answers: extensions,
        }
      : {
          kind: "name",
          prompt: "Collect the name on this island’s sign.",
          answers: [name],
        },
  };
}

// Skyrunner routes. An id is also the saved postcard, so never rename one.
export const routes = [
  ["first-route", "Three skies", ["Erlang", "Elixir", "Gleam"]],
  ["iron-peaks", "Iron peaks", ["C", "Go", "Zig"]],
  ["message-isles", "Message isles", ["Simula", "Smalltalk", "Ruby"]],
  ["lambda-heights", "Lambda heights", ["ML", "Haskell", "Elm"]],
];

const regionTags = [
  ["Functional", /\bfunctional\b/i],
  ["Systems", /\bsystems programming\b/i],
  ["Concurrent", /\bconcurrent\b/i],
  ["Object-oriented", /\bobject-oriented\b/i],
];
function classify(row) {
  const tags = [...(row.types ?? []), ...(row.paradigms ?? [])];
  const regions = regionTags
    .filter(([, pattern]) => tags.some((tag) => pattern.test(tag)))
    .map(([name]) => name);
  if (Number.isInteger(row.createdYear) && row.createdYear < 1980)
    regions.push("Historical");
  return { name: row.name, year: row.createdYear ?? null, regions };
}

export function createAtlas(catalog) {
  const resolve = createLanguageResolver(catalog);
  const nodes = new Map(
    catalog.languages.map((row) => [
      row,
      {
        entry: describe(row),
        incoming: new Map(),
        outgoing: new Map(),
      },
    ]),
  );
  // Both ends may attest the same directed link. Keep each source once.
  function link(from, to, source) {
    if (!from || !to || from === to) return;
    const outgoing = nodes.get(from).outgoing;
    if (!outgoing.has(to)) {
      const evidence = new Set();
      outgoing.set(to, evidence);
      nodes.get(to).incoming.set(from, evidence);
    }
    outgoing.get(to).add(source);
  }
  for (const row of catalog.languages) {
    for (const label of row.influenced ?? [])
      link(row, resolve(label), row.url);
    for (const label of row.influencedBy ?? [])
      link(resolve(label), row, row.url);
  }
  function links(edges) {
    return Array.from(edges, ([row, sources]) => ({
      name: row.name,
      source: row.url,
      evidence: [...sources],
    }));
  }
  function lookup(name) {
    const node = nodes.get(resolve(name));
    if (!node) return null;
    return {
      ...node.entry,
      influencedBy: links(node.incoming),
      influenced: links(node.outgoing),
    };
  }
  // Preserve cycles in the historical data, but never revisit a route stop.
  function route(names) {
    const visited = new Set(),
      stops = [];
    let previous;
    for (const name of names) {
      const row = resolve(name);
      if (!row || visited.has(row)) return null;
      const evidence = previous?.outgoing.get(row);
      if (previous && !evidence) return null;
      visited.add(row);
      previous = nodes.get(row);
      stops.push({ ...previous.entry, evidence: [...(evidence ?? [])] });
    }
    return stops.length ? stops : null;
  }
  const destinations = catalog.languages.map(classify);
  return { lookup, route, destinations };
}
