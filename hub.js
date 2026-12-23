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
      "Profile best · " +
      (Number(localStorage["pingoBest:" + account.saveKey]) || 0) +
      " m";
    const key = account.saveKey;
    const open = indexedDB.open("pingo-tamagotchi");
    // Leave database creation and migrations to Tamagotchi.
    let fresh = false;
    open.onupgradeneeded = () => {
      fresh = true;
      open.transaction.abort();
    };
    const show = (pet) =>
      display("@" + account.login, pet || hatch(Date.now()));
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
function shareAppearance() {
  const game = document.querySelector("iframe")?.contentWindow;
  if (!game?.pingitProfile) return;
  if (game.pingitProfile.saveKey !== account.saveKey) return clearSession();
  // Render in the hub. The games only need the artwork and its foot anchor.
  const svg = poseArt(currentStage).replace(
    "<svg ",
    '<svg width="48" height="48" ',
  );
  game.setPinmon?.({
    version: 1,
    stage: forms[currentStage],
    image: "data:image/svg+xml," + encodeURIComponent(svg),
    feet: 42,
    echo: still()
      ? 0
      : (snapshot?.traits?.paradigms?.["concurrent computing"] ?? 0),
    ripple: still()
      ? 0
      : (snapshot?.traits?.paradigms?.["functional programming"] ?? 0),
  });
}
function clearSession() {
  document.querySelector("iframe")?.remove();
  account = null;
  history.replaceState(null, "", "/");
  location.reload();
}
function route() {
  const game = location.hash.slice(1);
  const playing = ["tamagotchi", "skyrunner"].includes(game);
  const returning = !!document.querySelector("iframe");
  toggleHome(!playing);
  document.querySelector("main").hidden = playing;
  el("game").hidden = !playing;
  document.querySelector("iframe")?.remove();
  if (!playing) {
    refresh();
    if (returning)
      q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
    return;
  }
  if (publication.open) publication.close();
  if (removal.open) removal.close();
  if (badges.open) badges.close();
  if (world.open) world.close();
  if (journal.open) journal.close();
  if (evolution.open) evolution.close("defer");
  const frame = document.createElement("iframe");
  frame.title = "Pingit " + game;
  frame.src = "pingo-" + game + "/index.html";
  frame.onload = () => {
    frame.contentWindow.focus();
    shareAppearance();
    if (game === "skyrunner") offerRoute(frame);
  };
  el("game").append(frame);
}
window.onhashchange = () => {
  if (account) route();
};
const changes =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("pingit-session")
    : null;
async function recheck() {
  if (!account) return;
  try {
    const response = await fetch("/api/session");
    if (!response.ok) return;
    const { user } = await response.json();
    if (user?.saveKey !== account.saveKey || user.login !== account.login)
      return clearSession();
    if (el("game").hidden) refresh();
  } catch {}
}
if (changes) changes.onmessage = recheck;
window.onfocus = recheck;
window.onpageshow = (e) => {
  if (e.persisted) recheck();
};

identify();

async function logout() {
  try {
    const response = await fetch("/auth/logout", { method: "POST" });
    if (!response.ok) throw Error();
    changes?.postMessage(null);
    clearSession();
  } catch {
    details("Sign out failed", "Please try again.");
  }
}

async function identify() {
  try {
    const response = await fetch("/api/session");
    if (!response.ok) throw Error();
    const data = await response.json();
    account = data.user;
    if (!account) return location.replace("/");
    accountLabel =
      "Sign out @" +
      account.login +
      (account.verified ? " · GitHub" : " · nickname");
    changes?.postMessage(account.saveKey);
    loadSync("ensure");
    render();
    route();
  } catch {
    document.body.textContent =
      "Unable to load your profile. Enable browser storage and reload.";
  }
}

let snapshot,
  syncTimer,
  syncRequest = 0;
