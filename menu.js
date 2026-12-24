let syncLabel = "Sync unavailable";
let accountLabel = "",
  account = null;
function accountAction() {
  if (account) logout();
}
const q = (s) => document.querySelector(s);
const home = q("main"),
  modal = q("dialog");
const art = {
  Settings:
    "M5 9h54v5H5zM5 29h54v5H5zM5 49h54v5H5zM16 4h10v15H16zM40 24h10v15H40zM20 44h10v15H20z",
  Profile: "M20 18a12 12 0 1 0 24 0a12 12 0 1 0-24 0M6 56Q6 33 32 33T58 56Z",
  pinmon:
    "M8 10h6v6h6v6h24v-6h6v-6h6v20h4v14h-6v6h-8v6h-8v-6H26v6h-8v-6h-8v-6H4V30h4zM15 29v13h34V29zM22 31h4v8h-4zM38 31h4v8h-4z",
  Games:
    "M3 44L8 19Q11 8 24 15H40Q53 8 56 19L61 44Q63 61 51 51L42 41H22L13 51Q1 61 3 44M12 26v4h5v5h4v-5h5v-4h-5v-5h-4v5zM41 31a3 3 0 1 0 6 0a3 3 0 1 0-6 0M48 24a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  Records:
    "M15 7h34v5h12q0 24-18 24l-7 6v9h12v6H16v-6h12v-9l-7-6Q3 36 3 12h12zM15 17H9q1 11 8 13zM49 17h6q-1 11-8 13z",
  Sky: "M32 3L61 57 32 43 3 57zM32 16L17 45 32 37 47 45z",
  Star: "M32 3l9 19 21 3-15 15 4 21-19-10-19 10 4-21L2 25l21-3z",
  Heart: "M32 56L8 33C-9 13 18-3 32 16C46-3 73 13 56 33Z",
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 64 64"><path fill-rule="evenodd" d="' +
  art[k] +
  '"/></svg>';

function clock() {
  const d = new Date();
  q("time").textContent =
    d.getDate() +
    "/" +
    (d.getMonth() + 1) +
    "  " +
    d.toTimeString().slice(0, 5);
}
clock();
setInterval(clock, 1000);
let category = 3,
  positions = [0, 0, 0, 0, 0],
  active = false,
  pet = null;
const themes = ["Violet", "Ocean", "Dusk"];
try {
  home.dataset.theme = localStorage.pingoTheme;
  home.classList.toggle("static", localStorage.pingoStill === "true");
} catch {}
function saveOptions() {
  try {
    localStorage.pingoTheme = home.dataset.theme;
    localStorage.pingoStill = home.classList.contains("static");
  } catch {}
  render();
  animate();
}
function canRumble() {
  try {
    return localStorage.pingoRumble !== "false";
  } catch {
    return true;
  }
}
const read = (id) => () => q("#" + id).textContent;
const care = [
  "Pingit Tamagotchi",
  "pinmon",
  () => "Care for pinmon and sync GitHub activity",
  () => (location.hash = "tamagotchi"),
];
const level = [
  "Progression",
  "Star",
  () => read("level")() + " · " + read("xp")(),
];
const inventory = ["Inventory", "Heart", read("inventory")];
const groups = {
  Settings: [
    [
      "Background",
      "Star",
      () => home.dataset.theme,
      () => {
        home.dataset.theme =
          themes[(themes.indexOf(home.dataset.theme) + 1) % 3];
        saveOptions();
      },
    ],
    [
      "Motion",
      "Sky",
      () =>
        reduced.matches
          ? "Reduced by system"
          : home.classList.contains("static")
            ? "Off"
            : "On",
      () => {
        home.classList.toggle("static");
        saveOptions();
      },
    ],
    [
      "Vibration",
      "Games",
      () => (canRumble() ? "On" : "Off"),
      () => {
        try {
          localStorage.pingoRumble = String(!canRumble());
        } catch {}
        render();
        rumble(
          Array.from(navigator.getGamepads?.() ?? []).find(Boolean),
          120,
          0.6,
        );
      },
    ],
    [
      "Fullscreen",
      "Games",
      () => (document.fullscreenElement ? "Exit" : "Enter"),
      async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        } catch {
          details("Fullscreen", "Unavailable in this browser.");
        }
      },
    ],
  ],
  Profile: [
    ["GitHub account", "Profile", () => accountLabel, accountAction],
    ["Achievements", "Star", () => badgeSummary(), () => openBadges()],
    [
      "Public profile",
      "Profile",
      () =>
        account?.verified
          ? "Manage sharing and README card"
          : "GitHub sign-in required",
      () => openPublication(),
    ],
    ["Local pet", "pinmon", read("profile")],
    ["Evolution sync", "Star", () => syncLabel, () => openSync()],
    level,
    [
      "Delete account",
      "Settings",
      () =>
        account?.verified
          ? "Remove your data from this server"
          : "GitHub accounts only",
      () => openRemoval(),
    ],
  ],
  pinmon: [
    ["Evolution", "Star", () => syncLabel, () => openJournal()],
    [
      "Pet status",
      "Heart",
      () =>
        pet
          ? ["full", "joy", "energy"]
              .map((k) => k + " " + Math.round(pet[k]) + "%")
              .join(" · ")
          : "Save unavailable",
    ],
    inventory,
    care,
    ["Egg", "Star", () => eggSummary(), () => openEgg()],
  ],
  Games: [
    care,
    [
      "Pingit Skyrunner",
      "Sky",
      read("record"),
      () => (location.hash = "skyrunner"),
    ],
    ["Language atlas", "Star", () => "Explore five regions", () => openWorld()],
    [
      "Memory Card",
      "Heart",
      () => (account ? onlineSummary() : "Move your pet to another browser"),
      () => openMemory(),
    ],
  ],
  Records: [
    ["Skyrunner", "Records", read("record")],
    ["Postcards", "Star", () => postcardSummary(), () => openGallery()],
    level,
  ],
};
if (!themes.includes(home.dataset.theme)) home.dataset.theme = themes[0];
const names = Object.keys(groups);
const list = () => groups[names[category]];
function details(title, text) {
  q("h2").textContent = title;
  q("dialog p").textContent = text;
  modal.showModal();
}
function openItem() {
  const [title, , description, action] = list()[positions[category]];
  if (action) action();
  else details(title, description() || "Save unavailable");
}
function button(parent, title, key, click) {
  const b = document.createElement("button");
  b.innerHTML = icon(key) + "<span></span>";
  b.querySelector("span").textContent = title;
  b.onclick = click;
  parent.append(b);
  return b;
}
names.forEach((name, i) => {
  const b = button(q("nav"), name, name, () => move(i - category, 0));
  b.style.left = "calc(var(--step) * " + i + ")";
});
function render() {
  const index = positions[category];
  q("nav").style.transform =
    "translateX(calc(var(--step) * " + -category + "))";
  q("nav")
    .querySelectorAll("button")
    .forEach((b, i) => b.setAttribute("aria-current", i === category));
  const section = q("section");
  if (section.dataset.group !== names[category]) {
    section.dataset.group = names[category];
    section.replaceChildren();
    list().forEach(([title, key], i) => {
      const b = button(section, title, key, () =>
        i === positions[category]
          ? openItem()
          : move(0, i - positions[category]),
      );
      b.querySelector("span").append(document.createElement("small"));
    });
  }
  Array.from(section.children).forEach((b, i) => {
    const delta = i - index;
    b.style.transform =
      "translateY(" +
      (delta === 0 ? 0 : delta < 0 ? -26 + delta * 7 : 7 + delta * 11) +
      "vh)";
    b.setAttribute("aria-current", !delta);
    b.querySelector("small").textContent = list()[i][2]() || "Save unavailable";
    b.tabIndex = delta ? -1 : 0;
  });
}
function updatePet(value) {
  pet = value;
  if (pet) update(pet, Date.now());
  render();
}
function move(x, y) {
  category = Math.max(0, Math.min(names.length - 1, category + x));
  positions[category] = Math.max(
    0,
    Math.min(list().length - 1, positions[category] + y),
  );
  render();
  q("section [aria-current=true]").focus({ preventScroll: true });
}
const arrows = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
addEventListener("keydown", (e) => {
  if (
    !active ||
    modal.open ||
    evolution.open ||
    journal.open ||
    publication.open ||
    removal.open ||
    badges.open ||
    gallery.open ||
    memory.open ||
    hatchery.open ||
    world.open
  )
    return;
  if (arrows[e.key]) {
    e.preventDefault();
    move(...arrows[e.key]);
  } else if (e.key === "Enter" && !e.target.closest("button")) openItem();
});
let touch,
  swiped = false;
