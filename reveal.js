// The pinmon in the menus, and the screen that shows each new rank.
const evolution = q("#evolution");
const avatar = q("#avatar");
const still = () => reduced.matches || home.classList.contains("static");
// A new player has a capsule until the first sync. Without a data token there is
// no sync to wait for. No capsule opens before the date the account was created
// is known, since the skeleton comes from it.
const inCapsule = () =>
  !!snapshot?.verified &&
  !!snapshot.origin &&
  (!snapshot.origin.created ||
    (!snapshot.earned && snapshot.state !== "unavailable"));
const capsuleGenes = () =>
  snapshot.origin.created
    ? pinmonLook.genes(snapshot.origin)
    : { shell: "#d9dcea", frame: "#454a68", light: "#ffd35c" };
const myLook = () => ({
  origin: knownOrigin(),
  armor: snapshot?.armor,
  outfit: wornOutfit(),
  skills: skillView(),
});
const poseArt = (rank, pose, view) =>
  inCapsule()
    ? pinmonPicture.capsule(capsuleGenes())
    : pinmonLook.of(rank, myLook(), pose, view);
let currentStage = 0,
  header = "";
function updateAvatar(stage) {
  currentStage = stage;
  const art = poseArt(stage);
  if (art === header) return;
  header = art;
  avatar.innerHTML = art;
}

let checking = false,
  acknowledged = "";
function canReveal() {
  return (
    active &&
    !journal.open &&
    !world.open &&
    !medalCase.open &&
    !wardrobe.open &&
    !prize.open &&
    !publication.open &&
    !removal.open &&
    !badges.open &&
    !skillTree.open &&
    !gallery.open &&
    !memory.open &&
    !document.hidden &&
    !modal.open &&
    !evolution.open
  );
}
function checkReveal() {
  // Nothing is shown before the robot is known.
  if (!account?.verified || !snapshot?.history?.length || inCapsule()) return;
  if (
    acknowledged === snapshot.history.at(-1).rank ||
    !snapshot.history.some((row) => row.revealedAt === null)
  )
    return checkChange();
  if (checking || !canReveal()) return;
  checking = true;
  const run = async () => {
    if (!canReveal()) return;
    // Recheck after acquiring the lock, since another tab may have just finished.
    const response = await fetch("/api/pinmon");
    if (!response.ok) return;
    const data = await response.json();
    const pending = data.history.filter((row) => row.revealedAt === null);
    if (!pending.length || !canReveal()) return;
    const target = data.history.at(-1).rank;
    const place = (name) =>
      pingitSparks.ranks.findIndex(([rank]) => rank === name);
    const first = place(pending[0].rank);
    const completed = await present(Math.max(0, first - 1), place(target), {
      // The robot of a new player comes out of its capsule.
      capsule: !!snapshot.origin?.met && first === 0,
    });
    if (!completed) return;
    const saved = await fetch(
      "/api/pinmon/reveal?rank=" + encodeURIComponent(target),
      {
        method: "POST",
        headers: { "X-Pingit-Profile": account.saveKey },
      },
    );
    if (saved.ok) acknowledged = target;
  };
  const task = navigator.locks
    ? navigator.locks.request("pinmon-reveal-" + account.saveKey, run)
    : run();
  task
    .catch(() => {
      /* Unacknowledged reveals remain available after reconnect. */
    })
    .finally(() => {
      checking = false;
      checkChange();
    });
}

// Players from before see once that their pinmon is a robot now.
let changeShown = false;
async function checkChange() {
  const origin = snapshot?.origin;
  if (!origin || inCapsule()) return;
  if (changeShown || origin.met) return checkPrize();
  if (!canReveal()) return;
  changeShown = true;
  const rank = currentRank();
  const seen = await present(rank, rank, {
    capsule: true,
    text: "Every pinmon is a robot now. Its skeleton comes from your GitHub account and its armor from your languages. Your level, rank, skills and pet are the same.",
  });
  // A closed game or page asks again on the next visit.
  if (!seen) return (changeShown = false);
  await fetch("/api/pinmon/met", {
    method: "POST",
    headers: { "X-Pingit-Profile": account.saveKey },
  }).catch(() => {});
}

