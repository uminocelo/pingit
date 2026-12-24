// Which three classes a player's public GitHub activity offers. Each habit is
// measured against a typical amount, so no class needs more XP than another.
const scripting = [
  "JavaScript",
  "Python",
  "Ruby",
  "PHP",
  "Lua",
  "Perl",
  "Shell",
  "PowerShell",
  "R",
];
const functional = [
  "Haskell",
  "Elixir",
  "Erlang",
  "Clojure",
  "Scala",
  "F#",
  "OCaml",
  "Elm",
  "Gleam",
  "Lisp",
  "Common Lisp",
  "Scheme",
  "Racket",
  "PureScript",
  "Nix",
];
const systems = [
  "C",
  "C++",
  "Rust",
  "Go",
  "Zig",
  "Assembly",
  "D",
  "Nim",
  "Ada",
  "Fortran",
];
const busyYear = 20; // Commits for a year to count as active.

export function habits(data) {
  const { repositories = 0, publicCommits = 0, languages = [] } = data;
  const years = (data.years ?? []).map((year) => year.commits);
  const share = (names) =>
    languages.reduce(
      (n, { name, share }) => n + (names.includes(name) ? share : 0),
      0,
    );
  const top = Math.max(0, ...languages.map((language) => language.share));
  const age =
    data.created && data.asOf
      ? (Date.parse(data.asOf) - data.created) / (365.25 * 86400000)
      : 0;
  // One year alone says nothing about bursts.
  const burst =
    years.length > 1 && publicCommits >= 50
      ? Math.max(...years) / publicCommits - 1 / years.length
      : 0;
  return {
    barbarian: burst / 0.42,
    bard:
      (Number(data.hasPages === true) + Number(data.hasReadme === true)) / 1.1,
    cleric: repositories ? publicCommits / repositories / 100 : 0,
    druid: languages.length > 2 ? (1 - top) / 0.45 : 0,
    fighter: years.filter((commits) => commits >= busyYear).length / 5,
    monk: Math.max(0, top - 0.5) / 0.4,
    paladin: age / 9,
    ranger: repositories / 40,
    rogue: share(scripting) / 0.6,
    sorcerer: share(functional) / 0.2,
    warlock: share(systems) / 0.4,
    wizard: languages.length / 7,
  };
}
// The three strongest habits. Beyond twice the typical amount all count the
// same, and the GitHub ID settles ties, so big accounts do not all get the same.
export function offerClasses(data, id = 0) {
  const scores = Object.entries(habits(data));
  return scores
    .map(([name, score], i) => ({
      name,
      score: Math.min(2, score),
      turn: (i + id) % scores.length,
    }))
    .sort((a, b) => b.score - a.score || a.turn - b.turn)
    .slice(0, 3)
    .map(({ name }) => name);
}