const refreshButton = document.createElement("button");
refreshButton.textContent = "Refresh now";
refreshButton.onclick = () => loadSync("manual");
const busyStates = ["queued", "syncing", "waiting"];
function showSync() {
  const { state, preview, synced, retryAt, refreshAt, stale, failure } =
    snapshot;
  const labels = {
    unavailable: "Sync unavailable",
    empty: "No snapshot yet",
    queued: "Queued",
    syncing: "Syncing GitHub…",
    waiting: failure === "incomplete" ? "Retry scheduled" : "GitHub rate limit",
    failed: "Sync failed",
    busy: "Preview queue is full. Try again later",
    ready: stale ? "Update due" : "Up to date",
    offline: "Could not reach Pingit",
  };
  const progress = snapshot.earned ?? preview;
  syncLabel = progress
    ? progress.stage +
      " · " +
      progress.total +
      " XP" +
      (state === "ready" && !stale ? "" : " · " + labels[state])
    : labels[state];
  render();
  renderBadges();
  if (journal.open) renderJournal(labels[state]);
  if (!refreshButton.isConnected) return;
  const lines = [labels[state]];
  if (preview) {
    const { xp } = preview;
    lines.push(
      progress.stage +
        " · " +
        progress.total +
        " XP" +
        (stale ? " (last complete)" : ""),
    );
    if (snapshot.earned) {
      const { remaining, nextStage } = snapshot.earned;
      lines.push(
        nextStage ? remaining + " XP to " + nextStage : "Final stage reached",
      );
      if (progress.total !== preview.total)
        lines.push("Current GitHub total · " + preview.total + " XP");
    } else if (snapshot.verified === false)
      lines.push("Nickname preview · progress is not earned");
    lines.push(
      "Repositories " +
        xp.repositories +
        " · Stars " +
        xp.stars +
        " · Commits " +
        xp.commits +
        " · Languages " +
        xp.languages +
        " · Bonuses " +
        (xp.pages + xp.profile),
    );
    lines.push("Last sync " + new Date(synced).toLocaleString());
  } else if (state !== "unavailable") lines.push("XP pending");
  if (state === "unavailable")
    lines.push("Configure the server’s GitHub data token to enable sync.");
  if (retryAt && state === "waiting")
    lines.push("Retry after " + new Date(retryAt).toLocaleTimeString());
  else if (refreshAt > Date.now() && !busyStates.includes(state))
    lines.push(
      "Refresh available at " + new Date(refreshAt).toLocaleTimeString(),
    );
  q("dialog p").textContent = lines.join("\n\n");
  refreshButton.disabled =
    busyStates.includes(state) ||
    state === "unavailable" ||
    refreshAt > Date.now();
}
function openSync() {
  details("Evolution sync", "Checking GitHub sync…");
  modal.querySelector("button").before(refreshButton);
  modal.addEventListener("close", () => refreshButton.remove(), { once: true });
  if (snapshot) showSync();
  loadSync();
}
async function loadSync(action = "status") {
  clearTimeout(syncTimer);
  const current = ++syncRequest;
  refreshButton.disabled = true;
  journalRefresh.disabled = true;
  try {
    const res = await fetch(
      action === "manual"
        ? "/api/pinmon/refresh"
        : action === "ensure"
          ? "/api/evolution"
          : "/api/pinmon",
      { method: action === "status" ? "GET" : "POST" },
    );
    if (res.status === 401) return clearSession();
    if (!res.ok) throw Error();
    const data = await res.json();
    if (current !== syncRequest) return;
    if (action === "ensure") return loadSync();
    snapshot = data;
    updateAvatar(Math.max(0, forms.indexOf(snapshot.earned?.stage)));
    shareAppearance();
    checkReveal();
  } catch {
    if (current !== syncRequest) return;
    snapshot = { ...snapshot, state: "offline", stale: true };
  }
  showSync();
  const poll =
    busyStates.includes(snapshot.state) || snapshot.state === "offline";
  const delay = poll
    ? 3000
    : refreshButton.isConnected || journal.open
      ? 15000
      : 60000;
  const unlock = snapshot.refreshAt - Date.now();
  syncTimer = setTimeout(
    () => loadSync(),
    unlock > 0 ? Math.min(delay, unlock + 100) : delay,
  );
}
updateAvatar(0);

const cardKey = () => "pingit:first-route:" + account.saveKey;
function hasPostcard() {
  if (!account) return false;
  if (account.verified)
    return snapshot?.unlocks?.some((x) => x.reward === "first-route");
  try {
    return !!localStorage.getItem(cardKey());
  } catch {
    return false;
  }
}
async function offerRoute(frame) {
  const owner = account;
  try {
    const response = await fetch("/api/atlas");
    if (!response.ok) return;
    const route = await response.json();
    if (!frame.isConnected || owner !== account) return;
    frame.contentWindow.setRoute(route, async (answers) => {
      if (owner !== account || !frame.isConnected) throw Error();
      const repeat = hasPostcard();
      if (!owner.verified) {
        if (!repeat) localStorage.setItem(cardKey(), String(Date.now()));
        return repeat;
      }
      const query = new URLSearchParams(
        answers.map((answer) => ["answer", answer]),
      );
      const result = await fetch("/api/atlas/postcard?" + query, {
        method: "POST",
        headers: { "X-Pingit-Profile": owner.saveKey },
        keepalive: true,
      });
      if (!result.ok) throw Error();
      await loadSync();
      return result.status === 204;
    });
  } catch {
    /* The standard climb still works without the atlas. */
  }
}
function openPostcard() {
  if (!hasPostcard())
    return details(
      "Postcards",
      "Choose Three skies in Skyrunner and solve all three island puzzles to collect your first postcard.",
    );
  details(
    "Three skies",
    "Erlang  →  Elixir  →  Gleam\n" +
      (account.verified
        ? "Saved to your Pingit account"
        : "Saved on this browser"),
  );
  const print = document.createElement("div");
  print.className = "postcard";
  print.innerHTML =
    "<span>PINGIT AIR MAIL</span><strong>Three skies</strong><i>✦</i>" +
    poseArt(currentStage);
  modal.querySelector("p").before(print);
  modal.addEventListener("close", () => print.remove(), { once: true });
}
