// Goals in the games that give armor pieces. Everyone sees them, and none can
// be missed for good. Saved ids and pieces, so never rename or remove one.
const pingitGoals = (() => {
  const steps = ["head", "forearms", "legs", "left", "right", "chest", "back"];
  const both = (place, kinds) => kinds.map((kind) => place + "-" + kind);
  const climbs = [50, 100, 200, 300, 450, 650, 900];
  const days = [1, 3, 6, 10, 15, 21, 28];
  // The stops of the Language atlas, in the order of its regions.
  const stops = [
    ["functional", "Functional", "head-functional"],
    ["systems", "Systems", "forearms-functional"],
    ["concurrent", "Concurrent", "legs-functional"],
    ["object-oriented", "Object-oriented", "head-data"],
    ["historical", "Historical", "forearms-data"],
    ["all-languages", "All languages", "legs-data"],
  ];
  const postcards = [
    ["first-route", "Three skies", "left"],
    ["iron-peaks", "Iron peaks", "right"],
    ["message-isles", "Message isles", "chest"],
    ["lambda-heights", "Lambda heights", "back"],
  ];
  const list = [
    ...climbs.map((need, i) => ({
      ...{ id: "climb-" + need, kind: "climb", need },
      text: `Climb ${need} m in Skyrunner`,
      pieces: both(steps[i], ["web", "systems"]),
    })),
    ...days.map((need, i) => ({
      ...{ id: "care-" + need, kind: "care", need },
      text: `Care for pinmon on ${need} day${need === 1 ? "" : "s"}, with every need at 50% or more`,
      pieces: both(steps[i], ["scripting", "apps"]),
    })),
    ...stops.map(([id, name, piece]) => ({
      ...{ id: "trip-" + id, kind: "trip-" + id, need: 1 },
      text: `Follow Maxi to ${name} in the Language atlas`,
      pieces: [piece],
    })),
    ...postcards.map(([id, name, place]) => ({
      ...{ id: "postcard-" + id, kind: "postcard-" + id, need: 1 },
      text: `Collect the ${name} postcard in Skyrunner`,
      pieces: both(place, ["data", "functional"]),
    })),
  ];
  // Counts has a number for each kind.
  const done = ({ kind, need }, counts) => (counts[kind] ?? 0) >= need;
  // Unlike postcards, which the server checks, a browser reports these.
  const reported = new Set(
    list
      .map(({ kind }) => kind)
      .filter((kind) => !kind.startsWith("postcard-")),
  );
  const goalOf = (piece) => list.find(({ pieces }) => pieces.includes(piece));
  // What one day of good care means: something done, and no need below this.
  const wellness = 50;
  return { list, stops, done, reported, goalOf, wellness };
})();
if (typeof module !== "undefined") module.exports = pingitGoals;
