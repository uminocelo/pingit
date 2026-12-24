// The skill tree screen, and the skills that games ask about.
const skillTree = q("#skills");
const localSkills = () => "pingit:skills:" + account.saveKey;
// A nickname's choices, and how many Sparks it fed for the goal.
function readLocalSkills() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(localSkills()));
  } catch {}
  return {
    ...pingitSkills.empty,
    ...saved,
    fed: Number.isSafeInteger(saved?.fed) ? saved.fed : 0,
  };
}
const writeLocalSkills = (change) =>
  localStorage.setItem(
    localSkills(),
    JSON.stringify({ ...readLocalSkills(), ...change }),
  );
// A nickname has the elements of the pinmon on its Memory Card.
const knownElements = () =>
  (account.verified ? snapshot?.origin : carriedLook().look?.origin)
    ?.elements ?? [];
function skillView() {
  if (!account) return null;
  if (account.verified) return snapshot?.skills ?? null;
  const { fed, ...build } = readLocalSkills();
  return pingitSkills.view(
    {
      level: sparkView().level,
      elements: knownElements(),
      counts: {
        postcards: routes.filter(({ id }) => hasPostcard(id)).length,
        keeper: fed,
      },
    },
    build,
  );
}
// Skills that the pet learned with care points, before this tree. They stay.
const keptSkills = () =>
  (pet?.skills ?? []).map((i) => pingitSkills.care[i]?.[0]);