// Shows each rank from start to end.
function present(
  start,
  end,
  { preview = false, capsule = false, text = "" } = {},
) {
  const emblem = q("#evolution .emblem"),
    label = q("#evolution .rank"),
    title = q("#form-name");
  const description = q("#evolution p"),
    action = q("#evolution button");
  let timer;
  let stopAnimation = () => {};
  function draw(index) {
    stopAnimation();
    const [name, from] = pingitSparks.ranks[index];
    emblem.innerHTML = poseArt(index);
    emblem.dataset.rank = index;
    label.textContent =
      "PINMON   /   LV " +
      (index === end ? (sparkView()?.level ?? from) : from);
    title.textContent = name;
    if (!still() && !preview) {
      emblem
        .querySelector("svg")
        .animate(
          [
            { transform: "scale(.72)", opacity: 0 },
            { transform: "scale(1.06)", opacity: 1, offset: 0.68 },
            { transform: "scale(1)" },
          ],
          { duration: 490, easing: "ease-out" },
        );
    }
    const final = index === end;
    description.textContent = final
      ? text || levelSummary()
      : "Your pinmon is evolving…";
    action.textContent = preview ? "Back" : final ? "Continue" : "Skip";
    if (final) stopAnimation = animateForm(emblem, index, preview);
    if (!final)
      timer = setTimeout(
        () => draw(still() ? end : index + 1),
        index === start ? 900 : 680,
      );
  }
  // The capsule rocks and opens in three steps.
  function unlock(step) {
    emblem.innerHTML = pinmonPicture.capsule(capsuleGenes(), step);
    delete emblem.dataset.rank;
    label.textContent = "PINMON   /   CAPSULE";
    title.textContent = "Your capsule";
    description.textContent = step
      ? "It is opening…"
      : "A light turns on inside…";
    action.textContent = "Skip";
    emblem.querySelector("svg").animate(
      [0, -1, 1, -1, 1, 0].map((side) => ({
        transform: `rotate(${side * (4 + step * 3)}deg)`,
      })),
      { duration: 520, easing: "ease-in-out" },
    );
    emblem.querySelector("svg").style.transformOrigin = "50% 85%";
    timer = setTimeout(
      () => (step < 3 ? unlock(step + 1) : draw(start)),
      step ? 720 : 1100,
    );
  }
  action.onclick = () => {
    if (action.textContent === "Skip") {
      clearTimeout(timer);
      draw(end);
    } else evolution.close("done");
  };
  evolution.returnValue = "";
  evolution.showModal();
  if (capsule && !still()) unlock(0);
  else draw(still() ? end : start);
  return new Promise((resolve) =>
    evolution.addEventListener(
      "close",
      () => {
        clearTimeout(timer);
        stopAnimation();
        resolve(evolution.returnValue !== "defer");
      },
      { once: true },
    ),
  );
}
modal.addEventListener("close", checkReveal);
document.addEventListener("visibilitychange", checkReveal);

// The idle loop rests between breaths. Poses are redrawn on the pixel grid;
// only the jump's center of mass travels along a continuous arc.
function animateForm(emblem, stage, jump, dialog = evolution) {
  let id,
    previous = "idle";
  const start = performance.now();
  function pose(name) {
    if (previous !== name) {
      emblem.innerHTML = poseArt(stage, name);
      previous = name;
    }
  }
  function frame(now) {
    if (still() || !dialog.open) {
      pose("idle");
      emblem.style.translate = "";
      return;
    }
    const t = (now - start) % 3600;
    if (jump && t >= 710 && t < 1550) {
      const u = Math.max(0, Math.min(1, (t - 830) / 540));
      pose(t < 830 || t >= 1370 ? "land" : u < 0.52 ? "jump" : "fall");
      emblem.style.translate = "0 " + -4 * u * (1 - u) * 13 + "%";
    } else {
      emblem.style.translate = "";
      pose(
        t >= 2100 && t < 2220
          ? "blink"
          : t >= 2500 && t < 3210
            ? "breathe"
            : "idle",
      );
    }
    id = requestAnimationFrame(frame);
  }
  if (!still()) id = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(id);
    emblem.style.translate = "";
  };
}
avatar.onclick = () =>
  inCapsule()
    ? details(
        "Capsule",
        snapshot.origin.created
          ? "Your pinmon is inside. The capsule opens when the first GitHub sync finishes."
          : "Your pinmon is inside. The capsule opens with the next GitHub sync, or when you sign in again.",
      )
    : present(currentRank(), currentRank(), { preview: true });
