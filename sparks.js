// Sparks and levels. GitHub activity earns Sparks, games spend them, and only
// spent Sparks raise a pinmon's level. The server keeps the numbers of signed-in
// players. Nicknames follow the same rules in their browser, with free Sparks.
// Days are UTC, counted from 1970.
const pingitSparks = (() => {
  const daily = 10, // Most Sparks from GitHub in one day.
    free = 3, // Given each day, and gone the next.
    away = 30; // Most days one sync can pay for.
  const day = (time) => Math.floor(time / 86400000);
  // Sparks spent in total to reach a level: about level squared / 13. There is
  // no last level.
  const cost = (level) => Math.ceil((level * level - 1) / 13);
  const level = (spent) => Math.floor(Math.sqrt(1 + 13 * spent));
  // Each rank, the level it starts at and which of the five bodies it wears.
  // Levels never go down, so a rank is never lost.
  const ranks = [
    ["Unranked", 1, 0],
    ["Iron", 30, 0],
    ["Silver", 55, 1],
    ["Gold", 70, 1],
    ["Platinum", 110, 2],
    ["Diamond", 200, 3],
    ["Master", 350, 4],
  ];
  const rankAt = (level) => ranks.findLastIndex(([, from]) => level >= from);
  const start = () => ({
    commits: null, // Most public commits seen so far. Null before a sync.
    day: 0, // Last day that a sync paid for, and how much of it is used.
    used: 0,
    balance: 0,
    freeDay: 0,
    freeUsed: 0,
    spent: 0,
  });
  // One Spark for each new public commit. What is over the limit is lost, so
  // a flood of tiny commits gains nothing. GitHub may lower its count, and
  // the same commits never pay twice.
  function earn(state, commits, today) {
    if (!Number.isSafeInteger(commits) || commits < 0)
      throw Error("Invalid commit count");
    // Commits from before Pingit do not count. A full day welcomes the player.
    if (state.commits === null)
      return {
        ...state,
        commits,
        day: today,
        used: daily,
        balance: state.balance + daily,
      };
    const days = Math.max(0, today - state.day);
    // Room left from the days before today. They fill up first.
    const before = days
      ? Math.min(daily - state.used + daily * (days - 1), daily * (away - 1))
      : 0;
    const room = before + (days ? daily : daily - state.used);
    const gained = Math.min(Math.max(0, commits - state.commits), room);
    return {
      ...state,
      commits: Math.max(commits, state.commits),
      day: state.day + days,
      used: days ? Math.max(0, gained - before) : state.used + gained,
      balance: state.balance + gained,
    };
  }
  // A clock that moves back must not open a new free day.
  const freeLeft = (state, today) =>
    today > state.freeDay ? free : free - state.freeUsed;
  // Free Sparks go first, because they do not last. Null without any Spark.
  function spend(state, today) {
    const left = freeLeft(state, today);
    if (!left && !state.balance) return null;
    return {
      ...state,
      spent: state.spent + 1,
      ...(left
        ? {
            freeDay: Math.max(today, state.freeDay),
            freeUsed: free - left + 1,
          }
        : { balance: state.balance - 1 }),
    };
  }
  function view(state, today) {
    const now = level(state.spent);
    return {
      balance: state.balance,
      free: freeLeft(state, today),
      spent: state.spent,
      level: now,
      rank: rankAt(now),
      // Sparks already in this level, and how many the level takes.
      progress: state.spent - cost(now),
      needed: cost(now + 1) - cost(now),
    };
  }
  return {
    daily,
    free,
    away,
    ranks,
    rankAt,
    day,
    cost,
    level,
    start,
    earn,
    spend,
    view,
  };
})();
if (typeof module !== "undefined") module.exports = pingitSparks;
