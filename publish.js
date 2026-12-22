const publication = q("#publication");
const shareStatus = q("#share-status");
const shareAction = q("#share-action");
const shareHandle = q("#share-handle");
const shareXP = q("#share-xp");
const sharePreview = q("#share-preview");
let shareRevision = 0,
  previewRevision = 0,
  publishedURL;
function shareFields() {
  return [
    "pinmon",
    ...(shareHandle.checked ? ["handle"] : []),
    ...(shareXP.checked ? ["xp"] : []),
  ];
}
function shareHeaders() {
  return { "X-Pingit-Profile": account.saveKey };
}
function clearPreview() {
  if (sharePreview.src) URL.revokeObjectURL(sharePreview.src);
  sharePreview.removeAttribute("src");
  sharePreview.hidden = true;
}
async function previewCard() {
  const revision = ++previewRevision;
  clearPreview();
  shareAction.disabled = !publishedURL;
  shareStatus.textContent = "Loading preview…";
  try {
    const response = await fetch(
      "/api/sharing?preview&" + shareFields().join("&"),
      { headers: shareHeaders() },
    );
    if (!response.ok) throw Error();
    const blob = await response.blob();
    if (revision !== previewRevision) return;
    sharePreview.src = URL.createObjectURL(blob);
    await sharePreview.decode();
    if (revision !== previewRevision) return;
    sharePreview.hidden = false;
    shareAction.disabled = false;
    shareStatus.textContent = "";
  } catch {
    if (revision !== previewRevision) return;
    shareStatus.textContent = "Could not load the preview.";
    q("#retry-share").hidden = false;
  }
}
async function loadSharing(method = "GET") {
  const revision = ++shareRevision;
  ++previewRevision;
  clearPreview();
  q("#retry-share").hidden = true;
  q("#share-content").hidden = true;
  shareStatus.textContent =
    method === "GET" ? "Checking sharing settings…" : "Saving…";
  try {
    const headers = shareHeaders();
    if (method === "POST") headers["X-Pingit-Fields"] = shareFields().join(",");
    if (method === "DELETE")
      headers["X-Pingit-Publication"] = publishedURL.split("/").at(-1);
    const response = await fetch("/api/sharing", { method, headers });
    if (!response.ok) throw Error();
    const settings = await response.json();
    if (revision !== shareRevision) return;
    publishedURL = settings.url;
    const live = !!publishedURL;
    shareHandle.checked = !!settings.handle;
    shareXP.checked = !!settings.xp;
    q("#share-fields").hidden = live;
    q("#share-links").hidden = !live;
    q("#share-local").hidden =
      (live ? new URL(publishedURL) : location).protocol === "https:";
    q("#share-info").textContent = live
      ? "Public · Anyone with the link can see this live card. Stop sharing to invalidate both links and change fields. External copies may remain."
      : "Private · Publishing shares your pinmon and stage with anyone who has the link. The card updates as you evolve.";
    shareAction.textContent = live
      ? "Stop sharing"
      : "Publish profile and card";
    shareAction.classList.toggle("live", live);
    q("#visit-share").href = publishedURL || "";
    q("#share-url").value = publishedURL || "";
    q("#share-code").value = live
      ? "[![My pinmon](" + publishedURL + "/card.svg)](" + publishedURL + ")"
      : "";
    q("#share-content").hidden = false;
    await previewCard();
  } catch {
    if (revision !== shareRevision) return;
    shareStatus.textContent =
      "Could not confirm sharing settings. Reload to check whether your profile is public.";
    q("#retry-share").hidden = false;
  }
}
function openPublication() {
  if (!account?.verified)
    return details(
      "Public profile",
      "Sign in with GitHub to share your own pinmon. Nickname previews are private.",
    );
  publication.showModal();
  publication.scrollTop = 0;
  loadSharing();
}
shareHandle.onchange = shareXP.onchange = previewCard;
shareAction.onclick = () => loadSharing(publishedURL ? "DELETE" : "POST");
q("#retry-share").onclick = () => loadSharing();
q("#dismiss-share").onclick = () => publication.close();
for (const id of ["url", "code"]) {
  q("#copy-" + id).onclick = async () => {
    const input = q("#share-" + id);
    try {
      await navigator.clipboard.writeText(input.value);
      shareStatus.textContent =
        id === "url" ? "Profile link copied." : "Markdown copied.";
    } catch {
      input.select();
      shareStatus.textContent = "Selected for manual copying.";
    }
  };
}
publication.onclose = () => {
  ++shareRevision;
  ++previewRevision;
  clearPreview();
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
function publishInput(x, y, confirm, back) {
  const controls = [
    ...publication.querySelectorAll("button:enabled,a,input[type=checkbox]"),
  ].filter((item) => item.getClientRects().length);
  const index = controls.indexOf(document.activeElement);
  if (back) publication.close();
  else if (confirm) controls[index]?.click();
  else if (x || y)
    controls[(index + (x || y) + controls.length) % controls.length]?.focus();
}
publication.onkeydown = (e) => {
  if (!arrows[e.key] || e.target.readOnly) return;
  e.preventDefault();
  publishInput(...arrows[e.key]);
};
