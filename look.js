// How a pinmon looks: a skeleton from the GitHub ID and the account date, armor
// from the languages or chosen by the player, and the skills it takes to a match.
const pinmonLook = (() => {
  // Nicknames, and cards from before the account date was known, share one.
  const starter = pinmonSkeleton.create(
    { id: 0, created: 0 },
    {
      ...{ legs: 2, arms: 2, height: 5, build: "standard" },
      ...{ head: "round", eyes: "tall" },
      ...{ shell: "#8fe0d6", frame: "#24465c", light: "#ffd35c" },
    },
  );
  const genes = (origin) =>
    origin?.created ? pinmonSkeleton.create(origin) : starter;
  // The icon of every match skill. A 1 marks the second skill of a class.
  const icons = new Map([
    ...Object.entries(pingitSkills.elements).map(([kind, [id]]) => [
      id,
      [kind],
    ]),
    ...Object.keys(pingitSkills.classes).flatMap((kind) =>
      pingitSkills.classSkills(kind).map(([id], i) => [id, [kind, i]]),
    ),
  ]);
  const plain = { head: "web", arms: "web", legs: "web" };
  function wear(look) {
    const element = look?.origin?.element ?? "neutral";
    const equipped = look?.skills?.equipped ?? [];
    return {
      element,
      // The pieces that the player chose. The other places follow the languages.
      wears: pinmonPieces.wear(
        pinmonArmor.dress(look?.armor ?? plain, element),
        look?.outfit,
      ),
      skills: Object.fromEntries(
        pingitSkills.places.flatMap(([place], i) =>
          icons.has(equipped[i]) ? [[place, icons.get(equipped[i])]] : [],
        ),
      ),
    };
  }
  const of = (rank, look, pose = "idle", view = "turned") =>
    pinmonPicture.svg(rank, genes(look?.origin), wear(look), pose, view);
  return { genes, wear, of };
})();
