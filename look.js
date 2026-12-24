// Which pinmon a player has. After hatching, the body is drawn from their
// origin. Everyone else keeps the first pinmon.
const pinmonLook = (() => {
  const body = (origin) =>
    origin?.hatched && origin.created
      ? pinmonGenes.create(origin, {}, { polyglot: origin.polyglot })
      : null;
  function of(stage, look, pose = "idle", view = "turned") {
    const genes = body(look?.origin);
    return genes
      ? pinmonPicture.svg(stage, genes, look.origin.elements, pose, view)
      : pinmonArt.svg(stage, look?.genetics, look?.traits, pose);
  }
  return { body, of };
})();
