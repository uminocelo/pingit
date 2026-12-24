// Memory card files. Players can edit them, so every field is checked and
// copied by name. Nothing here affects evolution XP.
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
    if (
      typeof owner !== "string" ||
      !/^[a-z0-9-]{1,39}$/i.test(owner) ||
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
    };
  }
  // Older saves kept claimed events inside the pet.
  function make({ owner, pet, events, best, postcards }, now = Date.now()) {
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
      }),
      now,
    );
  }
  return { make, parse, maxBytes };
})();
if (typeof module !== "undefined") module.exports = pingitCard;
