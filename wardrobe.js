// The Armor page. The player picks a place on the robot, looks at a piece on
// it, and then wears it.
const wardrobe = q("#wardrobe");
const localOutfit = () => "pingit:outfit:" + account.saveKey;
// The pieces to choose from. A nickname also has those of the languages and
// elements that its Memory Card shows.
function ownedPieces() {
  const own = snapshot?.pieces ?? [];
  if (!account || account.verified) return own;
  return [
    ...own,
    ...pinmonPieces.starter(
      Object.values(snapshot?.armor ?? { head: "web" }),
      knownElements(),
    ),
  ];
}
// A nickname wears what its Memory Card shows until it dresses the robot.
function wornOutfit() {
  if (!account) return null;
  if (account.verified) return snapshot?.outfit ?? {};
  const carried = carriedLook().look?.outfit ?? {};
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(localOutfit()));
  } catch {}
  if (typeof saved !== "object" || !saved) return carried;
  const owned = ownedPieces();
  return Object.fromEntries(
    Object.entries(saved).filter(
      ([place, kind]) =>
        kind === carried[place] ||
        pinmonPieces.allowed({ [place]: kind }, owned),
    ),
  );
}
const pieceName = (place, kind) =>
  pinmonPieces.list.find(({ id }) => id === place + "-" + kind)?.name ??
  "Empty";
// The kind on every place, or null, with the ones that nobody chose.
const wornKinds = (outfit = wornOutfit()) =>
  pinmonLook.wear({ ...myLook(), outfit }).wears;
function armorSummary() {
  if (!snapshot) return "Armor unavailable";
  const chosen = Object.keys(wornOutfit() ?? {}).length;
  return chosen
    ? countOf(chosen, "place") + " dressed by you"
    : "Automatic, from your languages";
}
// The place being dressed, and the choice shown on the robot but not worn yet.
let dressing = "head",
  trying = null,
  said = "";
