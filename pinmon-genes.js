// Recipe 2: a whole creature from one player. The GitHub ID and the date
// the account was created are mixed into every gene, so a username is enough
// to know a pinmon. Each gene has its own draw, so adding a new gene later never changes the ones a pinmon has.
const pinmonGenes = (() => {
  const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  // Every option, in the order the genes are drawn. Legs come in pairs: a
  // snake has none, and nothing ever has one. The form is the kind of body,
  // and a tentacle counts as a leg.
  const limits = {
    dna: ["terrestrial", "aquatic", "aerial", "amphibious"],
    orientation: ["vertical", "horizontal"],
    form: [
      ...["upright", "walker", "snake", "fish", "shark", "whale"],
      ...["sea snake", "seahorse", "squid", "octopus", "jellyfish"],
      ...["bird", "butterfly", "moth", "dragonfly", "fly", "mosquito"],
      ...["frog", "toad", "salamander", "newt", "axolotl", "caecilian"],
    ],
    height: digits,
    legs: [0, 2, 4, 6, 8],
    arms: [0, 2, 4, 6],
    armLength: ["short", "medium", "long", "extra long"],
    armShape: [
      ...["hands", "monkey", "sloth", "flipper"],
      ...["pincer", "mantis", "bug"],
    ],
    tailLength: ["small", "medium", "long"],
    tails: digits,
    tailShape: [
      ...["curl", "fluffy", "whip", "blade", "lizard"],
      ...["arrow", "club", "stinger", "plume", "fluke", "fan", "paddle"],
    ],
    wings: ["none", "feather", "insect"],
    fins: ["none", "sail", "side", "full"],
    horns: ["none", "single", "pair", "antlers"],
    back: ["none", "spikes", "shell"],
    skin: ["plain", "spots", "stripes", "socks"],
    feet: ["paws", "hooves", "boots", "talons", "webbed"],
    build: [
      ...["compact", "slim", "broad", "pear"],
      ...["round", "heavy", "long", "blocky"],
    ],
    ears: [
      ...["pointed", "folded", "rounded", "tufted"],
      ...["elephant", "hippo", "rabbit", "fin", "gills"],
      ...["none", "crest", "antennae"],
    ],
    eyes: ["round", "tall", "square", "wide"],
    markings: ["diamonds", "chevrons", "bands", "freckles"],
  };
  // How common each option is, when options are not equally likely.
  const chances = {
    dna: () => [4, 3, 3, 2],
    form: () => [
      ...[2, 5, 1, 2, 2, 2, 1, 2, 2, 2, 2],
      ...[1, 3, 2, 3, 2, 2],
      ...[3, 2, 2, 2, 3, 2],
    ],
    legs: ({ form }) =>
      ({ upright: [0, 9, 1, 0, 0], walker: [0, 2, 8, 3, 4] })[form] ??
      (insects.includes(form) ? [0, 1, 3, 8] : [1, 1, 3, 1, 2]),
    arms: ({ form }) =>
      ({ upright: [1, 12, 4, 3], seahorse: [3, 3, 1, 0] })[form] ??
      (swimmers.includes(form) ? [0, 8, 1, 1] : [14, 4, 1, 1]),
    armLength: ({ form }) =>
      swimmers.includes(form) ? [4, 5, 2, 1] : [3, 5, 3, 2],
    // Swimmers have flippers most of the time.
    armShape: ({ form }) =>
      swimmers.includes(form) ? [3, 0, 0, 12, 2, 0, 1] : [5, 3, 5, 2, 2, 1, 2],
    tailLength: () => [3, 4, 5],
    tails: ({ tailLength }) =>
      tailLength === "small" ? [1, 9] : [2, 12, 5, 4, 3, 2, 2, 2, 1, 2],
    horns: () => [6, 2, 3, 1],
    back: () => [6, 3, 2],
    skin: () => [4, 3, 3, 2],
  };
  const only = (dna, list) => (d, value) =>
    !list.includes(value) || dna.includes(d);
  const land = ["terrestrial"],
    water = ["aquatic", "amphibious"];
  // The DNA and orientation of each form, and how many legs it can have.
  const forms = {
    upright: [["terrestrial", "aquatic"], "vertical", [2, 4]],
    walker: [["terrestrial", "aquatic"], "horizontal", [2, 4, 6, 8]],
    snake: [["terrestrial", "aquatic"], "horizontal", [0]],
    fish: [["aquatic"], "horizontal", [0]],
    shark: [["aquatic"], "horizontal", [0]],
    whale: [["aquatic"], "horizontal", [0]],
    "sea snake": [["aquatic"], "vertical", [0]],
    seahorse: [["aquatic"], "vertical", [0]],
    squid: [["aquatic"], "vertical", [6, 8]],
    octopus: [["aquatic"], "vertical", [8]],
    jellyfish: [["aquatic"], "vertical", [4, 6, 8]],
    bird: [["aerial"], "vertical", [2]],
    butterfly: [["aerial"], "horizontal", [2, 4, 6]],
    moth: [["aerial"], "horizontal", [2, 4, 6]],
    dragonfly: [["aerial"], "horizontal", [2, 4, 6]],
    fly: [["aerial"], "horizontal", [2, 4, 6]],
    mosquito: [["aerial"], "horizontal", [2, 4, 6]],
    frog: [["amphibious"], "horizontal", [2, 4]],
    toad: [["amphibious"], "horizontal", [2, 4]],
    salamander: [["amphibious"], "horizontal", [2, 4]],
    newt: [["amphibious"], "horizontal", [2, 4]],
    axolotl: [["amphibious"], "horizontal", [2, 4]],
    caecilian: [["amphibious"], "horizontal", [0]],
  };
  const swimmers = ["fish", "shark", "whale"],
    insects = ["butterfly", "moth", "dragonfly", "fly", "mosquito"],
    amphibians = ["frog", "toad", "salamander", "newt", "axolotl"];
  // What nature gives to some forms. Other genes stay free.
  const bare = { horns: ["none"], back: ["none"] };
  const insect = {
    ...bare,
    armShape: ["pincer", "mantis", "bug"],
    tails: [0],
    wings: ["insect"],
    feet: ["talons"],
    ears: ["antennae"],
  };
  const amphibian = {
    ...bare,
    armShape: ["hands", "flipper"],
    tails: [0],
    fins: ["none"],
    ears: ["none"],
  };
  const tailed = {
    ...amphibian,
    tailLength: ["medium", "long"],
    tails: [1],
  };
  const nature = {
    squid: { back: ["none"], tails: [0] },
    octopus: { back: ["none"], tails: [0] },
    jellyfish: { ...bare, tails: [0] },
    // A bird's wings are its arms.
    bird: {
      ...bare,
      arms: [0],
      tails: digits.slice(1),
      tailShape: ["plume", "fan"],
      wings: ["feather"],
      feet: ["talons"],
      ears: ["tufted", "none", "crest"],
    },
    ...Object.fromEntries(insects.map((form) => [form, insect])),
    frog: amphibian,
    toad: amphibian,
    salamander: { ...tailed, tailShape: ["lizard"] },
    newt: { ...tailed, tailShape: ["paddle"], fins: ["none", "sail"] },
    axolotl: {
      ...tailed,
      ...{ tailShape: ["paddle"], fins: ["none", "sail"], ears: ["gills"] },
    },
    caecilian: { ...amphibian, arms: [0] },
  };
  // Only the forms above have these.
  const special = {
    ears: ["none", "crest", "antennae"],
    tailShape: ["fan", "paddle"],
  };
  const mostTails = { small: 1, medium: 5, long: 9 };
  // Genes that must agree, two or three at a time, and the test they pass.
  const rules = [
    ["orientation", "form", (o, form) => forms[form][1] === o],
    ["dna", "form", (d, form) => forms[form][0].includes(d)],
    // Every amphibious form is horizontal.
    ["dna", "orientation", (d, o) => d !== "amphibious" || o === "horizontal"],
    ["form", "legs", (form, legs) => forms[form][2].includes(legs)],
    ...["arms", "armShape", "tailLength", "tails", "tailShape"]
      .concat("wings", "fins", "horns", "back", "feet", "ears")
      .map((gene) => [
        "form",
        gene,
        (form, value) =>
          nature[form]?.[gene]?.includes(value) ??
          !special[gene]?.includes(value),
      ]),
    // Insects have six limbs, and amphibians with legs have four.
    [
      ...["form", "legs", "arms"],
      (form, legs, arms) =>
        insects.includes(form)
          ? legs + arms === 6
          : !amphibians.includes(form) || legs + arms === 4,
    ],
    // Without legs there is no tail.
    ["legs", "tails", (legs, n) => legs > 0 || n === 0],
    // Monkeys and sloths have long arms, and penguins short ones.
    [
      "armShape",
      "armLength",
      (shape, length) =>
        ({
          monkey: ["long", "extra long"],
          sloth: ["extra long"],
          flipper: ["short", "medium"],
        })[shape]?.includes(length) ?? true,
    ],
    [
      "dna",
      "armShape",
      only(["terrestrial", "aerial"], ["monkey", "sloth", "mantis"]),
    ],
    ["dna", "armShape", (d, s) => d !== "terrestrial" || s !== "flipper"],
    ["tailLength", "tails", (length, n) => n <= mostTails[length]],
    // Only aerial pinmons fly, and they all do.
    ["dna", "wings", (d, wings) => (d === "aerial") === (wings !== "none")],
    // Aquatic pinmons have fins. On horizontal ones, arms take their place.
    [
      ...["dna", "orientation", "fins"],
      (d, o, fins) =>
        d !== "aquatic" || (o === "horizontal") === (fins === "none"),
    ],
    [
      ...["dna", "orientation", "arms"],
      (d, o, arms) => d !== "aquatic" || o === "vertical" || arms > 0,
    ],
    [
      ...["dna", "orientation", "ears"],
      (d, o, ears) => d !== "aquatic" || o === "vertical" || ears !== "fin",
    ],
    ["dna", "fins", only(water, ["sail", "side", "full"])],
    ["dna", "tailShape", only(water, ["fluke"])],
    ["dna", "tailShape", only(["terrestrial", "aerial"], ["fluffy", "plume"])],
    ["dna", "feet", only(water, ["webbed"])],
    [
      "dna",
      "feet",
      only(["terrestrial", "aerial"], ["hooves", "boots", "talons"]),
    ],
    ["dna", "feet", (d, feet) => d !== "aquatic" || feet === "webbed"],
    ["dna", "ears", only(water, ["fin", "gills"])],
    [
      "dna",
      "ears",
      only(
        ["terrestrial", "aerial"],
        ["pointed", "folded", "tufted", "elephant", "rabbit"],
      ),
    ],
    ["dna", "horns", only(land, ["antlers"])],
    // A shell, wings and a sail all need the middle of the back.
    ["wings", "back", (wings, back) => wings === "none" || back !== "shell"],
    [
      "fins",
      "back",
      (fins, back) => back === "none" || fins === "none" || fins === "side",
    ],
  ];
  // Whether some genes break no rule. A rule waits until all its genes are
  // known.
  const fit = (genes, touching) =>
    rules.every((rule) => {
      const names = rule.slice(0, -1);
      return (
        !names.includes(touching) ||
        names.some((name) => genes[name] === undefined) ||
        rule.at(-1)(...names.map((name) => genes[name]))
      );
    });
  // The values of a gene that fit every other gene given.
  const options = (gene, others = {}) =>
    limits[gene].filter((value) => fit({ ...others, [gene]: value }, gene));
  // Whether some complete body has all of these genes.
  const linked = Object.keys(limits).filter((gene) =>
    rules.some((rule) => rule.includes(gene)),
  );
  function possible(genes) {
    for (const gene in genes)
      if (gene in limits && !options(gene, genes).includes(genes[gene]))
        return false;
    const search = (known, i) => {
      while (i < linked.length && linked[i] in known) i++;
      if (i === linked.length) return true;
      return options(linked[i], known).some((value) =>
        search({ ...known, [linked[i]]: value }, i + 1),
      );
    };
    return search(genes, 0);
  }
  // A small, well-mixed hash that gives the same number everywhere.
  function draw(source, gene) {
    // DNA comes from the creation date alone.
    const id = gene === "dna" ? "" : source.id;
    const text = `pinmon:2:${id}:${source.created}:${gene}`;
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
  // Fixed genes replace drawn ones, and drawn genes make room for them. An
  // impossible value goes back to the draw. Markings are a reward, so they
  // appear only for players with the Polyglot badge.
  function create(source, fixed = {}, { polyglot = false } = {}) {
    const kept = {};
    for (const gene in limits)
      if (
        limits[gene].includes(fixed[gene]) &&
        possible({ ...kept, [gene]: fixed[gene] })
      )
        kept[gene] = fixed[gene];
    const genes = {};
    for (const gene in limits) {
      if (gene in kept) {
        genes[gene] = kept[gene];
        continue;
      }
      const pick = (list) => {
        const weights = chances[gene]?.(genes);
        const weighted = list.flatMap((value) =>
          Array(weights ? (weights[limits[gene].indexOf(value)] ?? 0) : 1).fill(
            value,
          ),
        );
        return weighted[Math.floor(draw(source, gene) * weighted.length)];
      };
      // Keep the natural value unless a fixed gene rules it out.
      const all = { ...kept, ...genes };
      const fits = (value) => possible({ ...all, [gene]: value });
      const natural = pick(options(gene, genes));
      if (!Object.keys(kept).length || fits(natural)) genes[gene] = natural;
      else {
        const list = options(gene, all).filter(fits);
        genes[gene] = pick(list) ?? list[0];
      }
    }
    if (!polyglot) genes.markings = "none";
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
  // Elements come from the paradigms of the player's languages.
  // Almost every language is a little imperative, so each element is divided
  // by how common its paradigms are.
  const elements = {
    earth: [0.19, /imperative|procedural|structured|systems/],
    fire: [0.12, /object|class-based|prototype|component/],
    water: [0.19, /functional|function-level|dataflow|expression/],
    wind: [
      0.11,
      /concurren|parallel|event|actor|process|reactive|synchronous|agent/,
    ],
    spirit: [
      0.19,
      /declarative|logic|constraint|meta|reflective|macro|array|stack|concatenative|generic|quantum|language-oriented|rule/,
    ],
  };
  // Functional languages built around concurrency teach two elements.
  const both = ["Elixir", "Erlang", "Gleam", "Clojure", "Scala"];
  // The elements that one language teaches, strongest first. A language
  // without known paradigms teaches none.
  function teaches({ name, paradigms = [] }) {
    if (both.includes(name)) return ["wind", "water"];
    const scores = {};
    for (const tag of new Set(paradigms.map((p) => p.toLowerCase()))) {
      const found = Object.keys(elements).find((e) => elements[e][1].test(tag));
      if (found) scores[found] = (scores[found] ?? 0) + 1 / elements[found][0];
    }
    return Object.keys(scores)
      .sort((a, b) => scores[b] - scores[a])
      .slice(0, 1);
  }
  // An element is learned with a tenth of the player's code, or 100 KB of it,
  // whichever comes first.
  const enough = { share: 0.1, bytes: 100000 };
  // How many elements fit at each stage, from Intern to Specialist.
  const room = [1, 2, 3, 5, 5];
  // Adds what the languages teach to the elements a pinmon already has, the
  // strongest first, while its stage has room. The first element stays first,
  // and none is ever lost.
  function learn(languages, known = [], stage = 0) {
    const total = languages.reduce((n, { bytes }) => n + bytes, 0);
    const main = {},
      taught = {};
    for (const language of languages) {
      const list = language.bytes > 0 ? teaches(language) : [];
      if (list.length) main[list[0]] = (main[list[0]] ?? 0) + language.bytes;
      for (const e of list) taught[e] = (taught[e] ?? 0) + language.bytes;
    }
    const most = (amounts) => (a, b) => amounts[b] - amounts[a];
    const learned = Object.keys(taught)
      .filter(
        (e) => taught[e] >= enough.bytes || taught[e] >= total * enough.share,
      )
      .sort(most(taught));
    // Any amount of code is enough for the first element. An Intern gets it
    // from the language used most recently, and others from the largest.
    const [recent] = languages
      .filter((l) => l.bytes > 0 && teaches(l).length)
      .sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0) || b.bytes - a.bytes);
    const first =
      stage === 0 && recent?.usedAt
        ? teaches(recent).slice(0, 1)
        : Object.keys(main).sort(most(main)).slice(0, 1);
    const all = new Set([...known, ...(known.length ? [] : first), ...learned]);
    return [...all].slice(0, Math.max(known.length, room[stage]));
  }
  const blends = {
    "earth fire": "Magma",
    "earth water": "Nature",
    "earth wind": "Sand",
    "earth spirit": "Crystal",
    "fire water": "Steam",
    "fire wind": "Lightning",
    "fire spirit": "Soulfire",
    "water wind": "Ice",
    "water spirit": "Dream",
    "wind spirit": "Aurora",
  };
  // The name of every pair of elements that a pinmon has.
  const combine = (known) =>
    Object.keys(blends)
      .filter((pair) => pair.split(" ").every((e) => known.includes(e)))
      .map((pair) => blends[pair]);
  return {
    ...{
      create,
      limits,
      options,
      possible,
      teaches,
      learn,
      combine,
      room,
    },
    elements: ["neutral", ...Object.keys(elements)],
  };
})();
if (typeof module !== "undefined") module.exports = pinmonGenes;
