// Recipe 2: a whole creature from one player. The GitHub ID, the first login
// time and a random seed are mixed into every gene. Each gene has its own
// draw, so adding a new gene later never changes the ones a pinmon has.
const pinmonGenes = (() => {
  // Repeated values make an option more common.
  const some = (weights) =>
    Object.entries(weights).flatMap(([value, n]) => Array(n).fill(value));
  const numbers = (weights) => some(weights).map(Number);
  const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  // What each body can have. Legs come in pairs: a snake has none, and
  // nothing ever has one.
  const limits = {
    orientation: ["vertical", "horizontal"],
    height: digits,
    legs: { vertical: [2, 4], horizontal: [0, 2, 4, 6, 8] },
    arms: [0, 2, 4, 6],
    tails: digits,
    tailShape: ["curl", "fluffy", "whip", "blade"],
    wings: ["none", "feather", "bat", "insect"],
    horns: ["none", "single", "pair", "antlers"],
    back: ["none", "spikes", "shell"],
    skin: ["plain", "spots", "stripes", "socks"],
    feet: ["paws", "hooves", "boots"],
    build: ["compact", "slim", "broad", "pear"],
    ears: ["pointed", "folded", "rounded", "tufted"],
    eyes: ["round", "tall", "square", "wide"],
    markings: ["diamonds", "chevrons", "bands", "freckles"],
  };
  const chances = {
    ...limits,
    legs: {
      vertical: numbers({ 2: 9, 4: 1 }),
      horizontal: numbers({ 0: 4, 2: 2, 4: 8, 6: 3, 8: 4 }),
    },
    arms: {
      vertical: numbers({ 0: 1, 2: 12, 4: 4, 6: 3 }),
      horizontal: numbers({ 0: 14, 2: 4, 4: 1, 6: 1 }),
    },
    tails: numbers({
      0: 2,
      1: 14,
      2: 5,
      3: 4,
      4: 3,
      5: 2,
      6: 2,
      7: 2,
      8: 1,
      9: 2,
    }),
    wings: some({ none: 12, feather: 3, bat: 3, insect: 2 }),
    horns: some({ none: 6, single: 2, pair: 3, antlers: 1 }),
    back: some({ none: 6, spikes: 3, shell: 2 }),
    skin: some({ plain: 4, spots: 3, stripes: 3, socks: 2 }),
    feet: some({ paws: 5, hooves: 2, boots: 3 }),
  };
  // A small, well-mixed hash that gives the same number everywhere.
  function draw(source, gene) {
    const text = `pinmon:2:${source.id}:${source.firstLogin}:${source.seed}:${gene}`;
    let a = 0x9e3779b9,
      b = 0x85ebca6b;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ c, 0x5bd1e995);
      b ^= b >>> 13;
    }
    a ^= b;
    a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
    a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
    return ((a ^ (a >>> 16)) >>> 0) / 2 ** 32;
  }
  function hex(h, s, l) {
    const part = (n) => {
      const k = (n + h / 30) % 12;
      const v =
        l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(v * 255)
        .toString(16)
        .padStart(2, "0");
    };
    return "#" + part(0) + part(8) + part(4);
  }
  const options = (table, gene, orientation) =>
    Array.isArray(table[gene]) ? table[gene] : table[gene][orientation];
  // Fixed genes replace drawn ones. An impossible value goes back to the draw.
  function create(source, fixed = {}) {
    const genes = {};
    for (const gene of Object.keys(limits)) {
      const choices = options(chances, gene, genes.orientation);
      const wanted = fixed[gene];
      genes[gene] =
        wanted !== undefined &&
        options(limits, gene, genes.orientation).includes(wanted)
          ? wanted
          : choices[Math.floor(draw(source, gene) * choices.length)];
    }
    // A shell and wings need the same place on the back.
    if (genes.wings !== "none" && genes.back === "shell") genes.back = "none";
    // Second and accent colors keep a clear distance from the coat.
    const hue = draw(source, "hue") * 360,
      s = 0.45 + draw(source, "saturation") * 0.4,
      l = 0.5 + draw(source, "lightness") * 0.2;
    const second = hue + 25 + draw(source, "second") * 60,
      accent = hue + 130 + draw(source, "accent") * 100;
    const drawn = {
      coat: hex(hue, s, l),
      second: hex(second % 360, s, l * 0.62),
      accent: hex(accent % 360, 0.9, 0.62),
    };
    for (const name in drawn)
      genes[name] = /^#[0-9a-f]{6}$/i.test(fixed[name])
        ? fixed[name]
        : drawn[name];
    genes.pattern = Math.floor(draw(source, "pattern") * 65536);
    return genes;
  }
  return {
    create,
    limits,
    options: (gene, orientation) => options(limits, gene, orientation),
  };
})();
