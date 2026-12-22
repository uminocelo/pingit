// Pure preview for an already aggregated, public-only GitHub snapshot.
export const stages = [
  ["Intern", 0],
  ["Junior", 500],
  ["Mid-level", 2500],
  ["Senior", 12500],
  ["Specialist", 20000],
];

function count(n) {
  if (!Number.isSafeInteger(n) || n < 0)
    throw new TypeError("Expected a non-negative integer");
  return n;
}
const normalize = (label) => label.trim().normalize("NFC").toLowerCase();
const ordered = (a, b) =>
  b.bytes - a.bytes || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export function createLanguageResolver(catalog) {
  const names = new Map(),
    aliases = new Map();
  function add(map, label, row) {
    const key = normalize(label);
    if (key) map.set(key, map.has(key) && map.get(key) !== row ? null : row);
  }
  for (const row of catalog.languages) {
    add(names, row.name, row);
    for (const alias of row.aliases ?? []) add(aliases, alias, row);
  }
  return (label) => {
    const key = normalize(label);
    return names.has(key) ? names.get(key) : aliases.get(key);
  };
}

export function createLanguageRanker(catalog) {
  const resolve = createLanguageResolver(catalog);
  return function rankLanguages(languageBytes) {
    const usage = new Map();
    for (const [label, bytes] of Object.entries(languageBytes)) {
      const key = normalize(label);
      if (!count(bytes) || !key) continue;
      const row = resolve(label);
      const identity = row?.url ?? key;
      const entry = usage.get(identity) ?? {
        name: row?.name ?? key,
        source: row?.url ?? null,
        bytes: 0,
        paradigms: row?.paradigms ?? [],
        types: row?.types ?? [],
      };
      entry.bytes += bytes;
      usage.set(identity, entry);
    }
    const languages = [...usage.values()].sort(ordered);
    const totalBytes = languages.reduce((n, l) => n + l.bytes, 0);
    for (const l of languages) l.share = l.bytes / totalBytes;
    return languages;
  };
}

export function createEvaluator(
  catalog,
  rankLanguages = createLanguageRanker(catalog),
) {
  return function evaluate({
    repositories,
    stars,
    publicCommits,
    hasPages = false,
    hasProfile = false,
    languageBytes,
  }) {
    const languages = rankLanguages(languageBytes);
    const xp = {
      repositories: 5 * count(repositories),
      stars: 15 * count(stars),
      commits: count(publicCommits) / 2,
      languages: 2 * languages.length,
      pages: hasPages ? 50 : 0,
      profile: hasProfile ? 50 : 0,
    };
    const total = Object.values(xp).reduce((a, b) => a + b, 0);
    const index = stages.findLastIndex(([, minimum]) => total >= minimum);
    const next = stages[index + 1];
    return {
      xp,
      total,
      stage: stages[index][0],
      remaining: next ? next[1] - total : 0,
      traits: languageTraits(languages),
      languages,
    };
  };
}

export function languageTraits(languages) {
  const ranked = [...languages].sort(ordered);
  return {
    paradigms: blend(ranked, "paradigms"),
    types: blend(ranked, "types"),
  };
}

function blend(languages, field) {
  const weights = new Map();
  if (!languages.length) weights.set("neutral", 1);
  for (const language of languages) {
    const tags = new Set(
      (language[field] ?? []).map(normalize).filter(Boolean).sort(),
    );
    if (!tags.size) tags.add("neutral");
    for (const tag of tags)
      weights.set(tag, (weights.get(tag) || 0) + language.share / tags.size);
  }
  return Object.fromEntries(weights);
}
