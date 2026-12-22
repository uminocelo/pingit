import { createHash } from "node:crypto";

// The namespace, option order and color math are part of recipe 1.
// Keep them stable when adding a new recipe for future pinmons.
function digest(key) {
  return createHash("sha256")
    .update("pingit:genetics:1:" + key)
    .digest();
}

function baseV1(id) {
  const seed = digest("github:" + id);
  return {
    eyes: ["round", "tall", "square", "wide"][seed[0] % 4],
    ears: ["pointed", "folded", "rounded", "tufted"][seed[1] % 4],
    silhouette: ["compact", "tall", "broad", "pear"][seed[2] % 4],
    markings: ["chevrons", "freckles", "bands", "diamonds"][seed[3] % 4],
    pattern: seed.readUInt16BE(4),
  };
}

// Blend every tag in its own channel. Unknown evidence keeps the
// ancestor's teal instead of redistributing its share among known tags.
function tint(pool, weights) {
  const rgb = [0, 0, 0];
  for (const tag of Object.keys(weights).sort()) {
    const seed = digest(pool + ":" + tag);
    const color =
      tag === "neutral"
        ? [106, 219, 214]
        : [0, 1, 2].map((i) => 96 + (seed[i] % 160));
    for (let i = 0; i < 3; i++) rgb[i] += weights[tag] * color[i];
  }
  return (
    "#" + rgb.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")
  );
}

export function deriveGenetics(id, version, traits) {
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new TypeError("Expected numeric GitHub ID");
  if (version !== 1) throw new RangeError("Unsupported genetics recipe");
  return {
    version,
    base: baseV1(id),
    accents: {
      markings: tint("types", traits.types),
      movement: tint("paradigms", traits.paradigms),
    },
  };
}
