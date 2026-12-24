// Skyrunner routes come from the server's atlas. Each grants one postcard.
const gallery = q("#gallery");
let routes = [];
const cardKey = (id) => "pingit:" + id + ":" + account.saveKey;
function hasPostcard(id) {
  if (!account) return false;
  if (account.verified)
    return !!snapshot?.unlocks?.some((x) => x.reward === id);
  try {
    return !!localStorage.getItem(cardKey(id));
  } catch {
    return false;
  }
}
const postcardSummary = () =>
  routes.length
    ? routes.filter(({ id }) => hasPostcard(id)).length +
      " of " +
      routes.length +
      " collected"
    : "Collect them on Skyrunner routes";
async function loadRoutes() {
  if (routes.length) return routes;
  const response = await fetch("/api/atlas?routes");
  if (!response.ok) throw Error();
  routes = await response.json();
  render();
  return routes;
}
async function offerRoutes(frame) {
  const owner = account;
  try {
    const available = await loadRoutes();
    if (!frame.isConnected || owner !== account) return;
    frame.contentWindow.setRoutes(
      available.map((route) => ({
        ...route,
        collected: hasPostcard(route.id),
      })),
      async (id, answers) => {
        if (owner !== account || !frame.isConnected) throw Error();
        const repeat = hasPostcard(id);
        if (!owner.verified) {
          if (!repeat) localStorage.setItem(cardKey(id), String(Date.now()));
          return repeat;
        }
        const query = new URLSearchParams([
          ["route", id],
          ...answers.map((answer) => ["answer", answer]),
        ]);
        const result = await fetch("/api/atlas/postcard?" + query, {
          method: "POST",
          headers: { "X-Pingit-Profile": owner.saveKey },
          keepalive: true,
        });
        if (!result.ok) throw Error();
        await loadSync();
        return result.status === 204;
      },
    );
  } catch {
    /* The standard climb still works without the atlas. */
  }
}
async function openGallery() {
  if (!gallery.open) gallery.showModal();
  const status = q("#gallery-status"),
    cards = q("#gallery-cards");
  cards.replaceChildren();
  status.textContent = "Loading…";
  try {
    await loadRoutes();
  } catch {
    status.textContent = "Postcards are unavailable. Close and try again.";
    return;
  }
  status.textContent =
    postcardSummary() +
    (account.verified
      ? " · Saved to your Pingit account"
      : " · Saved on this browser");
  cards.replaceChildren(
    ...routes.map(({ id, name, stops }) => {
      const owned = hasPostcard(id);
      const figure = document.createElement("figure");
      const print = document.createElement("div");
      print.className = "postcard";
      print.dataset.route = id;
      print.classList.toggle("missing", !owned);
      print.innerHTML =
        "<span>PINGIT AIR MAIL</span><strong></strong><i aria-hidden='true'></i>" +
        (owned ? poseArt(currentStage) : "");
      print.querySelector("strong").textContent = name;
      print.querySelector("i").textContent = owned ? "✦" : "?";
      const caption = document.createElement("figcaption");
      caption.textContent = stops.map((stop) => stop.name).join(" → ");
      const state = document.createElement("small");
      state.textContent = owned
        ? "Collected"
        : "Skyrunner → Language routes → " + name;
      caption.append(state);
      figure.append(print, caption);
      return figure;
    }),
  );
}
q("#close-gallery").onclick = () => gallery.close();
gallery.onclose = () => {
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
function galleryInput(x, y, confirm, back) {
  if (back || confirm) gallery.close();
  else if (x || y) gallery.scrollBy(0, (x || y) * 160);
}
gallery.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  galleryInput(...arrows[e.key]);
};
