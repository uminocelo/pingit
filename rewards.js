// Goals in the games give armor pieces. Pingit looks at what changed when the
// player comes home, so the games know nothing about goals.
const prize = q("#prize");
const counts = () => snapshot?.counts ?? {};
// The best climb and the care XP already reported from this browser.
const playedKey = (key = account.saveKey) => "pingit:played:" + key;
const bestClimb = () =>
  Math.floor(Number(localStorage.getItem(bestKey())) || 0);
function readPlayed() {
  try {
    return JSON.parse(localStorage.getItem(playedKey())) ?? {};
  } catch {
    return {};
  }
}
const writePlayed = (played) =>
  localStorage.setItem(playedKey(), JSON.stringify(played));
// A save that arrives from a card or from another browser is not play. Its score
// and care start as known.
function skipPlay(best, xp) {
  if (account.verified) writePlayed({ best, xp });
}
async function reportFeat(kind, n = 1) {
  const response = await fetch(
    "/api/pinmon/feat?" + new URLSearchParams({ kind, n }),
    { method: "POST", headers: { "X-Pingit-Profile": account.saveKey } },
  );
  if (!response.ok) throw Error();
}
let reporting = false;
async function reportPlay(pet) {
  if (reporting || !account?.verified) return;
  reporting = true;
  const owner = account;
  let told = false;
  try {
    const played = readPlayed();
    const best = bestClimb();
    if (best > (played.best ?? 0)) {
      await reportFeat("climb", best);
      if (owner !== account) return;
      played.best = best;
      told = true;
      writePlayed(played);
    }
    if (!pet) return;
    const well = [pet.full, pet.joy, pet.energy].every(
      (need) => need >= pingitGoals.wellness,
    );
    // Care from before this version has no date, so it only sets the start.
    if (played.xp !== undefined && pet.xp > played.xp) {
      if (!well) return;
      await reportFeat("care");
      if (owner !== account) return;
      told = true;
    }
    if (played.xp !== pet.xp) writePlayed({ ...played, xp: pet.xp });
  } catch {
    /* The next visit home reports it again. */
  } finally {
    reporting = false;
    if (told) loadSync();
  }
}
async function reportTrip(index) {
  const kind = "trip-" + pingitGoals.stops[index][0];
  if (!account?.verified || counts()[kind]) return;
  try {
    await reportFeat(kind);
    loadSync();
  } catch {
    /* Another trip reports it again. */
  }
}
// "Climb 100 m in Skyrunner (43 of 100)"
function goalLine({ kind, need, text }) {
  const have = Math.min(counts()[kind] ?? 0, need);
  return need > 1 ? `${text} (${have} of ${need})` : text;
}
// The next goal of each kind that still has a new piece.
function nextGoals() {
  const owned = ownedPieces();
  const open = pingitGoals.list.filter(
    (goal) =>
      !pingitGoals.done(goal, counts()) &&
      goal.pieces.some((piece) => !owned.includes(piece)),
  );
  const group = ({ kind }) => kind.split("-")[0];
  return open.filter(
    (goal, i) => open.findIndex((one) => group(one) === group(goal)) === i,
  );
}
function goalRows() {
  if (!account.verified)
    return [element("li", "Sign in with GitHub to earn pieces in the games.")];
  const next = nextGoals();
  if (!next.length)
    return [element("li", "You have every piece that the games give.")];
  return next.map((goal) =>
    element(
      "li",
      goalLine(goal) +
        " → " +
        goal.pieces
          .filter((id) => !ownedPieces().includes(id))
          .map((id) => pinmonPieces.list.find((piece) => piece.id === id).name)
          .join(" and "),
    ),
  );
}

// The small screen for new pieces.
let prizeIds = [],
  prizeShown = "";
function checkPrize() {
  const fresh = snapshot?.fresh ?? [];
  // The same pieces are not shown twice, even if the answer was lost.
  if (!fresh.length || prizeShown === String(fresh) || !canReveal()) return;
  prizeShown = String(fresh);
  prizeIds = fresh;
  prize.returnValue = "";
  prize.showModal();
  renderPrize();
  prize.scrollTop = 0;
  q("#prizes button").focus({ preventScroll: true });
}
function renderPrize(message) {
  const outfit = wornOutfit();
  const { element: color } = pinmonLook.wear(myLook());
  const reasons = pingitGoals.list
    .filter(
      (goal) =>
        pingitGoals.done(goal, counts()) &&
        goal.pieces.some((id) => prizeIds.includes(id)),
    )
    .map(({ text }) => text);
  q("#prize-status").textContent =
    message ??
    (reasons.length > 2
      ? `You reached ${reasons.length} goals in the games.`
      : reasons.join(" · ") + " · Done!");
  const focused = document.activeElement?.dataset.prize;
  q("#prizes").replaceChildren(
    ...prizeIds.map((id) => {
      const { place, kind, name } = pinmonPieces.list.find(
        (piece) => piece.id === id,
      );
      const { rank } = pinmonPieces.places.find((one) => one.id === place);
      const worn = outfit[place] === kind;
      const button = element("button", "");
      button.dataset.prize = id;
      button.setAttribute("aria-pressed", String(worn));
      button.innerHTML = pinmonPicture.piece(place, kind, color);
      button.append(
        element("b", name),
        element(
          "small",
          worn
            ? "Your robot wears it" +
                (currentStage < rank
                  ? ". It shows from " + pingitSparks.ranks[rank][0]
                  : "")
            : "Wear it now",
        ),
      );
      button.onclick = async () => {
        if (!worn)
          renderPrize(
            (await saveOutfit({ ...wornOutfit(), [place]: kind })) ?? "",
          );
      };
      return button;
    }),
  );
  if (focused)
    q(`#prizes [data-prize="${focused}"]`)?.focus({ preventScroll: true });
}
q("#close-prize").onclick = () => prize.close();
prize.onclose = () => {
  // A game that opened over it shows the pieces again later.
  if (prize.returnValue === "defer") return (prizeShown = "");
  fetch(
    "/api/pinmon/seen?" + new URLSearchParams({ pieces: prizeIds.join() }),
    {
      method: "POST",
      headers: { "X-Pingit-Profile": account.saveKey },
      keepalive: true,
    },
  ).catch(() => {});
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    // A question about the online save may be waiting.
    syncOnline();
  }
};
const prizeInput = (...input) => nearestInput(prize, ...input);
prize.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  prizeInput(...arrows[e.key]);
};
