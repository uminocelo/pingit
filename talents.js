// The skill tree screen, and the skills that games ask about.
const skillTree = q("#skills");
const localSkills = () => "pingit:skills:" + account.saveKey;
// A nickname's choices, and how many Sparks it fed for the goal.
function readLocalSkills() {
  try {
    const saved = JSON.parse(localStorage.getItem(localSkills()));
    return {
      learned: saved?.learned ?? [],
      fed: Number.isSafeInteger(saved?.fed) ? saved.fed : 0,
    };
  } catch {
    return { learned: [], fed: 0 };
  }
}
const writeLocalSkills = (change) =>
  localStorage.setItem(
    localSkills(),
    JSON.stringify({ ...readLocalSkills(), ...change }),
  );
function skillView() {
  if (!account) return null;
  if (account.verified) return snapshot?.skills ?? null;
  const { learned, fed } = readLocalSkills();
  return pingitSkills.view(
    sparkView().level,
    {
      postcards: routes.filter(({ id }) => hasPostcard(id)).length,
      keeper: fed,
    },
    learned,
  );
}
const careSkills = pingitSkills.tree[0].skills;
// Skills that the pet learned with care points, before this tree. They stay.
const keptSkills = () => (pet?.skills ?? []).map((i) => careSkills[i]?.[0]);
// The hours away depend on them, so a copy stays here for when the server has not
// answered yet.
function learnedCare() {
  const key = "pingit:care:" + account.saveKey;
  try {
    const view = skillView();
    if (view) localStorage.setItem(key, JSON.stringify(view.learned));
    const learned =
      view?.learned ?? JSON.parse(localStorage.getItem(key)) ?? [];
    return careSkills.flatMap(([id], i) => (learned.includes(id) ? [i] : []));
  } catch {
    return [];
  }
}
const shareSkills = () =>
  document
    .querySelector("iframe")
    ?.contentWindow.setSkills?.(
      learnedCare(),
      "Learn them in the Pingit menu, under pinmon → Skills.",
    );
const countOf = (n, name) => n + " " + name + (n === 1 ? "" : "s");
function skillSummary() {
  const view = skillView();
  if (!view) return "Skills unavailable";
  if (view.left) return countOf(view.left, "point") + " to spend";
  const { level } = sparkView();
  const { every, last } = pingitSkills;
  return (
    countOf(view.learned.length, "skill") +
    " learned" +
    (level < last
      ? " · Next point at Lv " + (Math.floor(level / every) + 1) * every
      : "")
  );
}
const skillIcons = {
  picnic: "M11 4h2v3h5v3h2v6h-2v3h-3v2H9v-2H6v-3H4v-6h2V7h5z",
  "slow-burn": "M5 3h14v4h-3v3h-2v4h2v3h3v4H5v-4h3v-3h2v-4H8V7H5z",
  zoomies: "M12 2h6v5h-4v3h6v4h-3v3h-3v3h-3v2H8v-6h3v-3H5v-4h3V6h4z",
  catnap: "M9 3h5v3h-3v8h3v3h7v2h-3v2H9v-2H6v-3H4V8h2V5h3z",
};
let choosing = false;
function renderSkills(message = "") {
  if (!skillTree.open) return;
  const view = skillView();
  q("#skill-status").textContent =
    message ||
    (view
      ? `${view.left} of ${countOf(view.points, "point")} left · One more every ${pingitSkills.every} levels. Choose a learned skill to take its points back.`
      : "Waiting for Pingit…");
  const focused = document.activeElement?.dataset.skill;
  const kept = keptSkills();
  q("#perks").replaceChildren(
    ...pingitSkills.tree.flatMap(({ branch, skills: list }) => [
      element("h3", branch),
      ...list.map(([id, name, effect, cost]) => {
        const free = kept.includes(id);
        const learned = !!view?.learned.includes(id);
        const open = !!view && (learned || (!free && view.left >= cost));
        const row = element("button", "");
        row.dataset.skill = id;
        row.setAttribute("aria-pressed", String(learned || free));
        row.setAttribute("aria-disabled", String(!open && !free));
        const text = element("div", "");
        text.append(
          element("b", name),
          element("small", effect),
          element(
            "em",
            learned
              ? "Learned · " + countOf(cost, "point")
              : free
                ? "Learned with care · Free"
                : countOf(cost, "point"),
          ),
        );
        row.append(insignia([id, name, "", "#9dffe6", skillIcons[id]]), text);
        if (open) row.onclick = () => chooseSkill(id);
        return row;
      }),
    ]),
  );
  q("#skill-goals").replaceChildren(
    ...pingitSkills.goals.map(({ id, text, need, points }) => {
      const have = view?.goals.find((goal) => goal.id === id).have ?? 0;
      return element(
        "li",
        `${text} · ${have >= need ? "Done" : have + " of " + need} · +${countOf(points, "point")}`,
      );
    }),
  );
  if (focused)
    q(`#perks [data-skill="${focused}"]`).focus({ preventScroll: true });
}
// Learns a skill, or takes its points back.
async function chooseSkill(id) {
  if (choosing) return;
  const { learned } = skillView();
  const next = learned.includes(id)
    ? learned.filter((other) => other !== id)
    : [...learned, id];
  choosing = true;
  let message;
  try {
    if (account.verified) {
      const response = await fetch(
        "/api/skills?" + new URLSearchParams({ learned: next.join() }),
        { method: "POST", headers: { "X-Pingit-Profile": account.saveKey } },
      );
      if (response.status === 401) return clearSession();
      if (!response.ok) throw Error();
      snapshot.skills = await response.json();
      // Replaces any answer still on its way from before this choice.
      loadSync();
    } else writeLocalSkills({ learned: next });
  } catch {
    message = "That did not work. Your skills are unchanged. Try again.";
  } finally {
    choosing = false;
  }
  learnedCare();
  renderSkills(message);
  render();
}
function openSkills() {
  skillTree.showModal();
  renderSkills();
  skillTree.scrollTop = 0;
  q("#perks button").focus({ preventScroll: true });
  loadSync();
}
q("#close-skills").onclick = () => skillTree.close();
skillTree.onclose = () => {
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
function skillInput(x, y, confirm, back) {
  const items = [...skillTree.querySelectorAll("button")];
  const at = items.indexOf(document.activeElement);
  // Two columns on a wide screen, below the Back button.
  const step =
    x || y * (at > 0 && !matchMedia("(max-width:620px)").matches ? 2 : 1);
  if (back) skillTree.close();
  else if (confirm) items[at]?.click();
  else if (step)
    items[Math.max(0, Math.min(items.length - 1, at + step))].focus();
}
skillTree.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  skillInput(...arrows[e.key]);
};
