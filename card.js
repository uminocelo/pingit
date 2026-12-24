// Memory card contents. The server seals the file, but browser storage can be
// edited, so every field is checked and copied by name. Nothing here affects
// evolution XP.
const pingitCard = (() => {
  const format = "pingit-memory-card";
  const maxBytes = 1000000,
    maxEvents = 20000;
  const isCount = (value) =>
    Number.isSafeInteger(value) && value >= 0 && value <= 1e9;
  const isPercent = (value) =>
    Number.isFinite(value) && value >= 0 && value <= 100;
  const isTime = (value) => Number.isFinite(value) && value >= 0;
  const isEvent = (id) => typeof id === "string" && /^\d{1,20}$/.test(id);
  const isRoute = (id) => typeof id === "string" && /^[a-z-]{1,40}$/.test(id);
  const listOf = (value, valid, limit) =>
    Array.isArray(value) &&
    value.length <= limit &&
    value.every(valid) &&
    new Set(value).size === value.length;
  function readPet(pet, now) {
    const { at, food, points, xp, full, joy, energy, skills, synced } = pet;
    if (
      ![food, points, xp].every(isCount) ||
      ![full, joy, energy].every(isPercent) ||
      ![at, synced].every(isTime) ||
      !listOf(skills, (i) => Number.isInteger(i) && i >= 0 && i < 16, 16)
    )
      throw Error("This card is damaged.");
    return {
      // A clock ahead of this one would stop the pet from changing.
      at: Math.min(at, now),
      food,
      points,
      xp,
      full,
      joy,
      energy,
      skills: [...skills],
      seen: [],
      synced: Math.min(synced, now),
    };
  }
  const oneOf =
    (...names) =>
    (value) =>
      names.includes(value);
  const isTint = (value) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);
  const isLogin = (value) =>
    typeof value === "string" && /^[a-z0-9-]{1,39}$/i.test(value);
  const readShares = (shares) =>
    Object.fromEntries(
      Object.entries(shares).map(([name, share]) => {
        if (!/^[^<>&"]{1,80}$/.test(name) || !(share >= 0 && share <= 1.001))
          throw Error("This card is damaged.");
        return [name, share];
      }),
    );
  // What a generated pinmon is drawn from. Cards made before it have none.
  function readOrigin(origin) {
    const { id, created = null, elements, polyglot } = origin;
    // Cards made before hatching show the first pinmon.
    const { hatched = false } = origin;
    if (
      !(Number.isSafeInteger(id) && id > 0) ||
      !(created === null || (Number.isSafeInteger(created) && created > 0)) ||
      !listOf(elements, oneOf("earth", "fire", "water", "wind", "spirit"), 5) ||
      typeof polyglot !== "boolean" ||
      typeof hatched !== "boolean"
    )
      throw Error("This card is damaged.");
    return { id, created, elements: [...elements], polyglot, hatched };
  }
  // Cards made before ranks have a stage. It opens at that stage's first level.
  const stageLevels = new Map([
    ["Intern", 1],
    ["Junior", 55],
    ["Mid-level", 110],
    ["Senior", 200],
    ["Specialist", 350],
  ]);
  // The evolved form, as confirmed by the server for a GitHub account.
  function readLook(look) {
    const { owner, total, genetics, traits, origin = null } = look;
    const level = look.level ?? stageLevels.get(look.stage);
    const { eyes, ears, silhouette, markings, pattern } = Object(
      genetics?.base,
    );
    const accents = Object(genetics?.accents);
    if (
      !isLogin(owner) ||
      !(Number.isInteger(level) && level >= 1 && level <= 100000) ||
      !(Number.isFinite(total) && total >= 0) ||
      genetics?.version !== 1 ||
      !oneOf("round", "tall", "square", "wide")(eyes) ||
      !oneOf("pointed", "folded", "rounded", "tufted")(ears) ||
      !oneOf("compact", "tall", "broad", "pear")(silhouette) ||
      !oneOf("chevrons", "freckles", "bands", "diamonds")(markings) ||
      !(Number.isInteger(pattern) && pattern >= 0 && pattern < 65536) ||
      !isTint(accents.markings) ||
      !isTint(accents.movement)
    )
      throw Error("This card is damaged.");
    return {
      owner,
      level,
      total,
      genetics: {
        version: 1,
        base: { eyes, ears, silhouette, markings, pattern },
        accents: { markings: accents.markings, movement: accents.movement },
      },
      traits: {
        types: readShares(Object(traits?.types)),
        paradigms: readShares(Object(traits?.paradigms)),
      },
      origin: origin === null ? null : readOrigin(Object(origin)),
    };
  }
  function parse(text, now = Date.now()) {
    let card;
    try {
      card = JSON.parse(text);
    } catch {}
    if (card?.format !== format)
      throw Error("This is not a Pingit memory card.");
    if (card.version !== 1)
      throw Error("This card was made by a newer Pingit. Update to load it.");
    const { owner, savedAt, pet, events, best, postcards } = card;
    const { look = null, seal = null } = card;
    if (
      !isLogin(owner) ||
      !(seal === null || (typeof seal === "string" && seal.length < 20000)) ||
      !isTime(savedAt) ||
      !isCount(best) ||
      !listOf(events, isEvent, maxEvents) ||
      !listOf(postcards, isRoute, 100)
    )
      throw Error("This card is damaged.");
    return {
      format,
      version: 1,
      owner,
      savedAt,
      pet: pet === null ? null : readPet(Object(pet), now),
      events: [...events],
      best,
      postcards: [...postcards],
      look: look === null ? null : readLook(Object(look)),
      seal,
    };
  }
  // Older saves kept claimed events inside the pet.
  function make(save, now = Date.now()) {
    const { owner, pet, events, best, postcards, look, seal } = save;
    const claimed = [...new Set([...events, ...(pet?.seen ?? [])])];
    return parse(
      JSON.stringify({
        format,
        version: 1,
        owner,
        savedAt: now,
        pet: pet ?? null,
        events: claimed.filter(isEvent).slice(-maxEvents),
        best,
        postcards,
        look: look ?? null,
        seal: seal ?? null,
      }),
      now,
    );
  }
  return { make, parse, maxBytes };
})();
if (typeof module !== "undefined") module.exports = pingitCard;