home.onpointerdown = (e) => {
  touch = e;
  swiped = false;
};
home.onpointerup = (e) => {
  if (!touch || modal.open) return;
  const x = touch.clientX - e.clientX,
    y = touch.clientY - e.clientY;
  if (Math.max(Math.abs(x), Math.abs(y)) > 35) {
    swiped = true;
    Math.abs(x) > Math.abs(y) ? move(Math.sign(x), 0) : move(0, Math.sign(y));
  }
  touch = null;
};
home.addEventListener(
  "click",
  (e) => {
    if (swiped && e.detail) {
      e.stopPropagation();
      swiped = false;
    }
  },
  true,
);
document.onfullscreenchange = render;
const controller = createPad();
const keyboardHint = q("footer").textContent;
setInterval(() => {
  if (!active || document.hidden || !navigator.getGamepads)
    return controller.reset();
  const { pad, x, y, press } = controller.poll(
    navigator.getGamepads(),
    performance.now(),
  );
  const hint = pad ? "✚ Browse　 Ⓐ Select　 Ⓑ Back" : keyboardHint;
  if (q("footer").textContent !== hint) q("footer").textContent = hint;
  if (!x && !y && !press.a && !press.b) return;
  if (removal.open) removalInput(x, y, press.a, press.b);
  else if (publication.open) publishInput(x, y, press.a, press.b);
  else if (gallery.open) galleryInput(x, y, press.a, press.b);
  else if (hatchery.open) hatchInput(x, y, press.a, press.b);
  else if (memory.open) memoryInput(x, y, press.a, press.b);
  else if (badges.open) badgeInput(x, y, press.a, press.b);
  else if (world.open) worldInput(x, y, press.a, press.b);
  else if (journal.open) journalInput(x, y, press.a, press.b);
  else if (evolution.open) {
    if (press.a || press.b) evolution.querySelector("button").click();
  } else if (modal.open) {
    if (press.b) modal.close();
    else if (press.a) modal.querySelector("button:not(:disabled)").click();
  } else if (press.a) openItem();
  else if (x || y) move(x, y);
}, 40);
const canvas = q("canvas"),
  ctx = canvas.getContext("2d");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let frame;
