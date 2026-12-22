const el = (id) => document.getElementById(id);
let revision = 0;
function refresh() {
  const current = ++revision;
  function display(name, pet) {
    if (current !== revision) return;
    el("profile").textContent = name;
    el("level").textContent = "pinmon · Lv " + (1 + Math.floor(pet.xp / 5));
    el("xp").textContent = (pet.xp % 5) + " / 5 XP to next level";
    document.querySelector("progress").value = pet.xp % 5;
    el("inventory").textContent =
      pet.food + " snacks · " + pet.points + " skill pts";
    updatePet(pet);
  }
  function unavailable() {
    if (current !== revision) return;
    el("profile").textContent = "Save unavailable";
    updatePet(null);
    el("level").textContent = "pinmon";
    el("xp").textContent = el("inventory").textContent = "";
    document.querySelector("progress").value = 0;
  }
  el("record").textContent = "Record unavailable";
  try {
    el("record").textContent =
      "Device best · " + (Number(localStorage.pingoBest) || 0) + " m";
    const key = localStorage.pingoProfile || "";
    const open = indexedDB.open("pingo-tamagotchi");
    // Leave database creation and migrations to Tamagotchi.
    let fresh = false;
    open.onupgradeneeded = () => {
      fresh = true;
      open.transaction.abort();
    };
    const show = (pet) =>
      display(key ? "@" + key : "Guest", pet || hatch(Date.now()));
    open.onerror = () => (fresh ? show() : unavailable());
    open.onblocked = unavailable;
    open.onsuccess = () => {
      const db = open.result;
      try {
        const read = db.transaction("pets").objectStore("pets").get(key);
        read.onsuccess = () => show(read.result);
        read.onerror = unavailable;
      } catch {
        unavailable();
      } finally {
        db.close();
      }
    };
  } catch {
    unavailable();
  }
}
function route() {
  const game = location.hash.slice(1);
  const playing = ["tamagotchi", "skyrunner"].includes(game);
  toggleHome(!playing);
  document.querySelector("main").hidden = playing;
  el("game").hidden = !playing;
  document.querySelector("iframe")?.remove();
  if (!playing) return refresh();
  const frame = document.createElement("iframe");
  frame.title = "Pingit " + game;
  frame.src = "pingo-" + game + "/index.html";
  frame.onload = () => frame.contentWindow.focus();
  el("game").append(frame);
}
window.onhashchange = route;
window.onfocus = () => {
  if (el("game").hidden) refresh();
};
identify().finally(route);

async function logout() {
  try {
    const response = await fetch("/auth/logout", { method: "POST" });
    if (!response.ok) throw Error();
    try {
      localStorage.removeItem("pingoProfile");
      sessionStorage.guest = "1";
    } catch {}
    location.replace("/");
  } catch {
    details("Sign out failed", "Please try again.");
  }
}
async function identify() {
  try {
    const response = await fetch("/api/session");
    if (!response.ok) return;
    const data = await response.json();
    if (!data.enabled) return;
    account = data.user;
    accountLabel = account
      ? "Sign out @" + account.login
      : "Sign in with GitHub";
    render();
    if (account) {
      try {
        localStorage.pingoProfile = account.login.toLowerCase();
        sessionStorage.removeItem("guest");
      } catch {}
      return;
    }
    const failed = location.search === "?login=failed";
    if (failed) history.replaceState(null, "", "/");
    if (location.hash || (!failed && sessionStorage.guest)) return;
    details(
      "Welcome to Pingit",
      failed
        ? "GitHub sign-in failed. Try again or play as a guest."
        : "Sign in to select your GitHub pet. Progress stays in this browser.",
    );
    const guest = modal.querySelector("button");
    guest.textContent = "Continue as guest";
    const login = document.createElement("button");
    login.textContent = accountLabel;
    login.onclick = accountAction;
    guest.before(login);
    login.focus();
    modal.addEventListener(
      "close",
      () => {
        login.remove();
        guest.textContent = "Back";
        try {
          sessionStorage.guest = "1";
        } catch {}
      },
      { once: true },
    );
  } catch {}
}
