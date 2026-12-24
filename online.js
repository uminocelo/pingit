// Optional online saves for GitHub accounts. The browser keeps its own copy,
// so games work offline and changes upload later. A revision from the server
// and a fingerprint of the last shared save tell who changed what.
const onlineButton = q("#memory-online");
const onlineKey = (key = account.saveKey) => "pingit:online:" + key;
let onlineState = "off", // off, on, conflict or offline
  conflict = null,
  prompted = false,
  syncing = null,
  syncAgain = false;
function readOnline() {
  try {
    return JSON.parse(localStorage.getItem(onlineKey()));
  } catch {
    return null;
  }
}
const writeOnline = ({ revision, savedAt, best }, print) =>
  localStorage.setItem(
    onlineKey(),
    JSON.stringify({ revision, savedAt, best, print }),
  );
// A pet nobody has cared for yet can be replaced without asking.
function fingerprint({ pet, events }) {
  const untouched =
    !pet ||
    (!pet.xp && !pet.points && !pet.synced && pet.food <= 3 && !events.length);
  return untouched ? "new" : JSON.stringify([pet, events.length]);
}
const askSaves = (method, revision = "", body) =>
  fetch("/api/save?revision=" + encodeURIComponent(revision), {
    method,
    headers: { "X-Pingit-Profile": account.saveKey },
    body,
    // Lets a small upload finish while the page closes.
    keepalive: !!body && body.length < 60000,
  });
const readLocal = () => withPets("readonly", readCard);
async function upload(local, revision) {
  const response = await askSaves("PUT", revision, JSON.stringify(local));
  if (response.status === 412) return false;
  if (!response.ok) throw Error();
  writeOnline(await response.json(), fingerprint(local));
  return true;
}
// Tabs of one browser share the same save, so they take turns.
const exclusively = (work) =>
  navigator.locks
    ? navigator.locks.request("pingit-online:" + account.saveKey, work)
    : work();
async function exchange() {
  const owner = account;
  let known = readOnline();
  const local = await readLocal();
  const print = fingerprint(local);
  // A browser that lost its pet must fetch it, never upload the empty slot.
  if (print === "new" && known?.print && known.print !== "new") known = null;
  const response = await askSaves("GET", known?.revision);
  if (!response.ok) throw Error();
  const remote = response.status === 200 ? await response.json() : undefined;
  if (owner !== account) return onlineState;
  if (remote === null) {
    localStorage.removeItem(onlineKey());
    return "off";
  }
  let changed = known ? print !== known.print : print !== "new";
  let best = known?.best ?? 0;
  if (remote) {
    const save = pingitCard.parse(JSON.stringify(remote.save));
    const theirs = fingerprint(save);
    if (theirs === "new") changed = print !== "new";
    else if (theirs === print) changed = false;
    else {
      // An older save than last time means the server was restored.
      if (changed || (known && remote.savedAt < known.savedAt)) {
        conflict = { ...remote, save };
        return "conflict";
      }
      await insertCard(save, { expected: print });
    }
    best = save.best;
    writeOnline({ ...remote, best }, theirs);
  }
  if (best > local.best) localStorage.setItem(bestKey(), best);
  // Another device may have saved in between. Then compare again.
  if (
    (changed || local.best > best) &&
    !(await upload(await readLocal(), readOnline().revision))
  )
    return exchange();
  return "on";
}
async function syncOnline() {
  if (!account?.verified) return;
  if (syncing) {
    syncAgain = true;
    return syncing;
  }
  const owner = account;
  syncing = (async () => {
    do {
      syncAgain = false;
      conflict = null;
      try {
        onlineState = await exclusively(exchange);
      } catch {
        if (onlineState !== "off" || readOnline()) onlineState = "offline";
      }
    } while (syncAgain && owner === account);
  })();
  await syncing;
  syncing = null;
  if (owner !== account) return;
  render();
  if (!conflict) prompted = false;
  if (memory.open && !offered && currentCard)
    await refreshMemory(memoryStatus.textContent);
  if (active) refresh();
  if (conflict && !prompted && canReveal()) {
    prompted = true;
    openMemory();
  }
}
function onlineSummary() {
  if (!account?.verified || onlineState === "off")
    return "Move your pet to another browser";
  if (onlineState === "conflict") return "Two saves found. Choose one";
  return onlineState === "offline"
    ? "Online save · Will retry"
    : "Online save · Up to date";
}
function showOnline() {
  onlineButton.hidden = !account?.verified;
  onlineButton.textContent =
    onlineState === "conflict"
      ? "Choose online save"
      : "Online save · " + (onlineState === "off" ? "Off" : "On");
}
function offerOnline() {
  const found = conflict;
  const local = fingerprint(currentCard);
  ask(
    [memoryTile("Online save", found.save, true)],
    "Your pet changed in two places. Which one do you want to keep? The other becomes your previous save on this browser. The higher Skyrunner score is kept.",
    [
      "Keep this browser",
      async () => {
        await exclusively(() => {
          localStorage.setItem(previousKey(), JSON.stringify(found.save));
          writeOnline({ ...found, best: found.save.best }, "");
        });
        await syncOnline();
        return conflict
          ? "The online save changed again. Choose once more."
          : "This browser's save is now online.";
      },
    ],
    [
      "Use online save",
      async () => {
        await exclusively(async () => {
          if (fingerprint(await readLocal()) !== local) throw Error();
          await insertCard(found.save);
          writeOnline(
            { ...found, best: found.save.best },
            fingerprint(found.save),
          );
        });
        await syncOnline();
        return "Online save loaded.";
      },
    ],
  );
}
onlineButton.onclick = async () => {
  await refreshMemory();
  if (!currentCard) return;
  if (conflict) return offerOnline();
  if (onlineState === "off")
    return ask(
      [],
      "Keep your pet, claimed events and Skyrunner best on this Pingit? They will follow your GitHub account to other browsers. The person who runs this Pingit can see them. You can turn this off at any time.",
      ["Not now", cancelChoice],
      [
        "Turn on",
        async () => {
          await exclusively(async () => upload(await readLocal(), ""));
          await syncOnline();
          return conflict
            ? "Another browser already saved online. Choose which save to keep."
            : "Online save is on.";
        },
      ],
    );
  ask(
    [],
    "Turn off online saves and delete the online copy? Each browser keeps the save it has now.",
    ["Keep it on", cancelChoice],
    [
      "Turn off",
      async () => {
        await exclusively(async () => {
          const response = await askSaves("DELETE");
          if (!response.ok) throw Error();
          localStorage.removeItem(onlineKey());
        });
        await syncOnline();
        return "Online save is off. This browser keeps its save.";
      },
    ],
  );
};
// Tamagotchi announces each change. Wait briefly to group quick actions.
let petTimer;
petChanges?.addEventListener("message", () => {
  clearTimeout(petTimer);
  petTimer = setTimeout(syncOnline, 1500);
});
document.addEventListener("visibilitychange", () => syncOnline());
setInterval(() => {
  if (!document.hidden) syncOnline();
}, 60000);
