// The skill tree that all games share, with classes and roles. Levels and one
// big goal in each game give points, and every skill can be put back for free.
// The server checks the choices of signed-in players. Nicknames follow the same
// rules in their browser.
const pingitSkills = (() => {
  const every = 5, // Levels for one point.
    last = 350, // No points after Master.
    classLevel = 55; // Silver.
  // Every id below is saved, so never rename one.
  // In the order that Tamagotchi numbers them. They always work there.
  const care = [
    ["picnic", "Picnic", "+10 fullness from each snack or Spark.", 1],
    ["slow-burn", "Slow burn", "pinmon gets hungry half as fast.", 2],
    ["zoomies", "Zoomies", "+10 joy from each game.", 1],
    ["catnap", "Catnap", "Energy comes back twice as fast.", 2],
  ];
  // One for each element that pinmon has learned.
  const elements = {
    earth: ["rock-wall", "Rock wall", "Raise a wall that blocks the way.", 5],
    fire: ["fire-burst", "Fire burst", "Push away everyone near you.", 5],
    water: ["puddle", "Puddle", "Leave a slippery puddle behind.", 5],
    wind: ["air-jump", "Air jump", "Jump a second time in the air.", 5],
    spirit: ["phase", "Phase", "Let one attack pass through you.", 5],
  };
  // Name, the habit that offers it and two skills.
  const classes = {
    barbarian: [
      "Barbarian",
      "You code in big bursts",
      ["rage", "Rage", "Push harder when you are near the edge.", 8],
      ["leap-slam", "Leap slam", "Jump far and shake where you land.", 12],
    ],
    bard: [
      "Bard",
      "You present your work with pages and a README",
      ["battle-song", "Battle song", "Allies near you move faster.", 8],
      ["off-note", "Off note", "Slow a rival for a moment.", 12],
    ],
    cleric: [
      "Cleric",
      "You give each project a lot of care",
      ["heal", "Heal", "Give balance back to you or an ally.", 8],
      ["revive", "Revive", "Bring back an ally who just fell.", 12],
    ],
    druid: [
      "Druid",
      "You mix many languages in balance",
      ["beast-form", "Beast form", "Become heavy and hard to push.", 8],
      ["vines", "Vines", "Hold a rival in place.", 12],
    ],
    fighter: [
      "Fighter",
      "You code year after year",
      ["shield-bash", "Shield bash", "Block, then push back.", 8],
      ["second-wind", "Second wind", "Recover your balance once.", 12],
    ],
    monk: [
      "Monk",
      "You focus on one language",
      ["quick-strikes", "Quick strikes", "Three fast pushes in a row.", 8],
      ["wall-jump", "Wall jump", "Jump off the side of an island.", 12],
    ],
    paladin: [
      "Paladin",
      "You have been on GitHub for a long time",
      ["aura", "Aura", "Allies near you are harder to push.", 8],
      [
        "holy-charge",
        "Holy charge",
        "Run forward and push all in the way.",
        12,
      ],
    ],
    ranger: [
      "Ranger",
      "You explore many projects",
      ["long-arrow", "Long arrow", "Hit a rival from far away.", 8],
      ["trap", "Trap", "Hide a trap that catches a rival.", 12],
    ],
    rogue: [
      "Rogue",
      "You like quick scripting languages",
      ["vanish", "Vanish", "Nobody sees you for a moment.", 8],
      ["backstab", "Backstab", "Push much harder from behind.", 12],
    ],
    sorcerer: [
      "Sorcerer",
      "You like functional languages",
      ["wild-burst", "Wild burst", "A burst of a random element.", 8],
      ["quick-cast", "Quick cast", "Your next skill is ready sooner.", 12],
    ],
    warlock: [
      "Warlock",
      "You work close to the machine",
      ["curse", "Curse", "Make a rival easier to push.", 8],
      ["dark-pact", "Dark pact", "More power, but less balance.", 12],
    ],
    wizard: [
      "Wizard",
      "You know many languages",
      ["teleport", "Teleport", "Move a short way in an instant.", 8],
      ["magic-missile", "Magic missile", "A bolt that finds its target.", 12],
    ],
  };
  // Always on, without points.
  const roles = {
    top: ["Top", "Harder to push when you are alone."],
    jungle: ["Jungle", "Items work for longer."],
    mid: ["Mid", "Skills come back faster."],
    carry: ["ADC/APC", "Attacks reach farther."],
    support: ["Support", "Your skills also help the closest ally."],
  };
  const goals = [
    { id: "postcards", text: "Collect 4 Skyrunner postcards", need: 4 },
    { id: "keeper", text: "Feed 50 Sparks in Tamagotchi", need: 50 },
  ].map((goal) => ({ ...goal, points: 2 }));
  // Where a robot carries the skills of a match, in the order they are saved.
  const places = [
    ["head", "Head"],
    ["right", "Right arm"],
    ["left", "Left arm"],
    ["legs", "Legs"],
  ];
  const slots = places.length;
  const has = Object.hasOwn;
  const levelPoints = (level) => Math.floor(Math.min(level, last) / every);
  const classSkills = (name) =>
    has(classes, name ?? "") ? classes[name].slice(2) : [];
  // What this pinmon can learn. Match skills are the ones it takes to a game.
  const matchSkills = (known, name) => [
    ...known.filter((e) => has(elements, e)).map((e) => elements[e]),
    ...classSkills(name),
  ];
  const cost = (learned, open) =>
    learned.reduce((n, id) => n + open.find((skill) => skill[0] === id)[3], 0);
  const distinct = (list) =>
    Array.isArray(list) && new Set(list).size === list.length;
  const empty = { learned: [], equipped: [], class: null, role: null };
  // Whether a player with these points and elements may have this build.
  function allowed(build, { points, level, elements: known }) {
    const { learned, equipped, class: name, role } = build;
    if (name !== null && (!has(classes, name) || level < classLevel))
      return false;
    if (role !== null && !has(roles, role)) return false;
    const match = matchSkills(known, name).map(([id]) => id);
    const open = [...care, ...matchSkills(known, name)];
    return (
      distinct(learned) &&
      learned.every((id) => open.some((skill) => skill[0] === id)) &&
      cost(learned, open) <= points &&
      Array.isArray(equipped) &&
      equipped.length <= slots &&
      distinct(equipped.filter((id) => id !== "")) &&
      equipped.every(
        (id) => id === "" || (learned.includes(id) && match.includes(id)),
      )
    );
  }
  // Puts a skill in the first free place, or takes some out of theirs. An empty
  // name is a free place, so the others stay where they are.
  function take(equipped, id) {
    const next = places.map((_, i) => equipped[i] ?? "");
    const free = next.indexOf("");
    if (free >= 0) next[free] = id;
    return next;
  }
  const drop = (equipped, ids) =>
    equipped.map((id) => (ids.includes(id) ? "" : id));
  // Counts say how far each goal is.
  function view({ level, counts, elements: known }, saved) {
    const points = goals.reduce(
      (n, goal) => n + (counts[goal.id] >= goal.need ? goal.points : 0),
      levelPoints(level),
    );
    const limits = { points, level, elements: known };
    const build = allowed(saved, limits) ? saved : empty;
    return {
      ...build,
      points,
      left:
        points -
        cost(build.learned, [...care, ...matchSkills(known, build.class)]),
      goals: goals.map(({ id, need }) => ({
        id,
        have: Math.min(counts[id], need),
      })),
    };
  }
  return {
    ...{
      every,
      last,
      classLevel,
      slots,
      places,
      take,
      drop,
      care,
      elements,
      classes,
      roles,
    },
    ...{ goals, empty, levelPoints, classSkills, matchSkills, allowed, view },
  };
})();
if (typeof module !== "undefined") module.exports = pingitSkills;
