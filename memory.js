// Move a pet and best score between browsers with a card file.
const memory = q("#memory");
const memoryStatus = q("#memory-status");
const memoryFile = q("#memory-file");
const memoryRestore = q("#memory-restore");
const petChanges =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("pingo-v1")
    : null;
const bestKey = () => "pingoBest:" + account.saveKey;
const lookKey = () => "pingit:look:" + account.saveKey;
const previousKey = (key = account.saveKey) => "pingit:previous-save:" + key;
let currentCard = null,
  offered = null;
const settle = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
// Same database and version as Tamagotchi, which may not have run here yet.
async function withPets(mode, work) {
  const open = indexedDB.open("pingo-tamagotchi", 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore("pets");
    open.result.createObjectStore("events");
  };
  const db = await settle(open);
  try {
    const tx = db.transaction(["pets", "events"], mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? Error("Save failed"));
    });
    done.catch(() => {});
    let result;
    try {
      result = await work(tx.objectStore("pets"), tx.objectStore("events"));
    } catch (error) {
      try {
        tx.abort();
      } catch {}
      throw error;
    }
    await done;
    return result;
  } finally {
    db.close();
  }
}
// A nickname has no evolution of its own. It shows the form its card brought.
function carriedLook() {
  if (!account.verified)
    try {
      const { look, seal } = pingitCard.parse(localStorage.getItem(lookKey()));
      return { look, seal };
    } catch {}
  return { look: null, seal: null };
}
function carryForm(data) {
  const { look } = carriedLook();
  if (!look) return;
  const next = data.thresholds?.[forms.indexOf(look.stage) + 1];
  data.carried = { ...look, remaining: next ? next - look.total : 0 };
  data.genetics = look.genetics;
  data.traits = look.traits;
  data.origin = look.origin;
}
async function askCards(path, body) {
  const response = await fetch("/api/card/" + path, {
    method: "POST",
    headers: { "X-Pingit-Profile": account.saveKey },
    body,
  }).catch(() => null);
  if (response?.ok) return response.text();
  throw Error(
    response?.status === 422
      ? "This card cannot be opened. It was changed, or it comes from a Pingit with a different card key."
      : response?.status === 429
        ? "Too many cards at once. Try again in a few minutes."
        : "Could not reach Pingit. Try again.",
  );
}
const claims = (key) => IDBKeyRange.bound([key], [key, []]);
async function readCard(pets, events) {
  const key = account.saveKey;
  const [pet, ids] = await Promise.all([
    settle(pets.get(key)),
    settle(events.getAllKeys(claims(key))),
  ]);
  return pingitCard.make({
    owner: account.login,
    pet,
    events: ids.map((id) => id[1]),
    best: Math.floor(Number(localStorage.getItem(bestKey())) || 0),
    postcards: routes.map(({ id }) => id).filter(hasPostcard),
    ...carriedLook(),
  });
}
function previousCard() {
  try {
    return pingitCard.parse(localStorage.getItem(previousKey()));
  } catch {
    return null;
  }
}
const isEmpty = (card) => !card.pet && !card.best && !card.postcards.length;
// The replaced save is kept before anything changes. A failure to keep it
// cancels the load. An exact load also restores an empty slot or lower score.
// Online updates pass the save they expect to replace, in case it changed.
async function insertCard(card, { exact = false, expected = null } = {}) {
  const key = account.saveKey;
  await withPets("readwrite", async (pets, events) => {
    const replaced = await readCard(pets, events);
    if (expected === null)
      localStorage.setItem(previousKey(), JSON.stringify(replaced));
    else if (fingerprint(replaced) !== expected) throw Error("Save changed");
    if (!card.pet && !exact) return;
    events.delete(claims(key));
    if (card.pet) pets.put(card.pet, key);
    else pets.delete(key);
    for (const id of card.events) events.put(true, [key, id]);
  });
  const best = Number(localStorage.getItem(bestKey())) || 0;
  localStorage.setItem(
    bestKey(),
    exact ? card.best : Math.max(best, card.best),
  );
  // Verified postcards belong to the server and cannot come from a file.
  // Its evolution does too, so only a nickname takes on the card's form.
  if (!account.verified) {
    for (const { id } of routes)
      if (card.postcards.includes(id) && !hasPostcard(id))
        localStorage.setItem(cardKey(id), String(Date.now()));
    if (card.look && (card.pet || exact))
      localStorage.setItem(
        lookKey(),
        JSON.stringify({ ...card, pet: null, events: [], postcards: [] }),
      );
    else if (card.pet || exact) localStorage.removeItem(lookKey());
  }
  petChanges?.postMessage(key);
}
function memoryTile(title, card, mine = false) {
  const tile = document.createElement("article");
  tile.innerHTML =
    "<h3></h3><div aria-hidden='true'></div><strong></strong><p></p>";
  tile.querySelector("h3").textContent = title;
  tile.querySelector("div").innerHTML = !card.pet
    ? ""
    : card.look
      ? pinmonArt.svg(
          forms.indexOf(card.look.stage),
          card.look.genetics,
          card.look.traits,
        )
      : mine
        ? poseArt(currentStage)
        : pinmonArt.svg(0);
  const { pet, best } = card;
  tile.querySelector("strong").textContent = pet
    ? "pinmon · Lv " + (1 + Math.floor(pet.xp / 5))
    : "No pet yet";
  const form = card.look?.stage ?? (mine ? forms[currentStage] : null);
  tile.querySelector("p").textContent = [
    ...(pet && form ? [form + " form"] : []),
    ...(pet
      ? [
          pet.food + " snacks · " + pet.points + " skill pts",
          "Skills learned · " + pet.skills.length,
          "Last cared for " + new Date(pet.at).toLocaleString(),
        ]
      : []),
    "Skyrunner best · " + best + " m",
  ].join("\n");
  return tile;
}
function showMemory(text = "") {
  offered = null;
  memoryStatus.textContent = text;
  q("#memory-cards").replaceChildren(
    ...(currentCard ? [memoryTile("This browser", currentCard, true)] : []),
  );
  q("#memory-main").hidden = false;
  q("#memory-choice").hidden = true;
  q("#memory-save").disabled = !currentCard || isEmpty(currentCard);
  memoryRestore.hidden = !previousCard();
  showOnline();
}
async function refreshMemory(text) {
  const owner = account;
  let card = null;
  try {
    await loadRoutes().catch(() => {});
    card = await withPets("readonly", readCard);
  } catch {
    text = "This browser's save could not be read. Check browser storage.";
  }
  if (owner !== account || !memory.open) return;
  currentCard = card;
  showMemory(text);
}
async function openMemory() {
  currentCard = null;
  showMemory("Reading…");
  memory.showModal();
  await refreshMemory();
  if (conflict && currentCard) offerOnline();
  else q("#memory-save:enabled, #memory-load")?.focus();
}
// Shows a question with two answers. Going back changes nothing.
function ask(cards, text, [keepLabel, keep], [useLabel, use]) {
  offered = { keep, use };
  q("#memory-cards").replaceChildren(
    memoryTile("This browser", currentCard, true),
    ...cards,
  );
  memoryStatus.textContent = text;
  q("#memory-keep").textContent = keepLabel;
  q("#memory-use").textContent = useLabel;
  q("#memory-main").hidden = true;
  q("#memory-choice").hidden = false;
  q("#memory-keep").focus();
}
const cancelChoice = () => {
  showMemory("Nothing changed.");
  q("#memory-load").focus();
};
function offerCard(card, restoring) {
  ask(
    [
      memoryTile(
        restoring ? "Previous save" : "Card from @" + card.owner,
        card,
        restoring && account.verified,
      ),
    ],
    restoring
      ? "Go back to the save you replaced? The current one is kept, so you can switch again."
      : (card.pet
          ? "Replace this browser's pet with the one on the card? "
          : "This card has no pet, so yours stays. ") +
          "The higher Skyrunner score is kept, and you can undo this." +
          (account.verified ? " Your own evolution does not change." : ""),
    ["Keep current", cancelChoice],
    [
      "Use this one",
      async () => {
        await insertCard(card, { exact: restoring });
        await syncOnline();
        return restoring ? "Previous save restored." : "Card loaded.";
      },
    ],
  );
}
q("#memory-save").onclick = async () => {
  await refreshMemory();
  if (!currentCard) return;
  let sealed;
  try {
    sealed = await askCards("seal", JSON.stringify(currentCard));
  } catch (error) {
    memoryStatus.textContent = error.message;
    return;
  }
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([sealed], { type: "application/octet-stream" }),
  );
  link.href = url;
  link.download =
    "pingit-" +
    currentCard.owner +
    "-" +
    new Date().toISOString().slice(0, 10) +
    ".pingit";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  memoryStatus.textContent =
    "Card saved to your downloads. Load it in another browser or Pingit.";
  q("#memory-save").focus();
};
q("#memory-load").onclick = () => {
  // Browsers open the file picker only after a key, click or tap.
  if (navigator.userActivation && !navigator.userActivation.isActive) {
    memoryStatus.textContent =
      "Choosing a file needs a keyboard, mouse or touch.";
    return;
  }
  memoryFile.click();
};
memoryFile.onchange = async () => {
  const [file] = memoryFile.files;
  if (!file) return;
  // Choosing the same file again must count as a change.
  memoryFile.value = "";
  const owner = account;
  try {
    if (file.size > pingitCard.maxBytes)
      throw Error("This is not a Pingit memory card.");
    const card = pingitCard.parse(await askCards("open", await file.text()));
    await refreshMemory();
    if (owner !== account || !memory.open || !currentCard) return;
    if (isEmpty(card)) throw Error("This card is empty.");
    offerCard(card, false);
  } catch (error) {
    showMemory(error.message);
  }
};
memoryRestore.onclick = async () => {
  await refreshMemory();
  const card = previousCard();
  if (card && currentCard) offerCard(card, true);
};
async function answer(action) {
  const buttons = [q("#memory-keep"), q("#memory-use")];
  for (const button of buttons) button.disabled = true;
  let text;
  try {
    text = await action();
  } catch {
    text = "That did not work. Your save is unchanged. Try again.";
  }
  for (const button of buttons) button.disabled = false;
  if (text === undefined) return;
  await loadSync();
  await refreshMemory(text);
  refresh();
  q("#memory-save:enabled, #memory-load")?.focus();
}
q("#memory-keep").onclick = () => answer(offered.keep);
q("#memory-use").onclick = () => answer(offered.use);
q("#close-memory").onclick = () => memory.close();
memory.onclose = () => {
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
function memoryInput(x, y, confirm, back) {
  const buttons = [...memory.querySelectorAll("button:enabled")].filter(
    (button) => button.getClientRects().length,
  );
  const index = buttons.indexOf(document.activeElement);
  if (back) offered ? cancelChoice() : memory.close();
  else if (confirm) buttons[index]?.click();
  else if (x || y)
    buttons[(index + (x || y) + buttons.length) % buttons.length].focus();
}
memory.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  memoryInput(...arrows[e.key]);
};