function animate() {
  cancelAnimationFrame(frame);
  if (!active || document.hidden) return;
  const still = reduced.matches || home.classList.contains("static");
  const t = still ? 0 : performance.now() / 2400;
  const w = innerWidth,
    h = innerHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 12; i++) {
    const phase = i * 2.4 + t * 0.55;
    const y = h * (0.64 + 0.026 * Math.sin(phase));
    const line = new Path2D();
    for (let x = -8; x <= w + 8; x += 4) {
      const u = x / w;
      line.lineTo(
        x,
        y +
          h *
            (0.09 * Math.cos(5 * u + 0.6 + 0.28 * Math.sin(t * 0.5)) +
              0.032 * Math.sin(6 * u + phase)),
      );
    }
    for (let j = 0; j < 14; j++) {
      ctx.setTransform(1, 0, 0, 1, 0, j * j * 0.32);
      ctx.lineWidth = 1 + j * 0.7;
      ctx.strokeStyle = "rgba(200,199,255," + 0.063 / (1 + j * 0.43) + ")";
      ctx.stroke(line);
    }
  }
  ctx.resetTransform();
  for (let i = 1; i < 460; i++) {
    const x = w * ((i * 0.618 + t * 0.009) % 1);
    const y =
      h *
      (0.64 +
        0.11 * Math.cos((5 * x) / w + 0.6 + 0.28 * Math.sin(t * 0.5)) +
        0.17 * Math.sin(i * 34) * Math.sin(i));
    ctx.fillStyle = "rgba(255,245,255," + (0.28 + 0.27 * Math.sin(i + t)) + ")";
    ctx.fillRect(x, y, i % 7 ? 1 : 2, i % 7 ? 1 : 2);
  }
  if (!still) {
    const cycle = t % 10;
    if (cycle < 2) {
      ctx.globalAlpha = 0.28 * Math.sin((cycle * Math.PI) / 2);
      ctx.drawImage(mascot, w * 0.78, h * 0.74 + 8 * Math.sin(t * 6), 54, 54);
      ctx.globalAlpha = 1;
    }
    frame = requestAnimationFrame(animate);
  }
}
const mascot = new Image();
mascot.src =
  "data:image/svg+xml," +
  encodeURIComponent(
    icon("pinmon").replace(
      "<svg",
      '<svg xmlns="http://www.w3.org/2000/svg" fill="white" width="64" height="64"',
    ),
  );
function toggleHome(visible) {
  active = visible;
  // The press that left a game must not also act on the menu.
  controller.reset();
  animate();
}
reduced.onchange = animate;
document.onvisibilitychange = animate;
window.onresize = animate;
render();
