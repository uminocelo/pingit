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
    "M8 10H14.7V16H8A3 3 0 0 1 8 10M27.3 10H56A3 3 0 0 1 56 16H27.3ZM14 13a7 7 0 1 0 14 0a7 7 0 1 0-14 0M8 29H38.7V35H8A3 3 0 0 1 8 29M51.3 29H56A3 3 0 0 1 56 35H51.3ZM38 32a7 7 0 1 0 14 0a7 7 0 1 0-14 0M8 48H18.7V54H8A3 3 0 0 1 8 48M31.3 48H56A3 3 0 0 1 56 54H31.3ZM18 51a7 7 0 1 0 14 0a7 7 0 1 0-14 0",
  Profile: "M20 18a12 12 0 1 0 24 0a12 12 0 1 0-24 0M6 56Q6 33 32 33T58 56Z",
  pinmon:
    "M12 27V11Q12 4 18 8L27 15H37L46 8Q52 4 52 11V27Q60 30 60 39Q60 48 50 49Q46 59 32 59Q18 59 14 49Q4 48 4 39Q4 30 12 27M21 27Q15 27 15 33V38Q15 44 21 44H43Q49 44 49 38V33Q49 27 43 27ZM21 35.5a3 4.5 0 1 0 6 0a3 4.5 0 1 0-6 0M37 35.5a3 4.5 0 1 0 6 0a3 4.5 0 1 0-6 0",
  Card: "M14 4H42L54 16V56Q54 60 50 60H14Q10 60 10 56V8Q10 4 14 4M18 11V23H23V11ZM27 11V23H32V11ZM36 11V23H41V11ZM18 34V52H46V34Z",
  Games:
    "M3 44L8 19Q11 8 24 15H40Q53 8 56 19L61 44Q63 61 51 51L42 41H22L13 51Q1 61 3 44M12 26v4h5v5h4v-5h5v-4h-5v-5h-4v5zM41 31a3 3 0 1 0 6 0a3 3 0 1 0-6 0M48 24a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  Records:
    "M15 7h34v5h12q0 24-18 24l-7 6v9h12v6H16v-6h12v-9l-7-6Q3 36 3 12h12zM15 17H9q1 11 8 13zM49 17h6q-1 11-8 13z",
  Sky: "M32 3L61 57 32 43 3 57zM32 16L17 45 32 37 47 45z",
  Star: "M32 3l9 19 21 3-15 15 4 21-19-10-19 10 4-21L2 25l21-3z",
  Spark: "M37 3L11 37H29L25 61L53 25H35Z",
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
  () => "Care for pinmon and feed it Sparks",
  () => (location.hash = "tamagotchi"),
];
const level = ["Progression", "Star", () => levelSummary()];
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
    [
      "Memory Card",
      "Card",
      () => (account ? onlineSummary() : "Move your pet to another browser"),
      () => openMemory(),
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
    ["Sparks", "Spark", () => sparkSummary(), () => openSparks()],
    ["Skills", "Star", () => skillSummary(), () => openSkills()],
    ["Medals", "Star", () => medalSummary(), () => openMedals()],
    ["Armor", "Star", () => armorSummary(), () => openWardrobe()],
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
  if (pet) update(pet, Date.now(), undefined, undefined, learnedCare());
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
    skillTree.open ||
    gallery.open ||
    memory.open ||
    medalCase.open ||
    wardrobe.open ||
    prize.open ||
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
  else if (medalCase.open) medalInput(x, y, press.a, press.b);
  else if (wardrobe.open) wardrobeInput(x, y, press.a, press.b);
  else if (prize.open) prizeInput(x, y, press.a, press.b);
  else if (memory.open) memoryInput(x, y, press.a, press.b);
  else if (skillTree.open) skillInput(x, y, press.a, press.b);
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
// Silk ribbons: two edges that drift apart and cross, so each one twists.
// Height, fold depth, speed and brightness.
const ribbons = [
  [0.7, 0.13, 0.5, 0.5],
  [0.66, 0.09, 0.8, 0.8],
  [0.68, 0.05, 1.1, 1],
];
const threads = 9;
let frame;
function wave(u, t, [height, fold, speed], side) {
  const middle =
    0.085 * Math.cos(5 * u + 0.6 + 0.4 * Math.sin(t * 0.5 * speed)) +
    0.025 * Math.sin(8 * u - t * speed + fold * 40);
  const width = fold * Math.sin(3.4 * u + t * 0.6 * speed + fold * 60);
  return height + middle + side * width;
}
function animate() {
  cancelAnimationFrame(frame);
  if (!active || document.hidden) return;
  const still = reduced.matches || home.classList.contains("static");
  const t = still ? 0 : performance.now() / 2400;
  const w = innerWidth,
    h = innerHeight,
    ratio = Math.min(devicePixelRatio || 1, 2);
  if (
    canvas.width !== Math.round(w * ratio) ||
    canvas.height !== Math.round(h * ratio)
  ) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  const step = Math.max(8, w / 120);
  for (const ribbon of ribbons) {
    const glow = ribbon[3];
    const edge = (path, side, back) => {
      for (let x = -step; x <= w + step; x += step) {
        const at = back ? w - x : x;
        path.lineTo(at, h * wave(at / w, t, ribbon, side));
      }
    };
    const sheet = new Path2D();
    edge(sheet, -1);
    edge(sheet, 1, true);
    const shade = ctx.createLinearGradient(0, h * 0.45, 0, h * 0.95);
    shade.addColorStop(0, `rgba(255,255,255,${0.17 * glow})`);
    shade.addColorStop(1, `rgba(255,255,255,${0.02 * glow})`);
    ctx.fillStyle = shade;
    ctx.fill(sheet);
    for (let i = 0; i < threads; i++) {
      const side = (i / (threads - 1)) * 2 - 1;
      const line = new Path2D();
      edge(line, side);
      const rim = Math.abs(side) === 1;
      ctx.lineWidth = rim ? 1.4 : 0.7;
      ctx.strokeStyle = `rgba(255,255,255,${(rim ? 0.34 : 0.07) * glow})`;
      ctx.stroke(line);
    }
  }
  // Soft round dust that twinkles along the ribbons.
  ctx.fillStyle = "white";
  for (let i = 1; i < 170; i++) {
    const u = (i * 0.618 + t * 0.006 * (1 + (i % 3))) % 1;
    const y =
      wave(u, t, ribbons[i % 3], 0) + 0.15 * Math.sin(i * 34) * Math.sin(i);
    ctx.globalAlpha = 0.32 + 0.3 * Math.sin(i + t * 2.2);
    ctx.beginPath();
    ctx.arc(w * u, h * y, i % 9 ? 0.8 : 1.6, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (!still) frame = requestAnimationFrame(animate);
}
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