// The hours away depend on them, so a copy stays here for when the server has not
// answered yet.
function learnedCare() {
  const key = "pingit:care:" + account.saveKey;
  try {
    const view = skillView();
    if (view) localStorage.setItem(key, JSON.stringify(view.learned));
    const learned =
      view?.learned ?? JSON.parse(localStorage.getItem(key)) ?? [];
    return pingitSkills.care.flatMap(([id], i) =>
      learned.includes(id) ? [i] : [],
    );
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
  const { level } = sparkView();
  const { every, last, classLevel } = pingitSkills;
  if (level >= classLevel && !view.class && snapshot?.classes?.length)
    return "Pick your class";
  if (view.left) return countOf(view.left, "point") + " to spend";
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
  // Elements, whose skills share the icon. So do the skills of a class.
  earth: "M10 5h4v4h3v4h3v6H4v-6h3V9h3z",
  fire: "M11 2h3v5h3v4h2v7h-3v3H8v-3H5v-7h3v3h2V7h1z",
  water: "M11 3h2v4h2v3h3v7h-2v3h-3v1h-2v-1H8v-3H6v-7h3V7h2z",
  wind: "M4 6h11V4h4v5H4zM4 11h16v3H4zM4 16h9v5H9v-2H4z",
  spirit: "M8 4h8v3h3v14h-3v-2h-3v2h-2v-2H8v2H5V7h3zM8 9v3h3V9zM13 9v3h3V9z",
  barbarian: "M4 4h5v2h2v12h2V6h2V4h5v8h-3v2h-3v7h-4v-7H7v-2H4z",
  bard: "M9 4h11v12h-2v2h-5v-5h4V8h-5v10h-2v2H4v-5h5z",
  cleric: "M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z",
  druid: "M14 3h6v7h-2v4h-3v3h-5v4H7v-4H5v-7h3V7h3V5h3z",
  fighter:
    "M17 3h4v4h-3v3h-3v3h-3v3h2v3h-3v-2H8v3H4v-4h3v-3H5v-3h3v2h1v-3h3V6h2V4h3z",
  monk: "M6 5h12v4h2v7h-2v3H8v-2H5V9h1zM9 5v5h1V5zM12 5v5h1V5zM15 5v5h1V5z",
  paladin:
    "M4 4h16v9h-2v3h-2v3h-3v2h-2v-2H8v-3H6v-3H4zM11 7v3H8v2h3v4h2v-4h3v-2h-3V7z",
  ranger:
    "M13 3h8v8h-3V8h-2v3h-2v2h-2v2h-2v2H9v4H6v-3H3v-3h4v-2h2v-2h2V9h2V7h2V6h-2z",
  rogue: "M11 2h2v3h2v9h4v3h-5v5h-4v-5H5v-3h4V5h2z",
  sorcerer: "M10 2h4v5h3v3h5v4h-5v3h-3v5h-4v-5H7v-3H2v-4h5V7h3z",
  warlock:
    "M3 9h3V7h3V5h6v2h3v2h3v6h-3v2h-3v2H9v-2H6v-2H3zM9 9v6h6V9zM11 11h2v2h-2z",
  wizard: "M11 2h3v4h2v5h2v5h3v4H3v-4h3v-5h2V6h3z",
  top: "M4 4h13v3H7v10H4zM10 10h4v4h-4zM17 10h3v10H7v-3h10z",
  jungle: "M4 3h3v5h2v4h2V6h2v6h2V8h2V3h3v7h-2v4h-3v7H9v-7H6v-4H4z",
  mid: "M16 3h5v5h-2v2h-2v2h-2v2h-2v2h-2v2H9v3H3v-5h3v-2h2v-2h2v-2h2V8h2V5h2z",
  carry: "M10 2h4v4h4v4h4v4h-4v4h-4v4h-4v-4H6v-4H2v-4h4V6h4zM9 9v6h6V9z",
  support: "M5 5h5v2h4V5h5v2h2v6h-2v3h-3v3h-3v2h-2v-2H8v-3H5v-3H3V7h2z",
};
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const className = (id) => pingitSkills.classes[id]?.[0];
const roleName = (id) => pingitSkills.roles[id]?.[0];
let choosing = false;
// One choice in the tree. Without onclick it cannot be chosen now.
function skillRow(key, art, name, text, state, pressed, onclick) {
  const row = element("button", "");
  row.dataset.skill = key;
  row.setAttribute("aria-pressed", String(pressed));
  row.setAttribute("aria-disabled", String(!onclick && !pressed));
  const label = element("div", "");
  label.append(
    element("b", name),
    element("small", text),
    element("em", state),
  );
  row.append(insignia([key, name, "", "#9dffe6", skillIcons[art]]), label);
  row.onclick = onclick;
  return row;
}
function classRows(view) {
  const { classes, classLevel } = pingitSkills;
  if (sparkView().level < classLevel)
    return [element("p", `Pick a class at Silver, level ${classLevel}.`)];
  // A class stays, even when newer habits offer others.
  const choices = new Set(snapshot?.classes);
  if (view.class) choices.add(view.class);
  if (!choices.size)
    return [element("p", "Three classes arrive with the next GitHub sync.")];
  return [...choices].map((id) => {
    const [name, habit, ...own] = classes[id];
    const chosen = view.class === id;
    return skillRow(
      "class-" + id,
      id,
      name,
      habit + ".",
      own.map(([, skill]) => skill).join(" · "),
      chosen,
      () => chooseClass(chosen ? null : id),
    );
  });
}
function learnRow(view, art, [id, name, effect, cost], locked = "") {
  const learned = view.learned.includes(id);
  const free = keptSkills().includes(id);
  const price = countOf(cost, "point");
  return skillRow(
    id,
    art,
    name,
    effect,
    learned
      ? "Learned · " + price
      : free
        ? "Learned with care · Free"
        : locked || price,
    learned || free,
    learned || (!free && !locked && view.left >= cost)
      ? () => toggleSkill(id)
      : null,
  );
}
function matchRows(view) {
  const { slots, matchSkills } = pingitSkills;
  const ready = matchSkills(knownElements(), view.class).filter(([id]) =>
    view.learned.includes(id),
  );
  return [
    element("h3", `For a match · ${view.equipped.length} of ${slots}`),
    ...(ready.length
      ? ready.map(([id, name]) => {
          const taken = view.equipped.includes(id);
          const row = element("button", (taken ? "✓ " : "") + name);
          row.className = "chip";
          row.dataset.skill = "match-" + id;
          row.setAttribute("aria-pressed", String(taken));
          const full = !taken && view.equipped.length >= slots;
          row.setAttribute("aria-disabled", String(full));
          if (!full)
            row.onclick = () =>
              saveBuild({
                equipped: taken
                  ? view.equipped.filter((other) => other !== id)
                  : [...view.equipped, id],
              });
          return row;
        })
      : [
          element(
            "p",
            "Learn element and class skills, then take four of them.",
          ),
        ]),
  ];
}
function renderSkills(message = "") {
  if (!skillTree.open) return;
  const view = skillView();
  q("#skill-status").textContent =
    message ||
    (view
      ? `${view.left} of ${countOf(view.points, "point")} left · One more every ${pingitSkills.every} levels. Choose a learned skill to take its points back.`
      : "Waiting for Pingit…");
  const focused = document.activeElement?.dataset.skill;
  if (!view) return q("#perks").replaceChildren();
  const known = knownElements();
  q("#perks").replaceChildren(
    element(
      "p",
      "Care skills work in Tamagotchi now. The rest is for Pingit Arena, a game that is on its way.",
    ),
    element("h3", "Class"),
    ...classRows(view),
    element("h3", "Role"),
    ...Object.entries(pingitSkills.roles).map(([id, [name, effect]]) => {
      const chosen = view.role === id;
      return skillRow(
        "role-" + id,
        id,
        name,
        effect,
        chosen ? "Chosen" : "Free",
        chosen,
        () => saveBuild({ role: chosen ? null : id }),
      );
    }),
    element("h3", "Care"),
    ...pingitSkills.care.map((skill) => learnRow(view, skill[0], skill)),
    element("h3", "Elements"),
    ...Object.entries(pingitSkills.elements).map(([id, skill]) =>
      learnRow(
        view,
        id,
        skill,
        known.includes(id) ? "" : `Needs the ${capital(id)} element`,
      ),
    ),
    ...(view.class
      ? [
          element("h3", className(view.class)),
          ...pingitSkills
            .classSkills(view.class)
            .map((skill) => learnRow(view, view.class, skill)),
        ]
      : []),
    ...matchRows(view),
  );
  q("#skill-goals").replaceChildren(
    ...pingitSkills.goals.map(({ id, text, need, points }) => {
      const { have } = view.goals.find((goal) => goal.id === id);
      return element(
        "li",
        `${text} · ${have >= need ? "Done" : have + " of " + need} · +${countOf(points, "point")}`,
      );
    }),
  );
  if (focused)
    q(`#perks [data-skill="${focused}"]`)?.focus({ preventScroll: true });
}
// Learns a skill, or takes its points back. A new match skill takes a free
// place by itself.
function toggleSkill(id) {
  const { learned, equipped, class: name } = skillView();
  const without = (list) => list.filter((other) => other !== id);
  if (learned.includes(id))
    return saveBuild({
      learned: without(learned),
      equipped: without(equipped),
    });
  const match = pingitSkills
    .matchSkills(knownElements(), name)
    .some((skill) => skill[0] === id);
  return saveBuild({
    learned: [...learned, id],
    equipped:
      match && equipped.length < pingitSkills.slots
        ? [...equipped, id]
        : equipped,
  });
}
// Leaving a class gives the points of its skills back.
function chooseClass(name) {
  const { learned, equipped, class: before } = skillView();
  const own = pingitSkills.classSkills(before).map(([id]) => id);
  const rest = (list) => list.filter((id) => !own.includes(id));
  return saveBuild({
    class: name,
    learned: rest(learned),
    equipped: rest(equipped),
  });
}
async function saveBuild(change) {
  if (choosing) return;
  const { learned, equipped, class: name, role } = skillView();
  const build = { learned, equipped, class: name, role, ...change };
  choosing = true;
  let message;
  try {
    if (account.verified) {
      const response = await fetch(
        "/api/skills?" +
          new URLSearchParams({
            learned: build.learned,
            equipped: build.equipped,
            class: build.class ?? "",
            role: build.role ?? "",
          }),
        { method: "POST", headers: { "X-Pingit-Profile": account.saveKey } },
      );
      if (response.status === 401) return clearSession();
      if (!response.ok) throw Error();
      snapshot.skills = await response.json();
      // Replaces any answer still on its way from before this choice.
      loadSync();
    } else writeLocalSkills(build);
  } catch {
    message = "That did not work. Nothing changed. Try again.";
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
  q("#perks button")?.focus({ preventScroll: true });
  loadSync();
}
q("#close-skills").onclick = () => skillTree.close();
skillTree.onclose = () => {
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
// Moves to the nearest button in that direction, since rows differ in length.
function skillInput(x, y, confirm, back) {
  if (back) return skillTree.close();
  const here = document.activeElement;
  if (confirm) return here.click();
  if (!x && !y) return;
  const middle = (button) => {
    const box = button.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const [fromX, fromY] = middle(here);
  let best,
    least = Infinity;
  for (const button of skillTree.querySelectorAll("button")) {
    const [toX, toY] = middle(button);
    const along = (toX - fromX) * x + (toY - fromY) * y;
    const across = Math.abs((toX - fromX) * y) + Math.abs((toY - fromY) * x);
    // Left and right stay on the same row.
    if (along < 5 || (x && across > 20) || along + across / 4 >= least)
      continue;
    best = button;
    least = along + across / 4;
  }
  best?.focus();
}
skillTree.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  skillInput(...arrows[e.key]);
};
