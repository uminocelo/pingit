const badges = q("#badges");
const medals = [
  [
    "pages",
    "Home port",
    "Own a public username.github.io repository.",
    "#65e6d7",
    "M3 11h3V8h3V5h2V3h2v2h2v3h3v3h3v2h-3v7h-4v-5h-4v5H6v-7H3z",
  ],
  [
    "readme",
    "Open book",
    "Add a nonempty README.md to the root of your public username/username repository.",
    "#98caff",
    "M3 5h6v1h2v14H9v-2H3zM21 5h-6v1h-2v14h2v-2h6z",
  ],
  [
    "stars-100",
    "Starlight",
    "Earn 100 stars across your public repositories.",
    "#ffdb86",
    "M10 3h4v5h7v4h-3v3h-2v6h-3v-2h-2v2H8v-6H6v-3H3V8h7z",
  ],
  [
    "stars-1000",
    "Constellation",
    "Earn 1,000 stars across your public repositories.",
    "#ff9f80",
    "M8 5h3v5h5v3h-5v6H8v-6H3v-3h5zM17 2h2v3h3v2h-3v3h-2V7h-3V5h3zM17 15h2v2h2v2h-2v2h-2v-2h-2v-2h2z",
  ],
  [
    "languages-10",
    "Polyglot",
    "Use 10 distinct programming languages in public repositories.",
    "#cfadff",
    "M7 5h3v4H7v2H5v2h2v2h3v4H7v-2H5v-2H3V9h2V7h2zM17 5h-3v4h3v2h2v2h-2v2h-3v4h3v-2h2v-2h2V9h-2V7h-2z",
  ],
  [
    "commits-1000",
    "Long haul",
    "Reach 1,000 lifetime public commit contributions.",
    "#ffadda",
    "M2 10h4V7h3V5h6v2h3v3h4v4h-4v3h-3v2H9v-2H6v-3H2zM9 9v6h6V9z",
  ],
];
function badgeAward(id) {
  return snapshot?.unlocks?.find((unlock) => unlock.reward === id);
}
function badgeSummary() {
  if (!account?.verified) return "Preview · Sign in with GitHub to earn badges";
  return (
    medals.filter(([id]) => badgeAward(id)).length +
    " of " +
    medals.length +
    " badges earned"
  );
}
function insignia([, name, , color, path]) {
  // Only fixed palette and path constants enter this SVG.
  const icon = document.createElement("span");
  icon.className = "insignia";
  icon.style.color = color;
  icon.innerHTML =
    '<svg viewBox="0 0 32 36" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" d="M6 22h20v13h-4v-2h-4v-2h-4v2h-4v2H6zM8 1h16v3h5v5h2v12h-2v5h-5v3H8v-3H3v-5H1V9h2V4h5z"/><path fill="#212042" d="M9 4h14v3h3v3h2v10h-2v3h-3v3H9v-3H6v-3H4V10h2V7h3z"/><path transform="translate(4 3)" fill-rule="evenodd" fill="currentColor" d="' +
    path +
    '"/></svg>';
  icon.title = name;
  return icon;
}
const pinKey = () => "pingit:badge:" + account.saveKey;
let selectedBadge;
function renderBadges() {
  const pin = q("#pin");
  if (selectedBadge === undefined && account) {
    try {
      selectedBadge = localStorage.getItem(pinKey());
    } catch {
      selectedBadge = null;
    }
  }
  const chosen = medals.find(([id]) => id === selectedBadge && badgeAward(id));
  pin.hidden = !chosen;
  pin.replaceChildren(...(chosen ? [insignia(chosen)] : []));
  if (!badges.open) return;
  let message = badgeSummary();
  if (account.verified)
    message += snapshot?.preview
      ? " · Choose an earned badge to wear. Forks don’t count."
      : " · Waiting for a complete sync.";
  q("#badge-status").textContent = message;
  const rows = q("#medals");
  const previous = document.activeElement?.dataset.badge;
  rows.replaceChildren();
  for (const medal of medals) {
    const [id, name, description] = medal;
    const award = badgeAward(id);
    const row = element("button", "");
    row.dataset.badge = id;
    row.setAttribute("aria-disabled", String(!award));
    row.setAttribute("aria-pressed", String(!!award && id === selectedBadge));
    const text = element("div", "");
    const status = award
      ? (id === selectedBadge ? "Wearing · " : "Earned · ") +
        dateLabel(award.unlockedAt)
      : !account.verified
        ? "Preview"
        : id === "readme" && snapshot?.readmeChecked === false
          ? "README check pending"
          : "Locked";
    text.append(
      element("b", name),
      element("small", description),
      element("em", status),
    );
    row.append(insignia(medal), text);
    row.onclick = () => {
      if (!award) return;
      selectedBadge = selectedBadge === id ? null : id;
      let saved = true;
      try {
        if (selectedBadge) localStorage.setItem(pinKey(), selectedBadge);
        else localStorage.removeItem(pinKey());
      } catch {
        saved = false;
      }
      renderBadges();
      rowFocus(id);
      if (!saved)
        q("#badge-status").textContent =
          "Badge selection lasts until reload. Browser storage is unavailable.";
    };
    rows.append(row);
  }
  if (previous) rowFocus(previous);
}
function rowFocus(id) {
  q('#medals [data-badge="' + id + '"]').focus({ preventScroll: true });
}
function openBadges() {
  badges.showModal();
  renderBadges();
  badges.scrollTop = 0;
  loadSync();
}
function badgeInput(x, y, confirm, back) {
  const items = Array.from(badges.querySelectorAll("button"));
  if (back) badges.close();
  else if (confirm) document.activeElement.click();
  else if (x || y) {
    const step = x || y * (matchMedia("(max-width:620px)").matches ? 1 : 2);
    const at = items.indexOf(document.activeElement);
    items[
      at === 0 && step > 0 ? 1 : (at + step + items.length) % items.length
    ].focus();
  }
}
badges.onkeydown = (e) => {
  if (arrows[e.key]) {
    e.preventDefault();
    badgeInput(...arrows[e.key]);
  }
};
q("#close-badges").onclick = () => badges.close();
badges.onclose = () => {
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
