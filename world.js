const world = q("#world");
const worldBody = q("#world-body");
const worldTitle = q("#world-title");
const regions = [
  ["Functional", "Functions and expressions", "λ", "#90ffdc"],
  ["Systems", "Close to the hardware", "⚙", "#ffc37a"],
  ["Concurrent", "Coordinating multiple tasks", "⇉", "#90dfff"],
  ["Object-oriented", "Objects and messages", "◇", "#ffaacf"],
  ["Historical", "Created before 1980", "◷", "#f6dc87"],
  ["All languages", "The complete catalog", "✧", "#cfbaff"],
];
let destinations,
  worldRequest,
  region,
  searchTerm = "",
  pageIndex = 0;
const visits = [];
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function worldButton(text, action) {
  const button = element("button", text);
  button.onclick = action;
  return button;
}
function screenTitle(text) {
  worldRequest?.abort();
  leavePlanet();
  worldBody.replaceChildren();
  worldTitle.textContent = text;
  q("#world-back").hidden = !region;
  worldTitle.focus({ preventScroll: true });
  world.scrollTop = 0;
}
async function worldFetch(query, show, retry) {
  const request = (worldRequest = new AbortController());
  worldBody.textContent = "Loading…";
  try {
    const response = await fetch("/api/atlas?" + query, {
      signal: request.signal,
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (!request.signal.aborted) show(data);
  } catch {
    if (request.signal.aborted) return;
    worldBody.replaceChildren(
      element("p", "The atlas is unavailable."),
      worldButton("Retry", retry),
    );
  }
}
function openWorld() {
  if (!world.open) world.showModal();
  region = null;
  visits.length = 0;
  screenTitle("Language atlas");
  if (!destinations)
    return worldFetch(
      "regions",
      (data) => {
        destinations = data;
        openWorld();
      },
      openWorld,
    );
  const drawn = wantsPlanet() && showPlanet();
  if (drawn) return;
  const grid = element("div", "");
  grid.className = "world-grid";
  for (const [name, caption, mark, color] of regions) {
    const button = worldButton("", () => browseRegion(name));
    button.style.setProperty("--tint", color);
    const glyph = element("span", mark);
    glyph.setAttribute("aria-hidden", "true");
    button.append(
      glyph,
      element("strong", name),
      element("small", caption),
      element("b", members(name).length.toLocaleString() + " languages"),
    );
    grid.append(button);
  }
  worldBody.append(grid);
  if (!wantsPlanet())
    worldBody.append(worldButton("Planet view", () => chooseAtlas("planet")));
}
function members(name) {
  return name === "All languages"
    ? destinations
    : destinations.filter((row) => row.regions.includes(name));
}
function browseRegion(name, restore = false) {
  region = name;
  visits.length = 0;
  if (!restore) {
    searchTerm = "";
    pageIndex = 0;
  }
  screenTitle(name);
  const search = element("input", "");
  search.type = "search";
  search.placeholder = "Find a language in " + name;
  search.setAttribute("aria-label", search.placeholder);
  search.value = searchTerm;
  const results = element("div", "");
  results.className = "world-results";
  const summary = element("small", "");
  summary.setAttribute("role", "status");
  const nav = element("div", "");
  nav.className = "world-pages";
  const previous = worldButton("‹ Previous", () => {
    pageIndex--;
    listPage();
  });
  const next = worldButton("Next ›", () => {
    pageIndex++;
    listPage();
  });
  nav.append(previous, summary, next);
  worldBody.append(search, nav, results);
  const rows = members(name);
  function listPage() {
    const matches = rows.filter((row) =>
      row.name.toLowerCase().includes(searchTerm.trim().toLowerCase()),
    );
    const start = pageIndex * 10;
    const visible = matches.slice(start, start + 10);
    previous.disabled = !pageIndex;
    next.disabled = start + 10 >= matches.length;
    summary.textContent = visible.length
      ? start + 1 + "–" + (start + visible.length) + " of " + matches.length
      : "No matches";
    results.replaceChildren();
    for (const row of visible) {
      const button = worldButton(row.name, () => visit(row.name));
      button.append(element("small", row.year ?? "—"));
      results.append(button);
    }
  }
  search.oninput = () => {
    searchTerm = search.value;
    pageIndex = 0;
    listPage();
  };
  listPage();
}
function visit(name) {
  const index = visits.indexOf(name);
  if (index >= 0) visits.length = index;
  visits.push(name);
  screenTitle(name);
  worldFetch(
    "language=" + encodeURIComponent(name),
    (entry) => {
      const row = destinations.find((d) => d.name === name);
      const tags = element("div", "");
      tags.className = "world-links";
      for (const label of row.regions)
        tags.append(worldButton(label, () => browseRegion(label)));
      const meta = element("p", entry.createdYear ?? "Year unknown");
      const link = element("a", "View source ↗");
      link.href = entry.source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      meta.append("  ·  ", link);
      worldBody.append(meta, tags);
      for (const [label, values] of [
        ["Created by", entry.credits.createdBy],
        ["Designed by", entry.credits.designedBy],
        ["Developed by", entry.credits.developedBy],
        [
          "Extensions",
          entry.challenge.kind === "extension" ? entry.challenge.answers : [],
        ],
      ]) {
        if (values.length)
          worldBody.append(element("p", label + " · " + values.join(", ")));
      }
      for (const [label, edges] of [
        ["Influenced by", entry.influencedBy],
        ["Influenced", entry.influenced],
      ]) {
        if (!edges.length) continue;
        const links = element("div", "");
        links.className = "world-links";
        for (const edge of edges)
          links.append(worldButton(edge.name, () => visit(edge.name)));
        worldBody.append(element("h3", label), links);
      }
      if (!entry.influenced.length && !entry.influencedBy.length)
        worldBody.append(element("p", "No documented influence links."));
      worldBody.append(worldButton("All regions", openWorld));
    },
    () => visit(name),
  );
}
function worldBack() {
  if (!region) return world.close();
  if (!visits.length) return openWorld();
  visits.pop();
  if (visits.length) visit(visits.at(-1));
  else browseRegion(region, true);
}
q("#world-back").onclick = worldBack;
q("#world-close").onclick = () => world.close();
world.onclose = () => {
  leavePlanet();
  worldRequest?.abort();
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
function worldInput(x, y, confirm, back) {
  if (planetOpen()) return planetPress(x, y, confirm, back);
  const items = [
    ...worldBody.querySelectorAll("button:not(:disabled):not([hidden]),a"),
  ];
  const current = items.indexOf(document.activeElement);
  if (back) worldBack();
  else if (confirm) (items[current] ?? items[0])?.click();
  else if (items.length && (x || y))
    items[
      current < 0 ? 0 : (current + (x || y) + items.length) % items.length
    ].focus();
}

world.addEventListener("keydown", (event) => {
  if (event.target.matches("input")) return;
  if (arrows[event.key]) {
    event.preventDefault();
    worldInput(...arrows[event.key]);
  } else if (event.key === "Backspace") {
    event.preventDefault();
    worldBack();
  }
});
