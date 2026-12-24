// Stage silhouettes share the ancestor's visor and eyes. Accessory layers
// persist in the header after the introduction.
const evolution = q("#evolution");
const forms = ["Intern", "Junior", "Mid-level", "Senior", "Specialist"];
const avatar = q("#avatar");
const still = () => reduced.matches || home.classList.contains("static");
// A new player has an egg until the first sync tells what is inside. Without
// a data token there is no sync to wait for. No egg opens before the date the
// account was created is known, since the body comes from it.
const isEgg = () =>
  !!snapshot?.verified &&
  !!snapshot.origin?.hatched &&
  (!snapshot.origin.created ||
    (!snapshot.earned && snapshot.state !== "unavailable"));
const eggGenes = () =>
  snapshot.origin.created
    ? pinmonGenes.create(snapshot.origin)
    : { coat: "#b9b4d8", second: "#7f78b8", accent: "#ffcb56" };
const poseArt = (stage, pose, view) =>
  isEgg()
    ? pinmonPicture.egg(eggGenes())
    : pinmonPicture.of(stage, snapshot, pose, view);
let currentStage = 0,
  header = "";
function updateAvatar(stage) {
  currentStage = stage;
  const art = poseArt(stage);
  if (art === header) return;
  header = art;
  avatar.innerHTML = art;
  mascot.src = "data:image/svg+xml," + encodeURIComponent(art);
}

let checking = false,
  acknowledged = "";
function canReveal() {
  return (
    active &&
    !journal.open &&
    !world.open &&
    !hatchery.open &&
    !publication.open &&
    !removal.open &&
    !badges.open &&
    !gallery.open &&
    !memory.open &&
    !document.hidden &&
    !modal.open &&
    !evolution.open
  );
}
function checkReveal() {
  const stage = snapshot?.earned?.stage;
  if (!stage || !account?.verified || !forms.includes(stage)) return;
  updateAvatar(forms.indexOf(stage));
  if (
    acknowledged === stage ||
    !snapshot.history.some((row) => row.revealedAt === null)
  )
    return checkEgg();
  if (checking || !canReveal()) return;
  checking = true;
  const run = async () => {
    if (!canReveal()) return;
    // Recheck after acquiring the lock, since another tab may have just finished.
    const response = await fetch("/api/pinmon");
    if (!response.ok) return;
    const data = await response.json();
    const pending = data.history.filter((row) => row.revealedAt === null);
    if (!data.earned || !pending.length || !canReveal()) return;
    const target = data.earned.stage;
    const index = forms.indexOf(target);
    if (index < 0) return;
    const start = Math.max(0, forms.indexOf(pending[0].stage) - 1);
    const completed = await present(start, index, data.earned, {
      // The first form of a new player comes out of the egg.
      egg: !!snapshot.origin?.hatched && pending[0].stage === forms[0],
    });
    if (!completed) return;
    const saved = await fetch(
      "/api/pinmon/reveal?stage=" + encodeURIComponent(target),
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
      checkEgg();
    });
}

function present(start, end, earned, { preview = false, egg = false } = {}) {
  const emblem = q("#evolution .emblem"),
    rank = q("#evolution .rank"),
    title = q("#form-name");
  const description = q("#evolution p"),
    action = q("#evolution button");
  let timer;
  let stopAnimation = () => {};
  function draw(index) {
    stopAnimation();
    emblem.innerHTML = poseArt(index);
    emblem.dataset.stage = index;
    rank.textContent = "PINMON   /   " + ["I", "II", "III", "IV", "V"][index];
    title.textContent = forms[index];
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
    description.textContent = preview
      ? (earned ? earned.total.toLocaleString() + " XP · " : "") + "Your pinmon"
      : final
        ? earned.total.toLocaleString() +
          " XP · " +
          (earned.nextStage
            ? earned.remaining.toLocaleString() + " XP to " + earned.nextStage
            : "Final stage reached")
        : "Your pinmon is evolving…";
    action.textContent = preview ? "Back" : final ? "Continue" : "Skip";
    if (final) stopAnimation = animateForm(emblem, index, preview);
    if (!final)
      timer = setTimeout(
        () => draw(still() ? end : index + 1),
        index === start ? 900 : 680,
      );
  }
  // The egg rocks, cracks three times and opens.
  function crack(step) {
    emblem.innerHTML = pinmonPicture.egg(eggGenes(), step);
    delete emblem.dataset.stage;
    rank.textContent = "PINMON   /   EGG";
    title.textContent = "Your egg";
    description.textContent = step
      ? "It is hatching…"
      : "Something moves inside…";
    action.textContent = "Skip";
    emblem.querySelector("svg").animate(
      [0, -1, 1, -1, 1, 0].map((side) => ({
        transform: `rotate(${side * (4 + step * 3)}deg)`,
      })),
      { duration: 520, easing: "ease-in-out" },
    );
    emblem.querySelector("svg").style.transformOrigin = "50% 85%";
    timer = setTimeout(
      () => (step < 3 ? crack(step + 1) : draw(start)),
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
  if (egg && !still()) crack(0);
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
  isEgg()
    ? openEgg()
    : present(
        currentStage,
        currentStage,
        snapshot?.earned ?? snapshot?.carried,
        { preview: true },
      );
