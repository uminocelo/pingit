// Builds the 3D body for recipe 2 genes: upright or horizontal, from snakes
// to eight legs, with arms, tails, wings and fins. The gear earned at each
// stage follows the player's element. Heads and arms are shared with
// pinmon-3d.js.
const pinmonCreature = (() => {
  const { add, scale, unit } = planetMath;
  const { surface, blob, tube, ring, decal, tint } = pinmonBody.shapes;
  const gold = "#ffcb56",
    ivory = "#fff3d6",
    light = "#ffffff";
  const sides = [
    ["L", -1],
    ["R", 1],
  ];
  const mix = (a, b, t) => a + (b - a) * t;
  // Straight lines between points, for legs and horns.
  const line = (from, to) => (t) => from.map((v, i) => mix(v, to[i], t));

  // Width, height and depth of each build. Taper narrows the top, and a
  // negative one narrows the bottom. Length stretches horizontal bodies.
  const plain = { x: 1, y: 1, z: 1, taper: 0.06, power: 2.3, length: 1 };
  const builds = {
    compact: {},
    slim: { x: 0.82, y: 1.1, z: 0.84 },
    broad: { x: 1.24, z: 1.06 },
    pear: { x: 1.16, z: 1.12, taper: 0.38 },
    round: { x: 1.34, y: 1.16, z: 1.46, taper: 0, power: 2, length: 0.82 },
    heavy: { x: 1.2, y: 1.08, z: 1.1, taper: -0.34 },
    long: { x: 0.9, y: 1.45, z: 0.92, length: 1.5 },
    blocky: { x: 1.1, z: 1.14, taper: 0, power: 5 },
  };
  // Colors of the gear for each element.
  const gear = {
    neutral: ["#ff735b", "#e4584f", "#8e8fe1", "#7173ba", gold],
    earth: ["#86b83f", "#557a2c", "#a87d55", "#74533a", "#c3ec6e"],
    fire: ["#ff6a2b", "#c52b23", "#6b2c35", "#8f3330", "#ffc13d"],
    water: ["#43aef5", "#1f6fc4", "#2f86c0", "#205f9b", "#a5f1ff"],
    wind: ["#effff9", "#9fe3d0", "#cfeee6", "#86cbbb", "#ffffff"],
    spirit: ["#a46bf0", "#6d3cc4", "#54429a", "#6d3cc4", "#f5bcff"],
  };
  // Makes one part, and everything attached to it, larger or smaller.
  function resize(parts, root, k) {
    const inside = new Set([root]);
    for (const made of parts) {
      if (made.name !== root && !inside.has(made.parent)) continue;
      inside.add(made.name);
      if (made.name !== root) made.pivot = scale(made.pivot, k);
      stretch(made, k);
    }
  }
  function stretch({ solid, flat }, k) {
    for (const data of [solid, flat])
      for (let i = 0; i < data.length; i++) if (i % 9 < 3) data[i] *= k;
  }

  // Elements are in the order they were learned. The first one chooses the
  // gear, and the charms show them all.
  function build(stage, genes, elements = []) {
    const known = elements.filter((e) => Object.hasOwn(gear, e));
    if (!known.length) known.push("neutral");
    const [element] = known;
    const parts = [];
    const part = (name, pivot, parent = null) => {
      const made = { name, pivot, parent, solid: [], flat: [] };
      parts.push(made);
      return made;
    };
    const { coat, second, accent } = genes;
    const [main, dark, plate, cuff, glow] = gear[element];
    const kit = {
      ...{ part, stage, element, main, dark, plate, cuff, glow },
      pattern: genes.pattern,
      g: { ears: genes.ears, eyes: genes.eyes, markings: genes.markings },
      coat,
      shade: second,
      accent,
      trail: element === "neutral" ? accent : main,
      pale: tint(coat, "#ffffff", 0.5),
      brow: tint(coat, "#ffffff", 0.65),
      rim:
        stage === 4 || element !== "neutral"
          ? glow
          : tint(accent, "#ffffff", 0.6),
      ear: (kind, side) => ear(kind, side, kit),
    };
    // Small pinmons have a big head on a short body. Tall ones are longer
    // everywhere: legs, torso, neck and arms.
    const tall = genes.height / 9;
    const shape = { ...plain, ...builds[genes.build] };
    const headSize = mix(1.04, 0.84, tall),
      armSize = mix(0.88, 1.3, tall);
    const plan =
      genes.orientation === "vertical" ? upright : genes.legs ? level : snake;
    const body = plan(kit, genes, { tall, shape, headSize, armSize });

    // The head and what grows on it.
    const wide = mix(1, Math.min(shape.x, 1.2), 0.5);
    const skull = [0.3 * wide, 0.225, 0.255];
    pinmonBody.addHead(kit, skull, body.head, wide);
    parts.find((made) => made.name === "head").parent = body.root;
    addHorns(kit, genes.horns, skull);
    if (stage === 4) addCrown(kit, skull);
    resize(parts, "head", headSize);

    addArms(kit, genes, body, armSize, parts);
    addTails(kit, genes, body);
    if (genes.wings !== "none") addWings(kit, genes, body);
    if (genes.fins !== "none") addFins(kit, genes, body);
    addBack(kit, genes, body);
    if (stage >= 1) addCollar(kit, body);
    if (stage >= 2) addCharms(kit, body, known);
    if (stage >= 3) {
      const badge = part("badge", body.chest, body.root);
      blob(badge.solid, [0, 0, 0], [0.064, 0.06, 0.024], plate, 4, 0, 14);
      emblem(badge.solid, element, [0, -0.004, 0.026], 0.8);
    }
    // The whole pinmon also grows with its height.
    const grown = mix(0.74, 1.2, tall);
    for (const made of parts) {
      made.pivot = scale(made.pivot, grown);
      stretch(made, grown);
    }
    return parts;
  }

  // Stripes are bands of the second color along a body.
  const stripes = (genes, coat, second, count) =>
    genes.skin === "stripes"
      ? (v) =>
          v > 0.16 && v < 0.86 && Math.floor(v * count) % 2 ? second : coat
      : coat;
  // Spots are the tops of small balls sunk into the skin.
  function spots(out, genes, r, count, color) {
    if (genes.skin !== "spots") return;
    for (let i = 0; i < count; i++) {
      const y = 0.85 - (i / count) * 1.4,
        a = i * 2.4 + genes.pattern;
      const around = Math.sqrt(1 - y * y);
      const d = [Math.cos(a) * around, y, Math.sin(a) * around];
      // The front stays clear for the belly.
      if (d[2] > 0.55 && r.belly) continue;
      const power = r.power ?? 2.3;
      const k = d.reduce((t, v) => t + Math.abs(v) ** power, 0) ** (-1 / power);
      const size = 0.032 + ((i * 7 + genes.pattern) % 4) * 0.007;
      const wide = 1 - (r.taper ?? 0) * d[1] * k;
      blob(
        out,
        [
          d[0] * k * r.size[0] * wide,
          d[1] * k * r.size[1],
          d[2] * k * r.size[2] * wide,
        ],
        d.map((v) => size * (1 - Math.abs(v) * 0.62)),
        color,
        2,
        0,
        10,
      );
    }
  }

  function upright(kit, genes, { tall, shape, headSize, armSize }) {
    const { part, coat, shade } = kit;
    const { taper, power } = shape;
    const hip = mix(0.14, 0.33, tall);
    const four = genes.legs > 2,
      pairs = genes.arms / 2;
    const waist = [
      0.2 * shape.x * mix(0.96, 1.08, tall),
      mix(0.14, 0.225, tall) * shape.y + Math.max(0, pairs - 1) * 0.035,
      0.17 * shape.z * (four ? 1.25 : 1),
    ];
    const middle = hip + waist[1] * 0.66;
    const torso = part("torso", [0, middle, 0]);
    blob(
      torso.solid,
      [0, 0, 0],
      waist,
      stripes(genes, coat, shade, 9),
      power,
      taper,
      24,
    );
    decal(
      torso.flat,
      waist,
      power,
      [0, -0.02],
      [0.56 * waist[0], waist[1] * 0.62],
      tint(coat, "#ffffff", 0.6),
      { fine: 2, taper },
    );
    spots(
      torso.flat,
      genes,
      { size: waist, taper, power, belly: true },
      16,
      shade,
    );
    // Half the width of the torso at a height, where 1 is its top.
    const edge = (h) =>
      waist[0] * (1 - taper * h) * (1 - Math.abs(h) ** power) ** (1 / power);
    const thick = mix(0.95, 1.18, tall) * (four ? 0.85 : 1);
    for (let i = 0; i < genes.legs / 2; i++)
      addLegs(kit, genes, i, {
        hip: [
          Math.max(0.09 * thick, edge(-0.6) * 0.55),
          hip,
          four ? 0.1 - i * 0.2 : 0,
        ],
        thick,
        splay: 0,
      });
    const neck = middle + waist[1] * 0.76;
    // Pairs of arms share the side of the torso, and the lowest hands stay
    // off the ground.
    const top = neck - 0.055;
    const step =
      Math.max(0, Math.min((pairs - 1) * 0.1, top - 0.19 * armSize)) /
      Math.max(1, pairs - 1);
    return {
      root: null,
      head: [0, neck + 0.2 * headSize, 0],
      neck: [0, neck, 0],
      collar: [0.195 * mix(1, shape.x, 0.4), 0.175],
      arm: (i) => {
        const y = top - i * step;
        const h = Math.max(-0.7, Math.min(0.7, (y - middle) / waist[1]));
        return [edge(h) * 0.93, y, 0.02 - i * 0.02];
      },
      tail: [0, hip + 0.03, -waist[2] * (1 + taper * 0.4) + 0.07],
      wing: [0.08, neck - 0.08, -waist[2] * 0.82],
      flank: [edge(-0.35) * 0.9, middle - waist[1] * 0.3, -waist[2] * 0.45],
      chest: [0, middle - 0.01, waist[2] + 0.012],
      // The spine from neck to hips, with the way out of the body.
      spine: (t) => {
        const a = mix(0.75, 2.3, t);
        return {
          at: [
            0,
            middle + Math.cos(a) * waist[1],
            -Math.sin(a) * waist[2] * 0.98 * (1 - taper * Math.cos(a)),
          ],
          out: unit([0, Math.cos(a) * 0.6, -Math.sin(a)]),
        };
      },
      shell: {
        at: [0, middle, -waist[2] * 0.72],
        size: [waist[0] * 0.92, waist[1] * 1.02, 0.13],
      },
      ribbon: [0, neck, -0.19],
    };
  }

  function level(kit, genes, { tall, shape, headSize, armSize }) {
    const { part, coat, shade } = kit;
    const pairs = genes.legs / 2;
    const splay = splays[pairs];
    const half = [0, 0.25, 0.3, 0.36, 0.34][pairs] * shape.length;
    const size = [
      0.155 * shape.x * mix(0.94, 1.16, tall),
      0.145 * shape.z * mix(0.94, 1.2, tall),
    ];
    // Round bellies need legs long enough to clear the ground.
    const hip = Math.max(
      mix(0.14, 0.34, tall) * (1 - splay * 0.25),
      size[1] * (1 + Math.abs(shape.taper) * 0.5) - 0.02,
    );
    const y = hip + 0.045;
    // How thick the barrel is at z, rounded at both ends. A pear is heavier
    // behind, and a heavy build has big shoulders.
    const round = shape.power > 3 ? 7 : shape.power < 2.2 ? 2.2 : 3.2;
    const girth = (z) =>
      Math.max(0, 1 - Math.abs(z / half) ** round) ** (1 / 2.2) *
      (1 - shape.taper * (z / half));
    const torso = part("torso", [0, y, 0]);
    tube(
      torso.solid,
      (t) => [0, 0, mix(-half, half, t)],
      (t) => size[0] * girth(mix(-half, half, t)),
      stripes(genes, coat, shade, 13),
      size[1] / size[0],
      [1, 0, 0],
      26,
    );
    spots(
      torso.flat,
      genes,
      { size: [size[0] * 0.96, size[1] * 0.96, half * 0.94] },
      22,
      shade,
    );
    for (let i = 0; i < pairs; i++) {
      const t = pairs === 1 ? 0.5 : i / (pairs - 1);
      const z = mix(half * 0.64, -half * 0.68, t);
      addLegs(kit, genes, i, {
        hip: [size[0] * girth(z) * mix(0.72, 0.88, splay), hip, z],
        thick: [0, 1, 0.86, 0.66, 0.5][pairs] * mix(0.95, 1.2, tall),
        splay,
        fan: (0.5 - t) * 0.3 * splay,
      });
    }
    // The neck lifts the head clear of the back, higher on tall bodies.
    const from = [0, y + 0.03, half * 0.62],
      to = [0, y + mix(0.15, 0.36, tall), half + mix(0.03, 0.1, tall)];
    tube(
      part("neck", [0, 0, 0]).solid,
      line(from, to),
      (t) => mix(0.14, 0.115, t) * mix(1, shape.x, 0.5),
      coat,
      1,
      [1, 0, 0],
      8,
    );
    return {
      root: null,
      head: [0, to[1] + 0.17 * headSize, to[2] + 0.03],
      neck: to,
      collar: [0.175, 0.17],
      arm: (i) => [
        size[0] * 0.9,
        Math.max(y + 0.06 - i * 0.025, 0.25 * armSize),
        half * 0.8 - i * 0.16,
      ],
      tail: [0, y + 0.03, -half + 0.1],
      wing: [0.07, y + size[1] * 0.8, half * 0.12],
      flank: [size[0] * 0.92, y - 0.01, pairs === 1 ? half * 0.5 : 0],
      // On the front of the neck, where it can be seen.
      chest: add(line(from, to)(0.35), [0, -0.02, 0.15]),
      spine: (t) => {
        const z = mix(half * 0.42, -half * 0.86, t);
        return {
          at: [0, y + size[1] * girth(z) * 0.97, z],
          out: unit([0, 1, -t * 0.7]),
        };
      },
      shell: {
        at: [0, y + size[1] * 0.45, -half * 0.12],
        size: [size[0] * 1.08, 0.17, half * 0.76],
      },
      ribbon: [0, to[1], to[2] - 0.17],
    };
  }

  const splays = [0, 0, 0, 0.55, 1];
  const coils = 17;
  function snake(kit, genes, { tall, shape, headSize, armSize }) {
    const { part, coat, shade } = kit;
    const thick = 0.13 * mix(1, shape.x, 0.7) * mix(0.94, 1.12, tall);
    // Round snakes are fat in the middle, as after a big meal, and pear ones
    // nearer the tail.
    const [bulge, place] =
      shape.power < 2.2
        ? [0.55, 0.42]
        : shape.taper > 0.2
          ? [0.5, 0.68]
          : [0, 0];
    const radius = (i) => {
      const t = i / (coils - 1);
      return (
        thick *
        (1 - t ** 2.4 * 0.74) *
        (1 + bulge * Math.exp(-(((t - place) * 6) ** 2)))
      );
    };
    for (let i = 0; i < coils; i++) {
      const r = radius(i);
      const coil = part("coil" + i, [0, r, 0.2 - i * 0.078 * shape.length]);
      const striped = genes.skin === "stripes" && i % 3 === 1;
      blob(
        coil.solid,
        [0, 0, 0],
        [r, r, Math.max(r * 1.1, 0.085 * shape.length)],
        striped ? shade : coat,
        shape.power > 3 ? 4 : 2,
        0,
        16,
      );
      if (genes.skin === "spots" && i % 2 && i < coils - 2)
        blob(
          coil.flat,
          [0, r * 0.82, 0],
          [r * 0.42, r * 0.24, r * 0.42],
          shade,
          2,
          0,
          12,
        );
    }
    // The front rises like a cobra: it leans back, then straightens, so the
    // head sits right on top of the neck.
    const pairs = genes.arms / 2;
    const rise = mix(0.15, 0.5, tall) + Math.max(0, pairs - 1) * 0.08;
    const lift = part("lift", [0, 0, 0], "coil0");
    const path = (t) => [0, rise * t, -0.2 * rise * Math.sin(t * Math.PI) ** 2];
    const neck = (t) => thick * (1 + 0.12 * Math.sin(t * Math.PI));
    tube(
      lift.solid,
      path,
      neck,
      stripes(genes, coat, shade, 9),
      1,
      [1, 0, 0],
      16,
    );
    // Heavy snakes open a hood.
    if (shape.taper < 0)
      blob(
        lift.solid,
        add(path(0.72), [0, 0, -0.03]),
        [thick * 1.9, Math.max(0.12, rise * 0.42), thick * 0.5],
        shade,
        2.2,
        0,
        18,
      );
    // Belly scales up the front.
    const scales = 3 + Math.round(rise * 11);
    for (let i = 0; i < scales; i++) {
      const t = 0.08 + (i / scales) * 0.8,
        p = path(t);
      blob(
        lift.flat,
        [0, p[1], p[2] + neck(t) * 0.7],
        [thick * 0.62, 0.026, thick * 0.4],
        tint(coat, "#ffffff", 0.6),
        2.4,
        0,
        12,
      );
    }
    const step = Math.min(
      0.12,
      Math.max(0, rise - 0.14 * armSize) / Math.max(1, pairs - 1),
    );
    return {
      root: "lift",
      rootHeight: radius(0),
      head: [0, rise + 0.185 * headSize, 0.01],
      neck: [0, rise - 0.03, 0],
      collar: [thick * 1.2, thick * 1.2],
      arm: (i) => {
        const y = Math.max(0.02, rise - 0.05 - i * step);
        return [thick * 0.96, y, path(y / rise)[2] + 0.01];
      },
      tail: [0, 0, 0],
      tailRoot: "coil" + (coils - 1),
      wing: [0.05, rise * 0.8, path(0.8)[2] - thick * 0.7],
      flank: [thick * 0.8, 0, 0],
      flankRoot: "coil3",
      chest: [0, rise * 0.55, path(0.55)[2] + neck(0.55) * 1.13],
      spine: (t, i) => ({
        at: [0, radius(2 + i * 2) * 0.96, 0],
        out: unit([0, 1, -0.2]),
        parent: "coil" + (2 + i * 2),
      }),
      shell: {
        at: [0, thick * 0.75, 0],
        size: [thick * 1.45, 0.14, 0.24],
        parent: "coil5",
      },
      ribbon: [0, rise - 0.03, -thick * 1.1],
    };
  }

  // One pair of legs. Splayed legs rise to a knee and reach out sideways.
  function addLegs(kit, genes, i, { hip, thick, splay, fan = 0 }) {
    const { part, coat, shade, pale } = kit;
    const [x, y, z] = hip;
    const r = 0.076 * thick;
    const sole = 0.05 * thick;
    const skin = genes.skin === "socks" ? shade : coat;
    for (const [end, side] of sides) {
      const leg = part("leg" + end + i, [side * x, y, z]);
      const knee = [
        side * splay * 0.2,
        mix(-(y - sole) * 0.48, 0.1, splay),
        0.008 + fan * 0.6,
      ];
      const foot = [
        side * splay * 0.13,
        -(y - sole) - knee[1],
        0.012 + fan * 0.6,
      ];
      blob(
        leg.solid,
        [0, 0, 0],
        [r * 1.16, r * 1.1, r * 1.24],
        coat,
        2.2,
        0,
        14,
      );
      tube(
        leg.solid,
        line([0, 0, 0], knee),
        (t) => r * mix(1.06, 0.84, t),
        coat,
        1,
        [0, 0, 1],
        5,
      );
      const shin = part("shin" + end + i, knee, "leg" + end + i);
      blob(
        shin.solid,
        [0, 0, 0],
        [r * 0.86, r * 0.86, r * 0.86],
        coat,
        2,
        0,
        12,
      );
      tube(
        shin.solid,
        line([0, 0, 0], foot),
        (t) => r * mix(0.84, genes.feet === "boots" ? 1 : 0.72, t),
        genes.feet === "boots"
          ? (t) => (t > 0.45 ? shade : coat)
          : (t) => (t > 0.4 ? skin : coat),
        1,
        [0, 0, 1],
        8,
      );
      // The ankle keeps the sole level while the leg swings.
      const ankle = part("foot" + end + i, foot, "shin" + end + i);
      const [fx, fy, fz] = [0, 0, 0];
      if (genes.feet === "hooves") {
        tube(
          ankle.solid,
          line([fx, fy + sole * 0.9, fz], [fx, fy - sole * 0.98, fz + 0.012]),
          (t) => r * mix(0.8, 1.14, t),
          "#4a3a4e",
          1,
          [0, 0, 1],
          4,
        );
        blob(
          ankle.solid,
          [fx, fy - sole * 0.8, fz + 0.012],
          [r * 1.12, sole * 0.2, r * 1.12],
          "#4a3a4e",
          2,
          0,
          12,
        );
      } else if (genes.feet === "talons") {
        blob(
          ankle.solid,
          [fx, fy, fz],
          [r * 0.8, sole, r * 0.9],
          skin,
          2.2,
          0,
          12,
        );
        for (const [dx, dz] of [
          [-0.75, 1.5],
          [0, 1.9],
          [0.75, 1.5],
          [0, -1.4],
        ]) {
          const toe = [fx + dx * r, fy - sole * 0.5, fz + dz * r];
          tube(
            ankle.solid,
            line([fx, fy - sole * 0.2, fz], toe),
            () => r * 0.32,
            skin,
            1,
            [0, 1, 0],
            3,
          );
          tube(
            ankle.solid,
            line(toe, add(toe, [dx * r * 0.4, -sole * 0.4, dz * r * 0.5])),
            (t) => r * 0.32 * (1 - t) ** 0.7,
            ivory,
            1,
            [0, 1, 0],
            5,
          );
        }
      } else if (genes.feet === "webbed") {
        blob(ankle.solid, [fx, fy, fz], [r * 0.9, sole, r], skin, 2.2, 0, 12);
        blob(
          ankle.solid,
          [fx, fy - sole * 0.52, fz + r * 1.05],
          [r * 1.7, sole * 0.45, r * 1.5],
          shade,
          2,
          0,
          16,
        );
        for (const toe of [-1, 0, 1])
          blob(
            ankle.solid,
            [
              fx + toe * r * 1.2,
              fy - sole * 0.45,
              fz + r * (2.35 - Math.abs(toe) * 0.5),
            ],
            [r * 0.36, sole * 0.52, r * 0.5],
            pale,
            2,
            0,
            10,
          );
      } else {
        blob(
          ankle.solid,
          [fx, fy, fz + 0.022 * thick],
          [r * 1.08, sole, r * 1.42],
          genes.feet === "boots" ? shade : skin,
          2.5,
          0.14,
          14,
        );
        if (genes.feet === "paws")
          for (const toe of [-1, 0, 1])
            blob(
              ankle.solid,
              [
                fx + toe * r * 0.64,
                fy - sole * 0.34,
                fz + r * 1.52 - Math.abs(toe) * r * 0.18,
              ],
              [r * 0.4, sole * 0.62, r * 0.46],
              pale,
              2.2,
              0,
              8,
            );
      }
      // Anklets come with the shoulder pads.
      if (kit.stage >= 3)
        ring(
          shin.solid,
          line([0, 0, 0], foot)(0.5),
          [r * 0.95, r * 0.95],
          r * 0.24,
          kit.rim,
          14,
        );
    }
  }

  const lengths = { short: 0.55, medium: 1, long: 1.65, "extra long": 2.4 };
  // Each pair of arms opens in its own direction, so all of them can be seen.
  const fans = [[], [0.12], [1.4, 0.2], [1.75, 0.95, 0.15]];
  function addArms(kit, genes, body, size, parts) {
    const fan = fans[genes.arms / 2],
      mantis = genes.armShape === "mantis";
    // Many long arms would tangle, so they are a little shorter.
    const long =
      1 + (lengths[genes.armLength] - 1) * [1, 1, 0.8, 0.6][fan.length];
    let below = -Infinity;
    // From the lowest pair up, each one opens more than the last.
    for (let i = fan.length - 1; i >= 0; i--) {
      const [x, y, z] = body.arm(i);
      const pair = sides.map(([end, side]) => {
        const start = parts.length;
        const arm = kit.part("arm" + end + i, [side * x, y, z], body.root);
        if (genes.armShape === "hands")
          pinmonBody.addArm({ ...kit, long }, arm, end + i, side);
        else limb({ ...kit, long }, genes.armShape, arm, end + i, side);
        resize(parts, arm.name, size);
        const fore = parts[start + 1];
        // Raised arms bend up at the elbow. A mantis holds its arms forward,
        // with the blades hanging from the elbows.
        const bend = i === 0 && fan.length === 2 ? 0.45 : 0.1;
        fore.rest = [
          mantis ? 1.25 : -0.3,
          0,
          fan.length > 1 && i === 0 ? side * bend : 0,
        ];
        return { arm, fore, side };
      });
      // Long arms open until the hands clear the ground.
      let open = Math.max(fan[i], below + 0.55);
      const { arm, fore, side } = pair[1];
      for (; open < 1.5; open += 0.08) {
        arm.rest = [mantis ? -1.75 : 0, 0, side * open];
        if (
          lowest([{ ...arm, parent: null }, fore]) >
          0.02 - (body.rootHeight ?? 0)
        )
          break;
      }
      below = open;
      for (const each of pair)
        each.arm.rest = [mantis ? -1.75 : 0, 0, each.side * open];
    }
  }
  function lowest(parts) {
    let low = Infinity;
    const placed = pinmonBody.arrange(parts, identity, {});
    for (const [i, m] of placed.entries()) {
      const { solid } = parts[i];
      for (let k = 0; k < solid.length; k += 27)
        low = Math.min(
          low,
          m[1] * solid[k] + m[5] * solid[k + 1] + m[9] * solid[k + 2] + m[13],
        );
    }
    return low;
  }
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  // Arms that are not hands: an upper arm, an elbow, and what the kind needs.
  function limb(kit, kind, arm, end, side) {
    const { part, stage, coat, shade, accent, pale, long, plate, cuff, rim } =
      kit;
    const out = arm.solid;
    // How thick the arm is at the shoulder, elbow and wrist.
    const [top, middle, wrist] = {
      monkey: [0.046, 0.036, 0.034],
      sloth: [0.062, 0.056, 0.054],
      flipper: [0.055, 0.082, 0.05],
      pincer: [0.038, 0.032, 0.036],
      mantis: [0.034, 0.05, 0.04],
      bug: [0.028, 0.02, 0.016],
    }[kind];
    const elbow = [side * 0.05, -0.084 * long, -0.004],
      hand = [side * 0.018, -0.08 * long, 0.02];
    const flat = kind === "flipper" ? 0.42 : 1;
    const along = kind === "flipper" ? [0, 0, 1] : [1, 0, 0];
    blob(out, [0, 0, 0], [top, top, top * 1.05], coat, 2, 0, 14);
    tube(
      out,
      line([0, 0, 0], elbow),
      (t) =>
        mix(top, middle, t) +
        (kind === "mantis" ? 0.014 * Math.sin(t * Math.PI) : 0),
      coat,
      flat,
      along,
      6,
    );
    const fore = part("fore" + end, elbow, "arm" + end).solid;
    const joint = kind === "bug" ? accent : coat;
    const ball = kind === "bug" ? middle * 1.5 : middle;
    if (kind !== "flipper")
      blob(fore, [0, 0, 0], [ball, ball, ball], joint, 2, 0, 12);
    if (kind !== "mantis" && kind !== "flipper")
      tube(
        fore,
        line([0, 0, 0], hand),
        (t) => mix(middle, wrist, t),
        kind === "sloth" ? (t) => (t > 0.75 ? shade : coat) : coat,
        1,
        along,
        8,
      );
    const claw = (from, bend, length, r, color) =>
      tube(
        fore,
        (t) =>
          add(from, [bend[0] * t * t, -length * t, bend[1] * Math.sin(t * 2)]),
        (t) => r * (1 - t) ** 0.6,
        color,
        1,
        [1, 0, 0],
        8,
      );
    if (kind === "monkey") {
      // A long palm with four long fingers and a thumb.
      const palm = add(hand, [0, -0.026, 0.004]);
      blob(fore, palm, [0.034, 0.046, 0.05], pale, 2.3, 0, 14);
      for (const i of [-1.5, -0.5, 0.5, 1.5])
        tube(
          fore,
          (t) =>
            add(palm, [-side * 0.03 * t * t, -0.03 - 0.075 * t, i * 0.025]),
          (t) => 0.0155 * (1 - t ** 5) ** 0.5,
          pale,
          1,
          [1, 0, 0],
          7,
        );
      tube(
        fore,
        (t) =>
          add(palm, [-side * 0.02 * t, 0.006 - 0.035 * t, 0.04 + 0.035 * t]),
        (t) => 0.017 * (1 - t ** 5) ** 0.5,
        pale,
        1,
        [1, 0, 0],
        6,
      );
    } else if (kind === "sloth") {
      // Shaggy fur along the forearm, and three hooked claws.
      for (let i = 0; i < 4; i++) {
        const at = scale(hand, 0.15 + i * 0.2);
        tube(
          fore,
          line(at, add(at, [side * 0.075, -0.06, -0.02])),
          (t) => 0.038 * (1 - t) ** 0.8,
          i % 2 ? shade : coat,
          0.8,
          [0, 0, 1],
          5,
        );
      }
      blob(fore, hand, [0.054, 0.048, 0.056], shade, 2.2, 0, 14);
      for (const i of [-1, 0, 1])
        claw(
          add(hand, [0, -0.03, i * 0.032]),
          [-side * 0.05, 0.012],
          0.12,
          0.016,
          ivory,
        );
    } else if (kind === "flipper")
      // One flat paddle, like a penguin's wing.
      tube(
        fore,
        (t) => add(scale(hand, t * 2.3), [side * 0.02 * t * t, 0, 0]),
        (t) => (middle + 0.012 * Math.sin(t * 3)) * (1 - t ** 4) ** 0.5,
        (t) => (t > 0.72 ? shade : coat),
        flat,
        along,
        14,
      );
    else if (kind === "pincer") {
      // A crab's claw, open to the front.
      const palm = add(hand, [0, -0.045, 0]);
      blob(fore, palm, [0.075, 0.072, 0.045], shade, 2.2, 0, 16);
      for (const [way, r, length] of [
        [side, 0.046, 0.16],
        [-side, 0.034, 0.13],
      ])
        tube(
          fore,
          (t) =>
            add(palm, [
              way * (0.036 + 0.05 * Math.sin(t * 2.7)),
              -0.03 - length * t,
              0,
            ]),
          (t) => r * (1 - t) ** 0.6,
          (t) => (t > 0.7 ? accent : shade),
          0.8,
          [1, 0, 0],
          10,
        );
    } else if (kind === "mantis") {
      // A folding blade with a row of spikes.
      const size = 0.15 + 0.08 * long;
      const path = (t) => [0, -size * t, 0.05 * Math.sin(t * 3)];
      tube(
        fore,
        path,
        (t) => 0.05 * (1 - t) ** 0.55,
        (t) => (t > 0.6 ? accent : shade),
        0.6,
        [1, 0, 0],
        14,
      );
      for (let i = 0; i < 5; i++) {
        const at = path(0.14 + i * 0.15);
        tube(
          fore,
          line(at, add(at, [-side * (0.08 - i * 0.011), -0.025, 0])),
          (t) => 0.014 * (1 - t) ** 0.8,
          ivory,
          1,
          [1, 0, 0],
          4,
        );
      }
    } else {
      // Bristles, and a foot that ends in two hooks.
      for (let i = 1; i <= 3; i++) {
        const at = scale(hand, i * 0.25);
        tube(
          fore,
          line(at, add(at, [side * 0.035, -0.02, 0])),
          (t) => 0.007 * (1 - t) ** 0.7,
          shade,
          1,
          [0, 0, 1],
          3,
        );
      }
      blob(fore, hand, [0.024, 0.03, 0.024], accent, 2, 0, 10);
      for (const way of [-1, 1])
        tube(
          fore,
          (t) =>
            add(hand, [0, -0.015 - 0.06 * t, way * 0.034 * Math.sin(t * 2.6)]),
          (t) => 0.013 * (1 - t) ** 0.6,
          shade,
          1,
          [1, 0, 0],
          7,
        );
    }
    // The same cuffs and shoulder pads that hands wear.
    if (stage >= 2)
      ring(
        kind === "mantis" ? out : fore,
        kind === "mantis" ? scale(elbow, 0.75) : scale(hand, 0.7),
        [wrist * 1.12, wrist * 1.12],
        0.013,
        stage >= 3 ? rim : cuff,
        16,
      );
    if (stage >= 3) {
      const at = [side * 0.022, 0.02, 0];
      blob(out, at, [0.082, 0.058, 0.088], plate, 2.4, 0.15, 16);
      ring(out, add(at, [0, -0.032, 0]), [0.08, 0.086], 0.013, rim, 20);
    }
  }

  // Ears beyond the four that every pinmon can have.
  function ear(kind, side, { coat, shade, accent }) {
    const solid = [],
      flat = [];
    const inner = tint(shade, "#ffffff", 0.25);
    if (kind === "elephant") {
      blob(
        solid,
        [side * 0.27, -0.13, -0.05],
        [0.2, 0.235, 0.03],
        coat,
        2.2,
        -0.24,
        22,
      );
      blob(
        flat,
        [side * 0.28, -0.12, -0.03],
        [0.145, 0.175, 0.024],
        inner,
        2.2,
        -0.24,
        18,
      );
    } else if (kind === "hippo") {
      blob(
        solid,
        [side * 0.05, 0.05, 0],
        [0.062, 0.068, 0.042],
        coat,
        2,
        0,
        16,
      );
      blob(
        flat,
        [side * 0.05, 0.052, 0.026],
        [0.036, 0.04, 0.026],
        inner,
        2,
        0,
        12,
      );
    } else if (kind === "rabbit") {
      const path = (t) => [side * (0.02 + 0.13 * t), 0.52 * t, -0.12 * t * t];
      const width = (t) =>
        (0.055 + 0.04 * Math.sin(t * 2.6)) * (1 - t ** 6) ** 0.5;
      tube(solid, path, width, coat, 0.5, [1, 0, 0], 18);
      tube(
        flat,
        (t) => add(path(0.12 + t * 0.74), [0, 0, 0.026]),
        (t) => width(0.12 + t * 0.74) * 0.6 * (1 - (t * 2 - 1) ** 4) ** 0.5,
        inner,
        0.5,
        [1, 0, 0],
        12,
      );
    } else if (kind === "fin")
      for (const [a, long] of [
        [0.85, 0.3],
        [0.3, 0.32],
        [-0.25, 0.24],
      ])
        tube(
          solid,
          (t) => [
            side * (0.1 + Math.cos(a) * long * t),
            -0.12 + Math.sin(a) * long * t,
            -0.02 - 0.09 * t,
          ],
          (t) => 0.082 * Math.sin(Math.PI * (0.2 + t * 0.8)) ** 0.7,
          (t) => (t > 0.72 ? accent : shade),
          0.18,
          [0, 1, 0],
          10,
        );
    else if (kind === "gills")
      for (const [a, long] of [
        [0.95, 0.27],
        [0.35, 0.3],
        [-0.2, 0.25],
      ]) {
        const path = (t) => [
          side * (0.09 + Math.cos(a) * long * t),
          -0.12 + Math.sin(a) * long * t + 0.07 * t * t,
          -0.03 - 0.05 * t,
        ];
        tube(
          solid,
          path,
          (t) => 0.028 * (1 - t * 0.6),
          accent,
          1,
          [0, 0, 1],
          8,
        );
        for (let i = 1; i <= 4; i++)
          for (const way of [-1, 1])
            tube(
              solid,
              line(
                path(i / 4),
                add(path(i / 4), [
                  side * (0.055 - way * Math.sin(a) * 0.05),
                  0.02 + way * Math.cos(a) * 0.055,
                  0,
                ]),
              ),
              (t) => 0.02 * (1 - t) ** 0.6,
              tint(accent, "#ffffff", 0.25),
              1,
              [0, 0, 1],
              4,
            );
      }
    else return;
    return { solid, flat };
  }

  function addHorns({ part, accent }, kind, skull) {
    if (kind === "none") return;
    const horn = part("horns", [0, skull[1] * 0.86, 0.02], "head");
    const spike = (from, bend, length, r) =>
      tube(
        horn.solid,
        (t) => [
          from[0] + bend[0] * t * t,
          from[1] + length * t,
          from[2] + bend[1] * t * t,
        ],
        (t) => r * (1 - t) ** 0.8,
        (t) => (Math.floor(t * 9) % 3 === 2 ? accent : ivory),
        1,
        [1, 0, 0],
        9,
      );
    if (kind === "single") spike([0, 0, 0.1], [0, 0.09], 0.25, 0.042);
    if (kind === "pair")
      for (const s of [-1, 1])
        spike([s * 0.065, 0, 0.09], [s * 0.03, -0.12], 0.19, 0.034);
    if (kind === "antlers")
      for (const s of [-1, 1]) {
        const stem = (t) => [
          s * (0.05 + 0.1 * t),
          0.3 * t,
          0.04 + 0.05 * Math.sin(t * 3),
        ];
        tube(
          horn.solid,
          stem,
          (t) => 0.021 * (1 - t * 0.6),
          ivory,
          1,
          [0, 0, 1],
          8,
        );
        for (const [t, out] of [
          [0.45, 0.1],
          [0.75, -0.07],
        ])
          tube(
            horn.solid,
            line(stem(t), add(stem(t), [s * out, 0.09, 0.03])),
            (k) => 0.016 * (1 - k * 0.7),
            ivory,
            1,
            [0, 0, 1],
            4,
          );
      }
  }

  // Up to nine tails spread like a fan.
  function addTails(kit, genes, body) {
    const { part, coat, shade, accent, pale } = kit;
    const n = genes.tails;
    const reach =
      { small: 0.62, medium: 1, long: 1.65 }[genes.tailLength] *
      (body.tailRoot ? 0.7 : 1) *
      (n > 5 ? 0.84 : n > 2 ? 0.92 : 1);
    // Long tails get only a little thicker.
    const s = reach ** 0.4 * (n > 5 ? 0.66 : n > 2 ? 0.82 : 1);
    for (let i = 0; i < n; i++) {
      const spread = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      const yaw = spread * Math.min(1.5, 0.35 + n * 0.15);
      const row = n > 4 && i % 2 ? 0.45 : 1;
      const up = row * (1 + (1 - Math.abs(spread)) * (n > 2 ? 0.55 : 0));
      const tail = part("tail" + i, body.tail, body.tailRoot ?? body.root);
      const out = (back, height, aside = 0) => [
        (Math.sin(yaw) * back + Math.cos(yaw) * aside) * reach,
        height * reach * up,
        (-Math.cos(yaw) * back + Math.sin(yaw) * aside) * reach,
      ];
      const side = [Math.cos(yaw), 0, Math.sin(yaw)];
      const limb = (path, width, color = coat, flat = 1, fine = 16) =>
        tube(tail.solid, path, (t) => width(t) * s, color, flat, side, fine);
      const ball = (at, r, color, power = 2) =>
        blob(tail.solid, at, scale(r, s), color, power, 0, 12);
      const end = (t) => (1 - t ** 6) ** 0.5;
      const tip = (t) =>
        (genes.pattern % 2 ? t > 0.7 : t > 0.4 && Math.floor(t * 7) % 2)
          ? accent
          : coat;
      const shapes = {
        curl: () =>
          limb(
            (t) => out(0.27 * Math.sin(t * 2.1), 0.02 + 0.27 * t ** 1.8),
            (t) => (0.05 + 0.024 * Math.sin(t * 2.5)) * end(t),
            tip,
            1,
            20,
          ),
        fluffy: () =>
          limb(
            (t) => out(0.3 * Math.sin(t * 1.75), 0.02 + 0.34 * t ** 1.8),
            (t) =>
              (0.03 + 0.075 * Math.sin(Math.PI * t ** 0.8) ** 0.9) * end(t),
            tip,
            1,
            20,
          ),
        whip: () => {
          const path = (t) =>
            out(0.44 * t, 0.02 + 0.16 * Math.sin(t * 4.2) * t + 0.12 * t);
          limb(path, (t) => 0.036 - 0.018 * t);
          ball(path(1), [0.05, 0.058, 0.05], accent);
        },
        blade: () => {
          limb(
            (t) => out(0.36 * t, 0.02 + 0.2 * t * t),
            (t) => 0.038 * (1 - t * 0.45),
          );
          limb(
            (t) => out(0.34 + 0.19 * t, 0.2 + 0.17 * t),
            (t) => 0.082 * Math.sin(Math.PI * (0.12 + t * 0.88)) ** 0.8,
            (t) => (t > 0.6 ? accent : shade),
            0.32,
          );
        },
        // Thick at the body and dragging low, like a crocodile's.
        lizard: () =>
          limb(
            (t) =>
              out(
                0.56 * t,
                0.01 -
                  (body.tailRoot ? 0 : 0.05) * Math.sin(t * 3) +
                  0.09 * t ** 3,
              ),
            (t) => (body.tailRoot ? 0.05 : 0.092) * (1 - t) ** 0.75 + 0.006,
            (t) => (Math.floor(t * 9) % 2 && t > 0.15 ? shade : coat),
            1,
            20,
          ),
        arrow: () => {
          const path = (t) => out(0.42 * t, 0.02 + 0.3 * t * t);
          limb(path, (t) => 0.032 - 0.014 * t);
          limb(
            (t) => add(path(0.95), scale(out(0.13, 0.13), t)),
            (t) => 0.088 * Math.min(1, t * 7) * (1 - t) ** 0.85,
            accent,
            0.3,
            14,
          );
        },
        club: () => {
          const path = (t) => out(0.42 * t, 0.02 + 0.17 * t * t);
          limb(path, (t) => 0.052 - 0.02 * t);
          ball(path(1.08), [0.092, 0.08, 0.092], shade, 2.4);
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const way = [Math.cos(a), k % 2 ? 0.45 : -0.1, Math.sin(a)];
            tube(
              tail.solid,
              line(
                add(path(1.08), scale(way, 0.06 * s)),
                add(path(1.08), scale(way, 0.145 * s)),
              ),
              (t) => 0.03 * s * (1 - t) ** 0.9,
              ivory,
              1,
              [0, 0.3, 1],
              4,
            );
          }
        },
        // Beads that arch over the back and end in a sting.
        stinger: () => {
          const path = (t) =>
            out(
              0.25 * Math.sin(t * 2.7),
              0.02 + 0.23 * (1 - Math.cos(t * 2.7)),
            );
          const beads = Math.ceil((7 * reach * Math.max(1, up)) / s);
          for (let k = 0; k < beads; k++) {
            const r = 0.056 - (k / beads) * 0.024;
            ball(path(k / beads), [r, r, r], k % 2 ? shade : coat);
          }
          ball(path(1), [0.05, 0.05, 0.05], accent);
          limb(
            (t) => add(path(1), scale(out(-0.13, -0.05 * t), t)),
            (t) => 0.034 * (1 - t) ** 0.8,
            accent,
            1,
            8,
          );
        },
        plume: () => {
          const feathers = n > 2 ? [0] : [-1, 0, 1];
          for (const k of feathers) {
            const path = (t) =>
              out(
                0.4 * Math.sin(t * 1.5),
                0.02 + 0.46 * t ** 1.5,
                k * 0.24 * t,
              );
            limb(
              path,
              (t) =>
                (0.018 + 0.066 * Math.max(0, Math.sin(t * 3 - 0.6))) * end(t),
              (t) => (t > 0.55 ? shade : pale),
              0.24,
              18,
            );
            ball(path(0.84), [0.04, 0.044, 0.034], accent);
          }
        },
        // A whale's tail: flat, with two lobes.
        fluke: () => {
          const path = (t) => out(0.4 * t, 0.01 + 0.14 * t * t);
          limb(path, (t) => 0.078 * (1 - t) ** 0.7 + 0.022);
          for (const lobe of [-1, 1])
            tube(
              tail.solid,
              (t) =>
                add(
                  path(0.97),
                  scale(out(0.02 + 0.13 * t * t, 0.03 * t, lobe * 0.24 * t), 1),
                ),
              (t) => 0.07 * s * Math.sin(Math.PI * (0.28 + t * 0.72)) ** 0.8,
              (t) => (t > 0.72 ? accent : shade),
              0.28,
              [-Math.sin(yaw), 0, Math.cos(yaw)],
              12,
            );
        },
      };
      shapes[genes.tailShape]();
    }
  }

  // A sail along the back, and a pair of flippers.
  function addFins(kit, genes, body) {
    const { part, stage, coat, shade, accent, glow } = kit;
    const tip = stage === 4 ? glow : accent;
    if (genes.fins !== "side")
      for (let i = 0; i < 6; i++) {
        const { at, out, parent } = body.spine(i / 5, i);
        const long = 0.2 * Math.sin(Math.PI * (0.24 + i * 0.12)) + 0.02;
        tube(
          part("sail" + i, at, parent ?? body.root).solid,
          (t) => add(scale(out, mix(-0.03, long, t)), [0, 0, -0.06 * t * t]),
          (t) => 0.085 * Math.sin(Math.PI * (0.3 + t * 0.7)) ** 0.7,
          (t) => (t > 0.7 ? tip : shade),
          0.16,
          [0, -out[2], out[1]],
          9,
        );
      }
    if (genes.fins !== "sail")
      for (const [end, side] of sides) {
        const [x, y, z] = body.flank;
        const flip = part(
          "flip" + end,
          [side * x, y, z],
          body.flankRoot ?? body.root,
        );
        // One smooth paddle that sweeps back.
        tube(
          flip.solid,
          (t) => [
            side * 0.27 * Math.sin(t * 1.4),
            0.02 + 0.05 * Math.sin(t * 3),
            -0.24 * t * t,
          ],
          (t) => (0.045 + 0.075 * Math.sin(t * 2.6)) * (1 - t ** 5) ** 0.5,
          (t) => (t > 0.76 ? tip : t > 0.2 ? shade : coat),
          0.2,
          [0, 0, 1],
          16,
        );
      }
  }

  // Wings grow at every stage.
  function addWings(kit, genes, body) {
    const { part, stage, coat, shade, accent, pale, rim, glow } = kit;
    const span = [0.36, 0.42, 0.52, 0.58, 0.64][stage];
    const tip = stage === 4 ? glow : accent;
    const [x, y, z] = body.wing;
    for (const [end, side] of sides) {
      const wing = part("wing" + end, [side * x, y, z], body.root);
      blob(wing.solid, [0, 0, 0], [0.045, 0.05, 0.045], shade, 2, 0, 12);
      if (genes.wings === "feather")
        for (let i = 0; i < 6; i++) {
          const a = 0.95 - i * 0.3,
            long = span * (1 - i * 0.09);
          tube(
            wing.solid,
            (t) => [
              side * Math.cos(a) * long * t,
              Math.sin(a) * long * t + 0.05 * Math.sin(t * 3),
              -0.02 - 0.09 * t - i * 0.006,
            ],
            (t) => 0.064 * Math.sin(Math.PI * (0.2 + t * 0.8)) ** 0.75,
            (t) => (t > 0.74 ? tip : i % 2 ? light : pale),
            0.24,
            [0, 1, 0],
            10,
          );
        }
      else if (genes.wings === "bat") {
        const top = (u) => [
          side * span * u,
          span * (0.5 * Math.sin(u * 2.5) + 0.12),
          -0.03 - 0.13 * u,
        ];
        tube(
          wing.solid,
          (t) => scale(top(t), Math.min(1, t * 4)),
          (t) => 0.026 * (1 - t * 0.7),
          shade,
          1,
          [0, 0, 1],
          14,
        );
        const drop = (u) =>
          span *
          (0.74 - 0.5 * u) *
          (0.72 + 0.28 * Math.abs(Math.cos(u * Math.PI * 3)));
        const skin = (u, v) =>
          add(top(u), [0, -v * drop(u), -0.02 * Math.sin(v * 3)]);
        for (const face of [1, -1])
          surface(
            wing.flat,
            (u, v) => add(skin(u, v), [0, 0, face * 0.004]),
            24,
            5,
            stage === 4 ? glow : tint(shade, accent, 0.55),
            (v) => [side * span * 0.5, 0, -face * 3],
          );
        for (const u of [1 / 3, 2 / 3, 0.985])
          tube(
            wing.solid,
            (t) => skin(u, t),
            (t) => 0.013 * (1 - t * 0.6),
            shade,
            1,
            [0, 0, 1],
            6,
          );
      } else
        for (const [a, long, fat] of [
          [0.62, span, 0.115],
          [-0.18, span * 0.74, 0.09],
        ]) {
          tube(
            wing.solid,
            (t) => [
              side * Math.cos(a) * long * t,
              Math.sin(a) * long * t,
              -0.02 - 0.06 * t,
            ],
            (t) => fat * Math.sin(Math.PI * (0.06 + t * 0.94)) ** 0.6,
            (t) =>
              t > 0.82
                ? tip
                : t > 0.3 && t < 0.42
                  ? rim
                  : tint(coat, "#ffffff", 0.75),
            0.1,
            [0, 1, 0],
            16,
          );
        }
    }
  }

  function addBack(kit, genes, body) {
    const { part, shade, accent, rim } = kit;
    if (genes.back === "spikes")
      for (let i = 0; i < 5; i++) {
        const { at, out, parent } = body.spine(i / 4, i);
        const spike = part("spike" + i, at, parent ?? body.root);
        const long = 0.13 * (1 - Math.abs(i - 1.6) * 0.16);
        tube(
          spike.solid,
          line(scale(out, -0.03), scale(out, long)),
          (t) => 0.05 * (1 - t) ** 0.9,
          (t) => (t > 0.6 ? rim : accent),
          0.6,
          [0, 0.3, 1],
          6,
        );
      }
    // Wings need the room that a shell takes.
    if (genes.back === "shell" && genes.wings === "none") {
      const { at, size, parent } = body.shell;
      const shell = part("shell", at, parent ?? body.root);
      blob(shell.solid, [0, 0, 0], size, shade, 2.2, 0, 22);
      const flat = size[2] < size[1];
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * Math.PI * 2,
          k = i === 6 ? 0 : 0.62;
        const u = Math.cos(a) * k,
          v = Math.sin(a) * k,
          w = Math.sqrt(1 - u * u - v * v) * 0.97;
        const p = flat
          ? [u * size[0], v * size[1], -w * size[2]]
          : [u * size[0], w * size[1], v * size[2]];
        blob(
          shell.flat,
          p,
          flat ? [0.05, 0.05, 0.022] : [0.05, 0.022, 0.05],
          accent,
          2.4,
          0,
          10,
        );
      }
    }
  }

  // The sign of an element, about 0.1 tall: a spark, leaf, flame, drop,
  // swirl or wisp. Lean is the way it points.
  function emblem(out, element, at, k = 1, lean = [0, 1, 0]) {
    const side = Math.abs(lean[0]) > 0.7 ? [0, 0, 1] : [1, 0, 0];
    const petal = (width, color, flat = 1, sway = 0) =>
      tube(
        out,
        (t) =>
          add(
            add(at, lean, (t - 0.4) * 0.13 * k),
            side,
            sway * k * Math.sin(t * 5) * t,
          ),
        (t) => width(t) * k,
        color,
        flat,
        side,
        10,
      );
    // Round at the bottom and pointed at the top.
    const drop = (t) => 0.043 * Math.sin(Math.PI * t ** 0.55) ** 0.85;
    if (element === "earth")
      petal(
        (t) => 0.04 * Math.sin(Math.PI * t ** 0.8) ** 0.8,
        (t) => (t < 0.3 ? "#557a2c" : "#a4d84f"),
        0.35,
      );
    else if (element === "fire")
      petal(
        drop,
        (t) => (t < 0.36 ? "#ffd75a" : t < 0.7 ? "#ff8a2b" : "#e23a24"),
        0.9,
        0.02,
      );
    else if (element === "water") {
      petal(drop, "#43aef5");
      blob(
        out,
        add(at, [-0.016 * k, -0.006 * k, 0.03 * k]),
        scale([0.01, 0.014, 0.01], k),
        light,
        2,
        0,
        8,
      );
    } else if (element === "wind")
      tube(
        out,
        (t) => {
          const a = t * 8.5,
            r = (0.012 + 0.046 * t) * k;
          return add(at, [Math.cos(a) * r, Math.sin(a) * r, 0]);
        },
        (t) => 0.012 * k * (0.5 + Math.sin(t * Math.PI)),
        "#d8fff2",
        1,
        [0, 0, 1],
        24,
      );
    else if (element === "spirit") {
      // A small ghost light with a curling tail.
      petal(
        (t) => 0.046 * Math.sin(Math.PI * t ** 0.5) ** 0.8,
        (t) => (t < 0.45 ? "#f5bcff" : "#a46bf0"),
        1,
        0.035,
      );
      for (const eye of [-1, 1])
        blob(
          out,
          add(at, [eye * 0.015 * k, -0.02 * k, 0.04 * k]),
          scale([0.007, 0.011, 0.007], k),
          "#3b2368",
          2,
          0,
          8,
        );
    } else blob(out, at, scale([0.036, 0.05, 0.03], k), gold, 0.9, 0, 10);
  }

  // Stage 1: something to wear around the neck.
  function addCollar(kit, body) {
    const { part, stage, element, main, dark, glow } = kit;
    const collar = part("scarf", body.neck, body.root);
    const [rx, rz] = body.collar;
    const around = (n, each) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.PI / 2;
        each([Math.cos(a) * rx, 0, Math.sin(a) * rz], i, [
          Math.cos(a),
          0,
          Math.sin(a),
        ]);
      }
    };
    const front = [0, -0.1, rz + 0.02];
    if (element === "earth") {
      ring(collar.solid, [0, 0, 0], [rx, rz], 0.03, "#74533a");
      around(12, (at, i, out) =>
        tube(
          collar.solid,
          (t) => add(add(at, out, 0.01 + t * 0.09), [0, 0.03 - t * 0.07, 0]),
          (t) => 0.045 * Math.sin(Math.PI * (0.15 + t * 0.85)) ** 0.8,
          i % 2 ? main : dark,
          0.35,
          [-out[2], 0, out[0]],
          7,
        ),
      );
      blob(collar.solid, front, [0.034, 0.034, 0.026], "#ffb3d1", 1.4, 0, 12);
    } else if (element === "fire") {
      ring(collar.solid, [0, 0, 0], [rx, rz], 0.036, dark);
      around(11, (at, i, out) =>
        emblem(
          collar.solid,
          element,
          add(add(at, out, 0.045), [0, -0.005, 0]),
          0.85,
          unit([out[0], 0.35, out[2]]),
        ),
      );
    } else if (element === "water" || element === "spirit") {
      const beads = element === "spirit" ? [main, dark] : ["#f4fbff", glow];
      around(14, (at, i) =>
        blob(collar.solid, at, [0.044, 0.044, 0.044], beads[i % 2], 2, 0, 12),
      );
      emblem(collar.solid, element, front, 1.05);
    } else {
      ring(collar.solid, [0, 0, 0], [rx, rz], 0.05, main);
      emblem(
        collar.solid,
        element,
        [element === "wind" ? 0 : 0.07, -0.005, rz + 0.055],
        0.75,
      );
    }
    // Neutral and wind pinmons wear a scarf that flies behind them.
    if (element !== "neutral" && element !== "wind") return;
    const longer = element === "wind" ? 1.4 : 1;
    const ribbon = (name, x, length, color) =>
      tube(
        part(name, add(body.ribbon, [x, 0, 0]), body.root).solid,
        (t) => [
          Math.sign(x) * t * 0.06,
          0.03 * Math.sin(t * 5) - 0.05 * t,
          -t * length * longer,
        ],
        (t) => 0.035 + t * 0.03,
        (t) => (t > 0.8 ? (longer > 1 ? dark : "#ffca7e") : color),
        0.22,
        [1, 0, 0],
        10,
      );
    ribbon("ribbonL", -0.05, 0.34, main);
    if (stage >= 3 || longer > 1) ribbon("ribbonR", 0.05, 0.28, dark);
  }

  // Stage 2: charms that circle the pinmon, with every element it knows.
  function addCharms({ part }, body, known) {
    const count = [0, 3, 4][known.length] ?? known.length;
    const orbit = part("orbit", add(body.neck, [0, -0.06, 0]), body.root);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.5;
      const at = [Math.cos(a) * 0.5, ((i % 3) - 1) * 0.07, Math.sin(a) * 0.5];
      emblem(orbit.solid, known[i % known.length], at, 1.15);
    }
  }

  // Stage 4: a crown that floats over the head.
  function addCrown(kit, skull) {
    const { part, element, main, dark, glow } = kit;
    if (element === "neutral") return pinmonBody.addHalo(kit, skull);
    const crown = part("halo", [0, skull[1] + 0.31, -0.02], "head").solid;
    const around = (n, r, each) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        each([Math.cos(a) * r, 0, Math.sin(a) * r], i);
      }
    };
    if (element === "wind") {
      for (const [y, r, color] of [
        [-0.03, 0.09, dark],
        [0.025, 0.14, main],
        [0.08, 0.19, glow],
      ])
        ring(crown, [r * 0.12, y, 0], [r, r], 0.016, color, 26);
      return;
    }
    ring(
      ...[crown, [0, 0, 0], [0.16, 0.16], 0.02],
      element === "earth" ? "#74533a" : element === "fire" ? dark : main,
      30,
    );
    if (element === "earth")
      around(7, 0.16, (at, i) => {
        // Crystals between leaves.
        const long = i % 2 ? 0.09 : 0.15;
        tube(
          crown,
          line(at, add(at, [at[0] * 0.25, long, at[2] * 0.25])),
          (t) => 0.034 * (1 - t ** 3) ** 0.8,
          i % 2 ? main : glow,
          0.8,
          [1, 0, 0],
          5,
        );
      });
    else if (element === "fire")
      around(8, 0.16, (at, i) =>
        emblem(crown, element, add(at, [0, 0.05, 0]), i % 2 ? 1 : 1.5),
      );
    else if (element === "water")
      around(6, 0.16, (at, i) =>
        emblem(crown, element, add(at, [0, i % 2 ? 0.03 : 0.07, 0]), 1.1),
      );
    else {
      ring(crown, [0, 0.05, 0], [0.11, 0.11], 0.012, glow, 24);
      around(5, 0.16, (at) =>
        blob(
          crown,
          add(at, [0, 0.03, 0]),
          [0.03, 0.045, 0.03],
          glow,
          1.2,
          0,
          10,
        ),
      );
    }
  }

  // Joint angles. It reuses the shared pose for heads, ears, scarf and halo.
  function pose(genes, time, walking, calm) {
    if (calm) return {};
    const s = Math.sin,
      t = time / 1000,
      w = t * (genes.legs > 4 ? 13 : 10) * (1.15 - genes.height * 0.04);
    const angles = pinmonBody.pose(time, walking, false);
    const pairs = genes.legs / 2,
      upright = genes.orientation === "vertical";
    const splay = upright ? 0 : splays[pairs];
    if (walking) {
      const lift = genes.legs === 2 ? 0.05 : 0.016;
      angles.root = genes.legs
        ? {
            move: [0, Math.abs(Math.cos(w)) * lift, 0],
            turn: [
              upright ? 0.07 : 0,
              0,
              s(w) * (genes.legs === 2 ? 0.035 : 0.012),
            ],
          }
        : {};
      const reach = (genes.legs === 2 ? 0.7 : 0.5) * (1 - genes.height * 0.025);
      for (let i = 0; i < pairs; i++)
        for (const [end, side] of sides) {
          // Neighbours alternate, so some feet are always on the ground.
          const phase = w + (side > 0 !== !!(i % 2) ? Math.PI : 0);
          const up = Math.max(0, -Math.cos(phase));
          angles["leg" + end + i] = {
            turn: [
              s(phase) * reach * (1 - splay),
              side * s(phase) * 0.34 * splay,
              side * up * 0.2 * splay,
            ],
          };
          angles["shin" + end + i] = { turn: [up * 0.95 * (1 - splay), 0, 0] };
          angles["foot" + end + i] = {
            turn: [-(s(phase) * reach + up * 0.95) * 0.8 * (1 - splay), 0, 0],
          };
        }
    }
    // Long arms swing less, and so do raised ones. A mantis keeps its still.
    const loose =
      (genes.armShape === "mantis" ? 0.12 : 0.6) /
      Math.max(1, lengths[genes.armLength]);
    for (let i = 0; i < genes.arms / 2; i++)
      for (const [end, side] of sides) {
        const swing = walking ? s(w + (side > 0 ? 0 : Math.PI) + i * 0.9) : 0;
        const raised = genes.arms > 2 && i === 0;
        angles["arm" + end + i] = {
          turn: [
            swing * loose * (raised ? 0.35 : 1) * (genes.arms > 2 ? 0.6 : 1),
            0,
            side * s(t * 2.4 + i) * 0.03,
          ],
        };
        angles["fore" + end + i] = {
          turn: [
            (walking && !raised && loose === 0.6 ? -0.35 : 0) +
              swing * loose * 0.33,
            0,
            0,
          ],
        };
      }
    for (let i = 0; i < genes.tails; i++)
      angles["tail" + i] = {
        turn: [
          s(t * 1.7 + i * 0.8) * 0.07,
          s(t * (walking ? 5 : 2) + i * 0.6) * (genes.tails > 2 ? 0.1 : 0.3),
          0,
        ],
      };
    const flap =
      genes.wings === "insect"
        ? s(t * 38) * 0.22
        : s(t * (walking ? 7 : 2.2)) * (walking ? 0.34 : 0.14);
    angles.wingL = { turn: [0, 0.18, -flap] };
    angles.wingR = { turn: [0, -0.18, flap] };
    angles.flipL = { turn: [0, 0, s(t * (walking ? 8 : 2)) * 0.22] };
    angles.flipR = { turn: [0, 0, -s(t * (walking ? 8 : 2)) * 0.22] };
    angles.orbit = { turn: [0, t * 0.8, 0], move: [0, s(t * 1.5) * 0.02, 0] };
    // A snake moves by passing a wave along its body.
    if (!genes.legs)
      for (let i = 0; i < coils; i++)
        angles["coil" + i] = {
          move: [
            s((walking ? t * 6 : t * 0.8) - i * 0.62) *
              Math.min(0.13, 0.012 + i * 0.022),
            0,
            0,
          ],
        };
    return angles;
  }
  return { build, pose };
})();
