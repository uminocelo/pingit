// Stage silhouettes share the ancestor's visor and eyes. Accessory layers
// persist in the header after the introduction.
const evolution = q("#evolution");
const forms = ["Intern", "Junior", "Mid-level", "Senior", "Specialist"];
const avatar = q("#avatar");
const still = () => reduced.matches || home.classList.contains("static");
const poseArt = (stage, pose = "idle") =>
  pinmonArt.svg(stage, snapshot?.genetics, snapshot?.traits, pose);
let currentStage = 0,
  headerKey = "";
function updateAvatar(stage) {
  const key = JSON.stringify([stage, snapshot?.genetics]);
  if (key === headerKey) return;
  headerKey = key;
  currentStage = stage;
  avatar.innerHTML = poseArt(stage);
  mascot.src = "data:image/svg+xml," + encodeURIComponent(poseArt(stage));
}

let checking = false,
  acknowledged = "";
function canReveal() {
  return (
    active &&
    !journal.open &&
    !world.open &&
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
    checking ||
    !canReveal() ||
    acknowledged === stage ||
    !snapshot.history.some((row) => row.revealedAt === null)
  )
    return;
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
    const completed = await present(start, index, data.earned);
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
    });
}

function present(start, end, earned, preview = false) {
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
  action.onclick = () => {
    if (action.textContent === "Skip") {
      clearTimeout(timer);
      draw(end);
    } else evolution.close("done");
  };
  evolution.returnValue = "";
  evolution.showModal();
  draw(still() ? end : start);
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
  present(
    currentStage,
    currentStage,
    snapshot?.earned ?? snapshot?.carried,
    true,
  );
