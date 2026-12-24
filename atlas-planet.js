// Walks pinmon around the planet and connects it to the atlas screens.
const maxiLines = [
  "Here, functions are values you can pass around like snacks.",
  "These languages work close to the machine. Mind the gears!",
  "Many tasks at once. Three pillars, one calm conversation.",
  "Objects keep their data and behavior together, and talk by messages.",
  "Everything here was created before 1980. Older than most of us!",
  "The whole catalog lives in this library. Take your time.",
];
const planetKeys = new Set();
let planet, planetView, planetScreen, planetHint;
const planetOpen = () => !!planetScreen?.isConnected;
const wantsPlanet = () => {
  try {
    return localStorage.pingoAtlas !== "list";
  } catch {
    return true;
  }
};
function chooseAtlas(kind) {
  try {
    localStorage.pingoAtlas = kind;
  } catch {}
  openWorld();
}
function planetInput() {
  if (planetScreen.querySelector(".maxi")) return [0, 0];
  const held = (...names) => Number(names.some((name) => planetKeys.has(name)));
  let x = held("arrowright", "d") - held("arrowleft", "a"),
    y = held("arrowup", "w") - held("arrowdown", "s");
  if (!x && !y)
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected) continue;
      const down = (i) => Number(!!pad.buttons[i]?.pressed);
      const lean = (i) => (Math.abs(pad.axes[i]) > 0.2 ? pad.axes[i] : 0);
      x ||= down(15) - down(14) || lean(0);
      y ||= down(12) - down(13) || -lean(1);
    }
  return [x, y];
}
function planetLabels() {
  const { clientWidth: w, clientHeight: h } = planetView;
  for (const [i, label] of planetScreen
    .querySelectorAll(".planet-stop")
    .entries()) {
    const spot = planet.project(planetMath.scale(planetStops.list[i].at, 1.36));
    label.classList.toggle("behind", !spot);
    if (spot) {
      const half = label.offsetWidth / 2 + 6;
      const x = Math.max(half, Math.min(w - half, spot[0] * w));
      const off = spot[0] < -0.05 || spot[0] > 1.05;
      label.classList.toggle("behind", off);
      label.style.transform = `translate(${x}px,${spot[1] * h}px) translate(-50%,-100%)`;
    }
  }
  const near = planet.near();
  if (near === planetHint) return;
  planetHint = near;
  const prompt = planetScreen.querySelector(".planet-act");
  prompt.hidden = near === null;
  prompt.textContent =
    near === "maxi"
      ? "Talk to Maxi"
      : near === null
        ? ""
        : "Enter " + regions[near][0];
}
function planetAct() {
  if (planetHint === "maxi") talkToMaxi();
  else if (planetHint !== null) browseRegion(regions[planetHint][0]);
}
function closeMaxi() {
  planetScreen.querySelector(".maxi")?.remove();
  planetView.focus({ preventScroll: true });
}
function maxiSays(text, choices) {
  planetScreen.querySelector(".maxi")?.remove();
  planetKeys.clear();
  const bubble = element("div", "");
  bubble.className = "maxi";
  bubble.setAttribute("role", "group");
  bubble.setAttribute("aria-label", "Maxi");
  const line = element("p", text);
  line.setAttribute("role", "status");
  const row = element("div", "");
  for (const [label, action] of choices)
    row.append(
      worldButton(label, () => {
        closeMaxi();
        action?.();
      }),
    );
  bubble.append(element("strong", "Maxi"), line, row);
  planetScreen.append(bubble);
  row.firstChild.focus({ preventScroll: true });
}
function followMaxi(index) {
  planet.lead(index, () => {
    if (!planetOpen()) return;
    const [name] = regions[index];
    reportTrip(index);
    maxiSays(
      maxiLines[index] +
        " " +
        members(name).length.toLocaleString() +
        " languages live here.",
      [
        ["Enter " + name, () => browseRegion(name)],
        ["Look around", null],
      ],
    );
  });
}
function talkToMaxi() {
  maxiSays(
    "Hi, @" +
      account.login +
      "! I'm Maxi, keeper of this little planet. " +
      destinations.length.toLocaleString() +
      " languages live here. Where shall we go?",
    [
      ...regions.map(([name], i) => [name, () => followMaxi(i)]),
      [
        "Surprise me",
        () => {
          region = "All languages";
          visit(
            destinations[Math.floor(Math.random() * destinations.length)].name,
          );
        },
      ],
      ["Bye", null],
    ],
  );
}
// Returns false when the browser cannot draw it, so the list is used.
function showPlanet() {
  if (!planet) {
    planetView = document.createElement("canvas");
    planetView.tabIndex = 0;
    planetView.setAttribute("role", "application");
    planetView.setAttribute(
      "aria-label",
      "Atlas planet. Walk with the arrow keys and press Enter at a stop. A list view is available.",
    );
    planet = createPlanet(planetView, {
      input: planetInput,
      after: planetLabels,
    });
    if (!planet) return false;
    planetView.addEventListener("webglcontextlost", () => {
      planet.stop();
      planet = null;
      if (planetOpen()) openWorld();
    });
    planetView.onclick = (e) => {
      if (planetScreen.querySelector(".maxi")) return closeMaxi();
      const box = planetView.getBoundingClientRect();
      const spot = planet.pick(
        (e.clientX - box.left) / box.width,
        (e.clientY - box.top) / box.height,
      );
      if (spot) planet.travel(spot);
    };
  }
  const look = myLook();
  planet.dress(
    currentStage,
    pinmonLook.genes(look.origin),
    pinmonLook.wear(look),
  );
  planetScreen = element("div", "");
  planetScreen.className = "planet";
  planetScreen.append(planetView);
  for (const [i, [name, , mark, color]] of regions.entries()) {
    const label = worldButton(mark + " " + name, () => followMaxi(i));
    label.className = "planet-stop behind";
    label.style.setProperty("--tint", color);
    planetScreen.append(label);
  }
  const act = worldButton("", planetAct);
  act.className = "planet-act";
  act.hidden = true;
  const list = worldButton("List view", () => chooseAtlas("list"));
  list.className = "planet-list";
  const help = element("small", "Walk · arrows, stick or tap the ground");
  planetScreen.append(act, list, help);
  worldBody.append(planetScreen);
  world.classList.add("round");
  planetHint = undefined;
  planetKeys.clear();
  planet.start();
  planetView.focus({ preventScroll: true });
  return true;
}
function leavePlanet() {
  planet?.stop();
  planetKeys.clear();
  planetScreen = null;
  world.classList.remove("round");
}
// Handles menu-style input from the keyboard or controller. Walking itself
// reads the held keys and stick on every frame.
function planetPress(x, y, confirm, back) {
  const bubble = planetScreen.querySelector(".maxi");
  if (back) return bubble ? closeMaxi() : world.close();
  if (bubble) {
    const buttons = [...bubble.querySelectorAll("button")];
    const index = buttons.indexOf(document.activeElement);
    if (confirm) (buttons[index] ?? buttons[0]).click();
    else if (x || y)
      buttons[
        (Math.max(0, index) + (x || y) + buttons.length) % buttons.length
      ].focus();
  } else if (confirm) planetAct();
}
world.addEventListener("keydown", (event) => {
  if (!planetOpen() || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (planetScreen.querySelector(".maxi")) return;
  if (arrows[event.key] || ["w", "a", "s", "d"].includes(key)) {
    event.preventDefault();
    planetKeys.add(key);
  } else if (["enter", " "].includes(key) && event.target === planetView) {
    event.preventDefault();
    if (!event.repeat) planetAct();
  }
});
addEventListener("keyup", (event) =>
  planetKeys.delete(event.key.toLowerCase()),
);
addEventListener("blur", () => planetKeys.clear());
