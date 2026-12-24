// Builds the 3D body for recipe 2 genes: upright or horizontal, from snakes
// to eight legs, with arms, tails and wings. Heads and arms are shared with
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

  function build(stage, genes) {
    const parts = [];
    const part = (name, pivot, parent = null) => {
      const made = { name, pivot, parent, solid: [], flat: [] };
      parts.push(made);
      return made;
    };
    const { coat, second, accent } = genes;
    const kit = {
      part,
      stage,
      pattern: genes.pattern,
      g: { ears: genes.ears, eyes: genes.eyes, markings: genes.markings },
      coat,
      shade: second,
      accent,
      trail: accent,
      pale: tint(coat, "#ffffff", 0.5),
      brow: tint(coat, "#ffffff", 0.65),
      rim: stage === 4 ? gold : tint(accent, "#ffffff", 0.6),
    };
    const tall = genes.height / 9;
    const wide = { broad: 1.18, slim: 0.86 }[genes.build] ?? 1;
    const pear = genes.build === "pear" ? 0.38 : 0.06;
    const body =
      genes.orientation === "vertical"
        ? upright(kit, genes, tall, wide, pear)
        : genes.legs
          ? level(kit, genes, tall, wide)
          : snake(kit, genes, tall, wide);

    // The head and what grows on it.
    const skull = [0.3 * mix(1, wide, 0.6), 0.225, 0.255];
    pinmonBody.addHead(kit, skull, body.head, mix(1, wide, 0.6));
    addHorns(kit, genes.horns, skull);
    if (stage === 4) pinmonBody.addHalo(kit, skull);

    for (let i = 0; i < genes.arms / 2; i++)
      for (const [end, side] of sides) {
        const [x, y, z] = body.arm(i);
        const arm = part("arm" + end + i, [side * x, y, z], body.root);
        pinmonBody.addArm(kit, arm, end + i, side);
      }
    addTails(kit, genes, body);
    if (genes.wings !== "none") addWings(kit, genes, body);
    addBack(kit, genes, body);
    if (stage >= 1) addScarf(kit, body, stage);
    if (stage >= 3) {
      const [x, y, z] = body.chest;
      const badge = part("badge", [x, y, z], body.root);
      blob(badge.solid, [0, 0, 0], [0.058, 0.05, 0.024], "#878cd9", 4, 0, 14);
      blob(badge.solid, [0, 0, 0.018], [0.036, 0.03, 0.02], kit.rim, 4, 0, 12);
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
      const k = d.reduce((t, v) => t + Math.abs(v) ** 2.3, 0) ** (-1 / 2.3);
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

  function upright(kit, genes, tall, wide, pear) {
    const { part, coat, shade } = kit;
    const hip = mix(0.15, 0.42, tall);
    const four = genes.legs > 2;
    const waist = [
      0.2 * wide * (pear > 0.1 ? 1.15 : 1),
      mix(0.14, 0.23, tall) + (genes.arms / 2 - 1) * 0.022,
      0.17 * wide * (four ? 1.25 : 1),
    ];
    const middle = hip + waist[1] * 0.66;
    const torso = part("torso", [0, middle, 0]);
    blob(
      torso.solid,
      [0, 0, 0],
      waist,
      stripes(genes, coat, shade, 9),
      2.3,
      pear,
      24,
    );
    decal(
      torso.flat,
      waist,
      2.3,
      [0, -0.02],
      [0.115 * wide, waist[1] * 0.62],
      tint(coat, "#ffffff", 0.6),
      { fine: 2, taper: pear },
    );
    spots(
      torso.flat,
      genes,
      { size: waist, taper: pear, belly: true },
      16,
      shade,
    );
    const pairs = genes.legs / 2;
    for (let i = 0; i < pairs; i++)
      addLegs(kit, genes, i, {
        hip: [0.105 * wide * (1 + pear * 0.4), hip, four ? 0.1 - i * 0.2 : 0],
        thick: four ? 0.85 : 1,
        splay: 0,
      });
    const neck = middle + waist[1] * 0.76;
    // Arms share the height, so the lowest hands stay off the ground.
    const step = Math.min(
      0.085,
      Math.max(0, neck - 0.3) / Math.max(1, genes.arms / 2 - 1),
    );
    return {
      root: null,
      head: [0, neck + 0.2, 0],
      neck: [0, neck, 0],
      collar: [0.195 * wide, 0.175],
      arm: (i) => [
        0.175 * wide * (1 + i * 0.06),
        neck - 0.06 - i * step,
        0.01 - i * 0.012,
      ],
      tail: [0, hip + 0.03, -waist[2] * (1 + pear * 0.4) + 0.07],
      wing: [0.08, neck - 0.08, -waist[2] * 0.82],
      chest: [0, middle - 0.01, waist[2] + 0.012],
      // The spine from neck to hips, with the way out of the body.
      spine: (t) => {
        const a = mix(0.75, 2.3, t);
        return {
          at: [
            0,
            middle + Math.cos(a) * waist[1],
            -Math.sin(a) * waist[2] * 0.98,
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

  function level(kit, genes, tall, wide) {
    const { part, coat, shade } = kit;
    const pairs = genes.legs / 2;
    const splay = [0, 0, 0, 0.55, 1][pairs];
    const hip = mix(0.15, 0.46, tall) * (1 - splay * 0.3);
    const half = [0, 0.25, 0.3, 0.36, 0.34][pairs];
    const size = [
      0.165 * wide,
      0.15 * (genes.build === "pear" ? 1.18 : 1),
      half,
    ];
    const y = hip + 0.045;
    const torso = part("torso", [0, y, 0]);
    // A barrel along the ground, rounded at both ends.
    tube(
      torso.solid,
      (t) => [0, 0, mix(-half, half, t)],
      (t) =>
        size[0] *
        (1 - Math.abs(t * 2 - 1) ** 3.2) ** (1 / 2.2) *
        (genes.build === "pear" ? mix(1.2, 0.86, t) : 1),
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
      addLegs(kit, genes, i, {
        hip: [
          size[0] * mix(0.68, 0.84, splay),
          hip,
          mix(half * 0.64, -half * 0.68, t),
        ],
        thick: [0, 1, 0.86, 0.66, 0.5][pairs],
        splay,
        fan: (0.5 - t) * 0.3 * splay,
      });
    }
    // A short neck lifts the head clear of the back.
    const from = [0, y + 0.03, half * 0.62],
      to = [0, y + 0.17, half + 0.04];
    tube(
      part("neck", [0, 0, 0]).solid,
      line(from, to),
      (t) => mix(0.14, 0.12, t) * mix(1, wide, 0.5),
      coat,
      1,
      [1, 0, 0],
      6,
    );
    return {
      root: null,
      head: [0, to[1] + 0.17, to[2] + 0.03],
      neck: to,
      collar: [0.175, 0.17],
      arm: (i) => [
        size[0] * 0.86,
        y + 0.055 - i * 0.02,
        half * 0.72 - i * 0.12,
      ],
      tail: [0, y + 0.03, -half + 0.1],
      wing: [0.07, y + size[1] * 0.8, half * 0.12],
      chest: [0, y + 0.035, half * 0.99],
      spine: (t) => {
        const z = mix(half * 0.42, -half * 0.86, t);
        return {
          at: [
            0,
            y + size[1] * (1 - Math.abs(z / half) ** 3.2) ** (1 / 2.2) * 0.97,
            z,
          ],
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

  const coils = 17;
  function snake(kit, genes, tall, wide) {
    const { part, coat, shade } = kit;
    const thick = 0.125 * wide;
    // The front rises like a cobra, and the rest rests on the ground.
    const rise = mix(0.1, 0.5, tall);
    for (let i = 0; i < coils; i++) {
      const t = i / (coils - 1),
        r = thick * (1 - t ** 2.4 * 0.72);
      const coil = part("coil" + i, [0, r, 0.2 - i * 0.078]);
      const striped = genes.skin === "stripes" && i % 3 === 1;
      blob(
        coil.solid,
        [0, 0, 0],
        [r, r, r * 1.05],
        striped ? shade : coat,
        2,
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
    const lift = part("lift", [0, 0, 0], "coil0");
    const top = [0, rise, 0.07];
    const path = (t) => [
      0,
      rise * t,
      0.07 * Math.sin(t * Math.PI * 0.5) + 0.05 * Math.sin(t * Math.PI),
    ];
    tube(
      lift.solid,
      path,
      (t) => mix(thick, thick * 0.92, t) * (1 + 0.16 * Math.sin(t * Math.PI)),
      stripes(genes, coat, shade, 9),
      1,
      [1, 0, 0],
      14,
    );
    // Belly scales up the front.
    for (let i = 0; i < 4 + Math.round(tall * 4); i++) {
      const t = 0.1 + (i / (4 + Math.round(tall * 4))) * 0.75;
      const p = path(t);
      blob(
        lift.flat,
        [0, p[1], p[2] + thick * 0.72],
        [thick * 0.62, 0.024, thick * 0.42],
        tint(coat, "#ffffff", 0.6),
        2.4,
        0,
        12,
      );
    }
    return {
      root: "lift",
      head: [0, top[1] + 0.185, top[2] + 0.09],
      neck: [0, top[1] - 0.045, top[2] + 0.005],
      collar: [0.15, 0.145],
      arm: (i) => [
        thick * 0.95,
        Math.max(0.11, rise - 0.07 - i * 0.08),
        path(0.7)[2],
      ],
      tail: [0, 0, 0],
      tailRoot: "coil" + (coils - 1),
      wing: [0.05, rise * 0.72, -0.04],
      chest: [0, rise * 0.62, path(0.62)[2] + thick * 1.17],
      spine: (t, i) => ({
        at: [0, thick * (1 - (t * 0.8) ** 2.4 * 0.72) * 0.96, 0],
        out: [0, 1, -0.2],
        parent: "coil" + (2 + i * 2),
      }),
      shell: {
        at: [0, thick * 0.75, 0],
        size: [thick * 1.45, 0.14, 0.24],
        parent: "coil5",
      },
      ribbon: [0, top[1] - 0.045, top[2] - 0.14],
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
      const [fx, fy, fz] = foot;
      if (genes.feet === "hooves") {
        tube(
          shin.solid,
          line([fx, fy + sole * 0.9, fz], [fx, fy - sole * 0.98, fz + 0.012]),
          (t) => r * mix(0.8, 1.14, t),
          "#4a3a4e",
          1,
          [0, 0, 1],
          4,
        );
        blob(
          shin.solid,
          [fx, fy - sole * 0.8, fz + 0.012],
          [r * 1.12, sole * 0.2, r * 1.12],
          "#4a3a4e",
          2,
          0,
          12,
        );
      } else {
        blob(
          shin.solid,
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
              shin.solid,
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
    }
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
    const { part, coat, shade, accent } = kit;
    const n = genes.tails;
    const small = n > 5 ? 0.84 : n > 2 ? 0.92 : 1;
    const ground = body.tailRoot ? 0.62 : 1;
    for (let i = 0; i < n; i++) {
      const spread = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      const yaw = spread * Math.min(1.5, 0.35 + n * 0.15);
      const row = n > 4 && i % 2 ? 0.45 : 1;
      const up = row * (1 + (1 - Math.abs(spread)) * (n > 2 ? 0.55 : 0));
      const tail = part("tail" + i, body.tail, body.tailRoot ?? body.root);
      const s = small * ground;
      const slim = n > 5 ? 0.68 : n > 2 ? 0.85 : 1;
      const out = (back, height) => [
        Math.sin(yaw) * back * s,
        height * s * up,
        -Math.cos(yaw) * back * s,
      ];
      const side = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const end = (t) => (1 - t ** 6) ** 0.5;
      const ringed = genes.pattern % 2;
      if (genes.tailShape === "whip") {
        tube(
          tail.solid,
          (t) => out(0.44 * t, 0.02 + 0.16 * Math.sin(t * 4.2) * t + 0.12 * t),
          (t) => (0.036 - 0.018 * t) * s * slim,
          coat,
          1,
          side,
          16,
        );
        blob(
          tail.solid,
          out(0.45, 0.02 + 0.16 * Math.sin(4.2) + 0.13),
          [0.05 * s, 0.058 * s, 0.05 * s],
          accent,
          2,
          0,
          12,
        );
      } else if (genes.tailShape === "blade") {
        tube(
          tail.solid,
          (t) => out(0.36 * t, 0.02 + 0.2 * t * t),
          (t) => 0.038 * s * slim * (1 - t * 0.45),
          coat,
          1,
          side,
          10,
        );
        tube(
          tail.solid,
          (t) => out(0.34 + 0.19 * t, 0.2 + 0.17 * t),
          (t) =>
            0.082 * s * slim * Math.sin(Math.PI * (0.12 + t * 0.88)) ** 0.8,
          (t) => (t > 0.6 ? accent : shade),
          0.32,
          side,
          10,
        );
      } else {
        const puff = genes.tailShape === "fluffy";
        tube(
          tail.solid,
          (t) =>
            out(
              (puff ? 0.3 : 0.27) * Math.sin(t * (puff ? 1.75 : 2.1)),
              0.02 + (puff ? 0.34 : 0.27) * t ** 1.8,
            ),
          (t) =>
            s *
            slim *
            (puff
              ? 0.03 + 0.075 * Math.sin(Math.PI * t ** 0.8) ** 0.9
              : 0.05 + 0.024 * Math.sin(t * 2.5)) *
            end(t),
          (t) =>
            (ringed ? t > 0.7 : t > 0.4 && Math.floor(t * 7) % 2)
              ? accent
              : coat,
          1,
          side,
          20,
        );
      }
    }
  }

  // Wings grow at every stage.
  function addWings(kit, genes, body) {
    const { part, stage, coat, shade, accent, pale, rim } = kit;
    const span = [0.36, 0.42, 0.52, 0.58, 0.64][stage];
    const tip = stage === 4 ? gold : accent;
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
            tip === gold ? gold : tint(shade, accent, 0.55),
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

  function addScarf({ part }, body, stage) {
    const scarf = part("scarf", body.neck, body.root);
    ring(scarf.solid, [0, 0, 0], body.collar, 0.05, "#ff735b");
    blob(
      scarf.solid,
      [0.07, -0.005, body.collar[1] + 0.037],
      [0.036, 0.036, 0.024],
      gold,
      3,
      0,
      12,
    );
    const ribbon = (name, x, length, color) =>
      tube(
        part(name, add(body.ribbon, [x, 0, 0]), body.root).solid,
        (t) => [
          Math.sign(x) * t * 0.06,
          0.03 * Math.sin(t * 5) - 0.05 * t,
          -t * length,
        ],
        (t) => 0.035 + t * 0.03,
        (t) => (t > 0.8 ? "#ffca7e" : color),
        0.22,
        [1, 0, 0],
        10,
      );
    ribbon("ribbonL", -0.05, 0.34, "#ff735b");
    if (stage >= 3) ribbon("ribbonR", 0.05, 0.28, "#e4584f");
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
    const splay = upright ? 0 : ([0, 0, 0, 0.55, 1][pairs] ?? 0);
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
        }
    }
    for (let i = 0; i < genes.arms / 2; i++)
      for (const [end, side] of sides) {
        const swing = walking ? s(w + (side > 0 ? 0 : Math.PI) + i * 0.9) : 0,
          breath = s(t * 2.4 + i);
        angles["arm" + end + i] = {
          turn: [
            swing * 0.6 - i * 0.06,
            0,
            side * (0.1 + i * 0.26 + breath * 0.03),
          ],
        };
        angles["fore" + end + i] = {
          turn: [-0.3 - i * 0.12 - (walking ? 0.35 : 0) + swing * 0.2, 0, 0],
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
