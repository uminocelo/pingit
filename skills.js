// The skill tree that all games share. Levels and one big goal in each game
// give points, and every skill can be put back for free. The server checks the
// choices of signed-in players. Nicknames follow the same rules in their browser.
const pingitSkills = (() => {
  const every = 5, // Levels for one point.
    last = 350; // No points after Master.
  // An id is saved, so never rename one.
  const tree = [
    {
      branch: "Care",
      // In the order that Tamagotchi numbers them.
      skills: [
        ["picnic", "Picnic", "+10 fullness from each snack or Spark.", 1],
        ["slow-burn", "Slow burn", "pinmon gets hungry half as fast.", 2],
        ["zoomies", "Zoomies", "+10 joy from each game.", 1],
        ["catnap", "Catnap", "Energy comes back twice as fast.", 2],
      ],
    },
  ];
  const goals = [
    { id: "postcards", text: "Collect 4 Skyrunner postcards", need: 4 },
    { id: "keeper", text: "Feed 50 Sparks in Tamagotchi", need: 50 },
  ].map((goal) => ({ ...goal, points: 2 }));
  const costs = new Map(
    tree.flatMap(({ skills }) => skills.map(([id, , , cost]) => [id, cost])),
  );
  const cost = (learned) => learned.reduce((n, id) => n + costs.get(id), 0);
  const levelPoints = (level) => Math.floor(Math.min(level, last) / every);
  const allowed = (learned, points) =>
    Array.isArray(learned) &&
    new Set(learned).size === learned.length &&
    learned.every((id) => costs.has(id)) &&
    cost(learned) <= points;
  // Counts say how far each goal is.
  function view(level, counts, learned) {
    const points = goals.reduce(
      (n, goal) => n + (counts[goal.id] >= goal.need ? goal.points : 0),
      levelPoints(level),
    );
    const kept = allowed(learned, points) ? learned : [];
    return {
      points,
      left: points - cost(kept),
      learned: kept,
      goals: goals.map(({ id, need }) => ({
        id,
        have: Math.min(counts[id], need),
      })),
    };
  }
  return { every, last, tree, goals, levelPoints, allowed, view };
})();
if (typeof module !== "undefined") module.exports = pingitSkills;
