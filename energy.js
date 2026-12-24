// Shows Sparks and levels, and spends them for the games. The server counts for
// signed-in players. A nickname has free Sparks only, kept in this browser.
const localSparks = () => "pingit:sparks:" + account.saveKey;
const today = () => pingitSparks.day(Date.now());
function readLocalSparks() {
  try {
    const saved = JSON.parse(localStorage.getItem(localSparks()));
    const blank = pingitSparks.start();
    // Browser storage can be edited, and a broken save must not stop a game.
    const count = (value) =>
      Number.isSafeInteger(value) && value >= 0 && value <= 1e9 ? value : 0;
    return {
      ...blank,
      freeDay: count(saved?.freeDay),
      freeUsed: Math.min(count(saved?.freeUsed), pingitSparks.free),
      spent: count(saved?.spent),
    };
  } catch {
    return pingitSparks.start();
  }
}
// A nickname that loaded a Memory Card goes on from the level on the card.
function guestView(state) {
  const { look } = carriedLook();
  const spent = state.spent + pingitSparks.cost(look?.level ?? 1);
  return pingitSparks.view({ ...state, spent }, today());
}
// Null until the server has answered once.
const sparkView = () =>
  !account
    ? null
    : account.verified
      ? (snapshot?.sparks ?? null)
      : guestView(readLocalSparks());
const currentRank = () => sparkView()?.rank ?? 0;
const rankName = (rank = currentRank()) => pingitSparks.ranks[rank][0];
// Ranks share five bodies.
const rankBody = (rank = currentRank()) => pingitSparks.ranks[rank][2];
const nextRank = (level) => pingitSparks.ranks.find(([, from]) => from > level);
function levelSummary() {
  const view = sparkView();
  if (!view) return "Level unavailable";
  const rank = nextRank(view.level);
  const left = view.needed - view.progress;
  return (
    left +
    (left === 1 ? " Spark to Lv " : " Sparks to Lv ") +
    // The first Sparks give two levels each.
    pingitSparks.level(view.spent + left) +
    (rank ? " · " + rank[0] + " at Lv " + rank[1] : "")
  );
}
function sparkSummary() {
  const view = sparkView();
  if (!view) return "Sparks unavailable";
  return account.verified
    ? view.balance + " saved · " + view.free + " free today"
    : view.free + " free today";
}
function openSparks() {
  details(
    "Sparks",
    [
      sparkSummary() + "\n" + levelSummary(),
      "Feed them to pinmon in Tamagotchi, or light one for a Skyrunner climb. Each one brings the next level closer.",
      account.verified
        ? `Every new public commit gives one, up to ${pingitSparks.daily} a day, and unused ones add up.`
        : "Sign in with GitHub to earn more from your public commits. Levels of a nickname stay in this browser.",
      `Everyone also gets ${pingitSparks.free} free ones a day. They are used first and do not add up.`,
    ].join("\n\n"),
  );
}
function showSparks() {
  const view = sparkView();
  el("level").textContent = view ? "pinmon · Lv " + view.level : "pinmon";
  render();
  if (view)
    document.querySelector("iframe")?.contentWindow.setSparks?.(
      // The games show this sentence as it is.
      { ...view, next: levelSummary() + "." },
      () => useSpark(location.hash.slice(1)),
    );
}
// A receipt stays until the server answers. Trying again after a lost answer
// repeats it, so that Spark is not taken twice.
const receipts = {};
async function useSpark(game) {
  const owner = account,
    before = sparkView();
  let result;
  if (!owner.verified) {
    const state = readLocalSparks();
    const next = pingitSparks.spend(state, today());
    if (!next) {
      showSparks();
      return null;
    }
    localStorage.setItem(localSparks(), JSON.stringify(next));
    if (game === "tamagotchi")
      writeLocalSkills({ fed: readLocalSkills().fed + 1 });
    result = guestView(next);
    result.gained = result.level - guestView(state).level;
  } else {
    receipts[game] ??= crypto.randomUUID();
    const response = await fetch(
      "/api/sparks/spend?" +
        new URLSearchParams({ game, receipt: receipts[game] }),
      {
        method: "POST",
        headers: { "X-Pingit-Profile": owner.saveKey },
        signal: AbortSignal.timeout(12000),
      },
    );
    if ([401, 409].includes(response.status)) clearSession();
    if (response.status !== 402 && !response.ok) throw Error();
    result = response.ok ? await response.json() : null;
    delete receipts[game];
    if (owner !== account) return null;
    if (snapshot)
      snapshot.sparks = result ?? { ...snapshot.sparks, balance: 0, free: 0 };
  }
  showSparks();
  // Brings the new skill point. Every rank starts at a level with one, and a
  // new rank can change the body, its elements and the history.
  const { levelPoints } = pingitSkills;
  if (result && levelPoints(result.level) > levelPoints(before?.level ?? 0))
    loadSync();
  return result;
}
