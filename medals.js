// The Medals page: one medal for the element, one for the class and one for
// the role. Each can be switched here.
const medalCase = q("#medal-case");
const localElement = () => "pingit:element:" + account.saveKey;
// A nickname wears the elements of the pinmon on its Memory Card, and keeps
// its own choice in this browser.
function knownOrigin() {
  if (account?.verified) return snapshot?.origin ?? null;
  const origin = (account && carriedLook().look?.origin) ?? null;
  const chosen = origin && localStorage.getItem(localElement());
  return origin?.elements.includes(chosen)
    ? { ...origin, element: chosen }
    : origin;
}
const medalNames = () => {
  const build = skillView();
  const element = knownOrigin()?.element;
  return [
    element && capital(element),
    className(build?.class),
    roleName(build?.role),
  ];
};
const medalSummary = () =>
  medalNames().filter(Boolean).join(" · ") || "No medals yet";
async function wearElement(name) {
  if (choosing) return;
  choosing = true;
  let message;
  try {
    if (account.verified) {
      const response = await fetch("/api/pinmon/element?element=" + name, {
        method: "POST",
        headers: { "X-Pingit-Profile": account.saveKey },
      });
      if (response.status === 401) return clearSession();
      if (!response.ok) throw Error();
      snapshot.origin.element = name;
      // Replaces any answer still on its way from before this choice.
      loadSync();
    } else localStorage.setItem(localElement(), name);
  } catch {
    message = "That did not work. Nothing changed. Try again.";
  } finally {
    choosing = false;
  }
  updateAvatar(currentStage);
  renderMedals(message);
  render();
}
// A medal up close, then what it does and the ones to switch to.
function medalCard([kind, title, name, text, choices]) {
  const [id, label] = name ?? [null, "Empty"];
  const card = element("article", "");
  const art = element("div", "");
  art.className = "medal";
  art.setAttribute("aria-hidden", "true");
  art.innerHTML = pinmonPicture.medal(currentStage, kind, id);
  const list = element("div", "");
  list.className = "medal-choices";
  for (const [other, says, onclick] of choices) {
    const button = worldButton(says, onclick);
    button.dataset.medal = kind + "-" + other;
    button.setAttribute("aria-pressed", String(other === id));
    list.append(button);
  }
  card.append(
    art,
    element("h3", title),
    element("strong", label),
    element("p", text),
    list,
  );
  return card;
}
function renderMedals(message = "") {
  if (!medalCase.open) return;
  const view = skillView();
  const { classLevel, classes, roles } = pingitSkills;
  q("#medal-status").textContent =
    message ||
    (view
      ? `${rankName()} metal. A better rank gives your medals a better one.`
      : "Waiting for Pingit…");
  const focused = document.activeElement?.dataset.medal;
  if (!view) return q("#medal-cards").replaceChildren();
  const origin = knownOrigin();
  const offers = classOffers(view);
  const pair = (id, name) => (id ? [id, name] : null);
  q("#medal-cards").replaceChildren(
    ...[
      [
        "element",
        "Element",
        pair(origin?.element, capital(origin?.element ?? " ")),
        origin?.elements.length
          ? "Colors your armor. Your languages teach more elements as your rank grows."
          : account.verified
            ? "Your first element comes from your languages, with a GitHub sync."
            : "Sign in with GitHub to learn elements from your languages.",
        (origin?.elements ?? []).map((id) => [
          id,
          capital(id),
          () => wearElement(id),
        ]),
      ],
      [
        "class",
        "Class",
        pair(view.class, className(view.class)),
        offers.length
          ? view.class
            ? classes[view.class][1] +
              ". Another class gives the points of its skills back."
            : "Your GitHub habits offer these."
          : sparkView().level < classLevel
            ? `Pick a class at Silver, level ${classLevel}.`
            : "Three classes arrive with the next GitHub sync.",
        offers.map((id) => [
          id,
          className(id),
          () => view.class !== id && chooseClass(id),
        ]),
      ],
      [
        "role",
        "Role",
        pair(view.role, roleName(view.role)),
        view.role ? roles[view.role][1] : "Pick any of the five. It is free.",
        Object.keys(roles).map((id) => [
          id,
          roleName(id),
          () => view.role !== id && saveBuild({ role: id }),
        ]),
      ],
    ].map(medalCard),
  );
  if (focused)
    q(`#medal-cards [data-medal="${focused}"]`)?.focus({ preventScroll: true });
}
function openMedals() {
  medalCase.showModal();
  renderMedals();
  medalCase.scrollTop = 0;
  (
    q('#medal-cards [aria-pressed="true"]') ??
    q("#medal-cards button") ??
    q("#close-medals")
  ).focus({ preventScroll: true });
  loadSync();
}
q("#close-medals").onclick = () => medalCase.close();
medalCase.onclose = () => {
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
const medalInput = (...input) => nearestInput(medalCase, ...input);
medalCase.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  medalInput(...arrows[e.key]);
};