const choiceOf = (outfit, place) => outfit[place] ?? "auto";
function dressed(place, choice) {
  const { [place]: _, ...rest } = wornOutfit();
  return choice === "auto" ? rest : { ...rest, [place]: choice };
}
// The ways to get a piece, the one in the games first.
function howToGet({ id, place, kind }) {
  const goal = account.verified && pingitGoals.goalOf(id);
  const name = pinmonPieces.kindName(kind);
  const [first, second] = (pinmonArmor.known[kind] ?? "").split(",");
  const language =
    place === "shoulders"
      ? `Learn the ${name} element`
      : `Use a ${name} language on GitHub, like ${first} or ${second}`;
  return {
    short: (goal ? goal.text : language) + ".",
    full: (goal ? goalLine(goal) + ". Or: " : "") + language + ".",
  };
}
// A message stays until the player does something else.
function showOnRobot(message = said) {
  said = message;
  const outfit = trying === null ? wornOutfit() : dressed(dressing, trying);
  q("#mannequin").innerHTML = inCapsule()
    ? pinmonPicture.capsule(capsuleGenes())
    : pinmonLook.of(currentStage, { ...myLook(), outfit });
  const { rank } = pinmonPieces.places.find(({ id }) => id === dressing);
  const kind = wornKinds(outfit)[dressing];
  const later =
    kind && currentStage < rank
      ? ` It shows from ${pingitSparks.ranks[rank][0]}.`
      : "";
  q("#wardrobe-status").textContent =
    message ||
    (inCapsule()
      ? "Your robot is still in its capsule. It opens after the first sync."
      : trying === null
        ? "Pick a place, then a piece. Pieces change only the look." + later
        : `Trying: ${kind ? pieceName(dressing, kind) : "Empty"}. Choose it again to wear it.${later}`);
}
// Shows a choice on the robot. Nothing is saved.
function tryPiece(choice) {
  const worn = choiceOf(wornOutfit(), dressing);
  const next = choice === worn ? null : choice;
  if (next === trying) return;
  trying = next;
  showOnRobot("");
}
let tapped = false;
function pieceCard(choice, title, text, art, locked = null) {
  const card = element("button", "");
  card.dataset.piece = choice;
  card.setAttribute(
    "aria-pressed",
    String(choice === choiceOf(wornOutfit(), dressing)),
  );
  card.setAttribute("aria-disabled", String(!!locked));
  card.innerHTML = art;
  card.append(element("b", title), element("small", locked?.short ?? text));
  const show = () => {
    if (!locked) return tryPiece(choice);
    if (said === locked.full) return;
    trying = null;
    showOnRobot(locked.full);
  };
  card.onfocus = show;
  // A resting mouse does not count when the page below it changes.
  card.onpointermove = (e) =>
    e.pointerType === "mouse" && (e.movementX || e.movementY) && show();
  // A finger cannot hover, so its first tap only shows the piece.
  card.onpointerdown = (e) => {
    tapped =
      e.pointerType === "touch" &&
      trying !== choice &&
      choice !== choiceOf(wornOutfit(), dressing);
  };
  card.onclick = () => {
    show();
    if (!locked && !tapped) wearPiece(choice);
    tapped = false;
  };
  return card;
}
function renderWardrobe(message) {
  if (!wardrobe.open) return;
  const here = document.activeElement?.dataset ?? {};
  const stand = q("#stand"),
    robot = q("#mannequin");
  if (!snapshot || !("armor" in snapshot)) {
    stand.replaceChildren(robot);
    q("#pieces").replaceChildren();
    q("#wardrobe-status").textContent = "Waiting for Pingit…";
    return;
  }
  const outfit = wornOutfit(),
    kinds = wornKinds(),
    owned = ownedPieces();
  stand.replaceChildren(
    robot,
    ...pinmonPieces.places.map(({ id, name }) => {
      const button = element("button", "");
      button.dataset.place = id;
      button.setAttribute("aria-pressed", String(id === dressing));
      button.append(
        element("b", name),
        element("small", kinds[id] ? pieceName(id, kinds[id]) : "Empty"),
      );
      button.onclick = () => {
        dressing = id;
        trying = null;
        said = "";
        renderWardrobe();
      };
      return button;
    }),
  );
  const { element: color } = pinmonLook.wear(myLook());
  const automatic = wornKinds({})[dressing];
  const draw = (kind, shape) =>
    pinmonPicture.piece(dressing, kind, color, shape);
  q("#place-title").textContent = pinmonPieces.places.find(
    ({ id }) => id === dressing,
  ).name;
  q("#pieces").replaceChildren(
    pieceCard(
      "auto",
      "Automatic",
      automatic ? pieceName(dressing, automatic) : "Nothing yet",
      automatic ? draw(automatic) : "",
    ),
    ...pinmonPieces.list
      .filter(({ place }) => place === dressing)
      .map((piece) => ({
        ...piece,
        have: owned.includes(piece.id) || outfit[dressing] === piece.kind,
      }))
      .sort((a, b) => b.have - a.have)
      .map((piece) =>
        pieceCard(
          piece.kind,
          piece.name,
          pinmonPieces.kindName(piece.kind),
          draw(piece.kind, !piece.have),
          piece.have ? null : howToGet(piece),
        ),
      ),
    pieceCard("", "Empty", "Wear nothing here", ""),
  );
  const [key] = Object.keys(here).filter((name) =>
    ["place", "piece"].includes(name),
  );
  if (key)
    q(`#wardrobe [data-${key}="${here[key]}"]`)?.focus({ preventScroll: true });
  q("#piece-goals").replaceChildren(...goalRows());
  showOnRobot(message);
}
// Saves the outfit and shows it everywhere. Returns what went wrong, if
// anything did.
async function saveOutfit(outfit) {
  if (choosing) return "Still saving. Try again.";
  choosing = true;
  let problem = null;
  try {
    if (account.verified) {
      const response = await fetch(
        "/api/pinmon/outfit?" + new URLSearchParams(outfit),
        { method: "POST", headers: { "X-Pingit-Profile": account.saveKey } },
      );
      if (response.status === 401) return clearSession();
      if (!response.ok) throw Error();
      snapshot.outfit = outfit;
      // Replaces any answer still on its way from before this choice.
      loadSync();
    } else localStorage.setItem(localOutfit(), JSON.stringify(outfit));
  } catch {
    problem = "That did not work. Nothing changed. Try again.";
  } finally {
    choosing = false;
  }
  updateAvatar(currentStage);
  shareAppearance();
  render();
  return problem;
}
async function wearPiece(choice) {
  if (choosing || choice === choiceOf(wornOutfit(), dressing)) return;
  const problem = await saveOutfit(dressed(dressing, choice));
  trying = null;
  renderWardrobe(problem ?? "Your robot wears it now.");
}
function openWardrobe() {
  dressing = "head";
  trying = null;
  said = "";
  wardrobe.showModal();
  renderWardrobe();
  wardrobe.scrollTop = 0;
  (q("#stand button") ?? q("#close-wardrobe")).focus({ preventScroll: true });
  loadSync();
}
q("#close-wardrobe").onclick = () => wardrobe.close();
q("#pieces").onpointerleave = () => {
  // The piece with the focus stays on the robot.
  const piece = document.activeElement?.dataset.piece;
  if (piece === undefined && trying !== null) {
    trying = null;
    showOnRobot("");
  }
};
wardrobe.onclose = () => {
  trying = null;
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
};
const wardrobeInput = (...input) => nearestInput(wardrobe, ...input);
wardrobe.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  wardrobeInput(...arrows[e.key]);
};
