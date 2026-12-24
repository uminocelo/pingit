const removal = q("#removal");
const removalConfirm = q("#removal-confirm");
const removalLocal = q("#removal-local");
const removalAction = q("#removal-action");
const removalStatus = q("#removal-status");
let removed = false;
function openRemoval() {
  if (!account?.verified)
    return details(
      "Delete account",
      "Nickname previews have no account. Their server data is removed automatically after a period without sign-ins.",
    );
  removalConfirm.checked = removalLocal.checked = false;
  removalAction.disabled = true;
  removalStatus.textContent = "";
  q("#removal-owner").textContent = "@" + account.login;
  removal.showModal();
}
// Only this identity's entries. Standalone and other profiles stay intact.
async function clearLocalSaves(key) {
  for (const name of [
    ...routes.map(({ id }) => cardKey(id)),
    pinKey(),
    "pingoBest:" + key,
    previousKey(key),
    onlineKey(key),
  ])
    localStorage.removeItem(name);
  await new Promise((resolve, reject) => {
    const open = indexedDB.open("pingo-tamagotchi");
    let missing = false;
    open.onupgradeneeded = () => {
      missing = true;
      open.transaction.abort();
    };
    open.onerror = () => (missing ? resolve() : reject(open.error));
    open.onblocked = reject;
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(["pets", "events"], "readwrite");
        tx.objectStore("pets").delete(key);
        tx.objectStore("events").delete(IDBKeyRange.bound([key], [key, []]));
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
removalConfirm.onchange = () => {
  removalAction.disabled = !removalConfirm.checked;
};
removalAction.onclick = async () => {
  removalAction.disabled = true;
  removalStatus.textContent = "Deleting…";
  const key = account.saveKey;
  try {
    const response = await fetch("/api/account", {
      method: "DELETE",
      headers: { "X-Pingit-Profile": key },
    });
    if (!response.ok) throw Error();
  } catch {
    removalAction.disabled = !removalConfirm.checked;
    removalStatus.textContent =
      "Could not confirm deletion. Reload to check your account.";
    return;
  }
  removed = true;
  clearTimeout(syncTimer);
  try {
    if (removalLocal.checked) await clearLocalSaves(key);
  } catch {
    removalStatus.textContent =
      "Account deleted, but this browser's saves could not be cleared. Clear this site's data in your browser settings.";
    return;
  }
  removal.close();
};
q("#dismiss-removal").onclick = () => removal.close();
removal.onclose = () => {
  if (removed) {
    changes?.postMessage(null);
    return clearSession();
  }
  if (active) q("section [aria-current=true]").focus({ preventScroll: true });
};
function removalInput(x, y, confirm, back) {
  const controls = [...removal.querySelectorAll("button:enabled,input")];
  const index = controls.indexOf(document.activeElement);
  if (back) removal.close();
  else if (confirm) controls[index]?.click();
  else if (x || y)
    controls[(index + (x || y) + controls.length) % controls.length].focus();
}
removal.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  removalInput(...arrows[e.key]);
};
