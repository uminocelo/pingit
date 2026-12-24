// Pinmon's 3D body. It follows the same stages, genes and colors as
// sprite.js, but every part is a solid shape with a joint, so it can walk,
// breathe and blink. One unit is about the height of a grown pinmon.
const pinmonBody = (() => {
  const { add, scale, dot, cross, unit, multiply } = planetMath;
  const ink = "#191835",
    light = "#efffff",
    gold = "#ffcb56",
    shade = "#188ba5";
  const rgb = (hex) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const tint = (hex, other, k) => {
    const a = rgb(hex),
      b = rgb(other);
    return (
      "#" +
      a
        .map((v, i) =>
          Math.round((v + (b[i] - v) * k) * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  const valid = (hex, alt) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex : alt);

  // Every shape is a surface fn(u, v) with smooth normals. Center tells
  // which side is outside.
  function surface(out, fn, nu, nv, color, center) {
    const e = 1e-3;
    const paint = typeof color === "function" ? color : () => color;
    const points = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = fn(u, v);
        const outward = add(
          p,
          typeof center === "function" ? center(v) : center,
          -1,
        );
        let n = cross(
          add(fn(u + e, v), fn(u - e, v), -1),
          add(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)), -1),
        );
        if (Math.hypot(...n) < 1e-9) n = outward;
        n = unit(n);
        if (dot(n, outward) < 0) n = scale(n, -1);
        points.push({ p, n });
      }
    const at = (i, j) => points[j * (nu + 1) + i];
    const triangle = (a, b, c, tone) => {
      const face = cross(add(b.p, a.p, -1), add(c.p, a.p, -1));
      if (Math.hypot(...face) < 1e-10) return;
      // Consistent winding lets the renderer draw the ink outline.
      if (dot(face, add(add(a.n, b.n), c.n)) < 0) [b, c] = [c, b];
      for (const { p, n } of [a, b, c]) out.push(...p, ...n, ...tone);
    };
    for (let j = 0; j < nv; j++) {
      const tone = rgb(paint((j + 0.5) / nv));
      for (let i = 0; i < nu; i++) {
        triangle(at(i, j), at(i + 1, j), at(i + 1, j + 1), tone);
        triangle(at(i, j), at(i + 1, j + 1), at(i, j + 1), tone);
      }
    }
  }
  // A ball when power is 2, and closer to a rounded box as it grows.
  function blob(out, c, r, color, power = 2, taper = 0, n = 20) {
    surface(
      out,
      (u, v) => {
        const a = u * Math.PI * 2,
          b = v * Math.PI;
        const d = [
          Math.cos(a) * Math.sin(b),
          Math.cos(b),
          Math.sin(a) * Math.sin(b),
        ];
        const k =
          d.reduce((t, w) => t + Math.abs(w) ** power, 0) ** (-1 / power);
        const wide = 1 - taper * d[1] * k;
        return [
          c[0] + r[0] * d[0] * k * wide,
          c[1] + r[1] * d[1] * k,
          c[2] + r[2] * d[2] * k * wide,
        ];
      },
      n,
      n / 2 + 2,
      color,
      c,
    );
  }
  // A limb, ribbon or blade along a path. Flat squeezes one direction, and
  // may change along the path.
  function tube(out, path, radius, color, flat = 1, side = [1, 0, 0], n = 10) {
    const frame = (v) => {
      const t = unit(
        add(path(Math.min(1, v + 0.01)), path(Math.max(0, v - 0.01)), -1),
      );
      const b = unit(add(side, t, -dot(side, t)));
      return [b, cross(t, b)];
    };
    surface(
      out,
      (u, v) => {
        const a = u * Math.PI * 2,
          [b, c] = frame(v),
          r = radius(v);
        return add(
          add(path(v), b, Math.cos(a) * r),
          c,
          Math.sin(a) * r * (flat.call ? flat(v) : flat),
        );
      },
      12,
      n,
      color,
      path,
    );
  }
  function ring(out, c, [rx, rz], thick, color, n = 28) {
    const middle = (u) => [
      c[0] + Math.cos(u * Math.PI * 2) * rx,
      c[1],
      c[2] + Math.sin(u * Math.PI * 2) * rz,
    ];
    // u runs around the tube and v around the ring.
    surface(
      out,
      (u, v) => {
        const a = u * Math.PI * 2,
          o = [Math.cos(v * Math.PI * 2), 0, Math.sin(v * Math.PI * 2)];
        return add(
          add(middle(v), o, Math.cos(a) * thick),
          [0, 1, 0],
          Math.sin(a) * thick,
        );
      },
      8,
      n,
      color,
      middle,
    );
  }
  // Paint laid over a rounded box: visor, eyes, belly and markings. Side -1
  // puts it on the back.
  function decal(out, r, power, [x, y], [w, h], color, options = {}) {
    const {
      lift = 0.006,
      round = 2,
      angle = 0,
      side = 1,
      fine = 1,
      taper = 0,
    } = options;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    // Follow the same taper as the shape underneath.
    const on = (px, py) => {
      const wide = 1 - (taper * py) / r[1];
      const left =
        1 - Math.abs(px / r[0] / wide) ** power - Math.abs(py / r[1]) ** power;
      return [
        px,
        py,
        side * wide * r[2] * Math.max(0.0001, left) ** (1 / power),
      ];
    };
    surface(
      out,
      (u, v) => {
        const a = u * Math.PI * 2,
          d = [Math.cos(a), Math.sin(a)];
        const k =
          v *
          (Math.abs(d[0]) ** round + Math.abs(d[1]) ** round) ** (-1 / round);
        const px = d[0] * k * w,
          py = d[1] * k * h;
        const p = on(x + px * c - py * s, y + px * s + py * c);
        // Edges sink into the surface, so the paint looks inlaid.
        return add(
          p,
          unit(p.map((q, i) => q / r[i] ** 2)),
          lift * (1.35 - v ** 6),
        );
      },
      Math.round(20 * fine),
      Math.round(3 * fine),
      color,
      [0, 0, 0],
    );
  }

  function ear(kind, side, coat, accent, shade) {
    const solid = [],
      flat = [];
    const lean = side * 0.05;
    const forms = {
      pointed: {
        path: (t) => [lean * t * 1.5, t * 0.34, -0.07 * t * t],
        width: (t) => 0.125 * (1 - t) ** 0.85,
      },
      rounded: {
        path: (t) => [lean * t, t * 0.25, 0],
        width: (t) =>
          (0.085 + 0.045 * Math.sin(t * Math.PI)) * (1 - t ** 5) ** 0.5,
      },
      // The upper half flops forward and hangs over the brow.
      folded: {
        path: (t) => {
          const a = Math.max(0, t - 0.4) * 4.4;
          return [
            lean * t * 2.4,
            Math.min(t, 0.4) * 0.45 + Math.sin(a) * 0.075,
            0.085 * (1 - Math.cos(a)),
          ];
        },
        width: (t) => 0.12 * (1 - t ** 4) ** 0.6,
      },
      tufted: {
        path: (t) => [lean * t, t * 0.22, 0],
        width: (t) => 0.115 * (1 - t ** 4) ** 0.5,
      },
    };
    const { path, width } = forms[kind] ?? forms.pointed;
    // Thick where it grows out of the head, and thin at the tip.
    const depth = (t) => 0.46 + 0.5 * (1 - t) ** 2.5;
    tube(solid, path, width, coat, depth, [1, 0, 0], 16);
    if (kind === "tufted")
      for (const [i, h] of [
        [-1, 0.13],
        [0, 0.17],
        [1, 0.13],
      ])
        tube(
          solid,
          (t) => [lean + i * (0.05 + t * 0.045), 0.15 + t * h, 0],
          (t) => 0.04 * (1 - t),
          i ? coat : accent,
          0.7,
          [1, 0, 0],
          5,
        );
    // The inner ear faces forward.
    const end = kind === "folded" ? 0.42 : 0.78;
    surface(
      flat,
      (u, v) => {
        const t = 0.1 + v * (end - 0.1),
          x =
            Math.cos(u * Math.PI) *
            0.62 *
            Math.sin(Math.PI * (0.25 + v * 0.75)) ** 0.5,
          w = width(t);
        return add(path(t), [
          x * w,
          0,
          Math.sqrt(1 - x * x) * w * depth(t) + 0.007,
        ]);
      },
      10,
      8,
      shade,
      (v) => add(path(0.1 + v * (end - 0.1)), [0, 0, -1]),
    );
    return { solid, flat };
  }

  // Pieces shared by every body plan. The kit holds the colors, genes and
  // the function that adds a part.
  function addHead(kit, skull, at, wide = 1, long = 0) {
    const { part, g, stage, pattern, coat, shade, accent, brow } = kit;
    const head = part("head", at);
    blob(head.solid, [0, 0, 0], skull, coat, 2.8, 0, 32);
    decal(head.flat, skull, 2.8, [0, -0.03], [0.245 * wide, 0.112], ink, {
      round: 4,
      lift: 0.01,
      fine: 2.4,
    });
    for (const side of [-1, 1]) {
      decal(
        head.flat,
        skull,
        2.8,
        [side * 0.185 * wide, -0.1],
        [0.024, 0.012],
        "#fb93a3",
        { lift: 0.019 },
      );
      // Cheek marks come from the pattern number, as in the pixel art.
      if (stage > 0 && g.markings !== "none")
        for (let i = 0; i <= (pattern >> 2) % 3; i++)
          decal(
            head.flat,
            skull,
            2.8,
            [side * 0.272 * wide, 0.035 - i * 0.05],
            [0.013, 0.017],
            accent,
            { lift: 0.012 },
          );
      const over = [side * 0.13 * wide, 0.105];
      decal(head.flat, skull, 2.8, over, [0.06, 0.008], brow);
    }
    const mark = (out, r, power, y, size, side) => {
      if (g.markings === "none") return;
      const put = (x, dy, w, h, options) =>
        decal(
          out,
          r,
          power,
          [x * size, y + dy * size],
          [w * size, h * size],
          accent,
          { side, lift: 0.008, ...options },
        );
      if (g.markings === "diamonds") put(0, 0, 0.032, 0.042, { round: 1.1 });
      else if (g.markings === "chevrons")
        for (const s of [-1, 1])
          put(s * 0.022, 0, 0.034, 0.011, { angle: s * 0.8, round: 4 });
      else if (g.markings === "bands")
        for (const dy of [-0.02, 0.02]) put(0, dy, 0.045, 0.011, { round: 4 });
      else
        for (const [x, dy] of [
          [-0.026, 0.015],
          [0.026, 0.015],
          [0, -0.02],
        ])
          put(x, dy, 0.014, 0.014);
    };
    mark(head.flat, skull, 2.8, 0.145 + long * 0.3, 1, 1);
    mark(head.flat, skull, 2.8, 0.04, 2.1, -1);

    const eyeForms = {
      round: [0.04, 0.043, 2],
      tall: [0.025, 0.062, 5],
      square: [0.04, 0.04, 5],
      wide: [0.055, 0.036, 5],
    };
    const [ew, eh, er] = eyeForms[g.eyes] ?? eyeForms.tall;
    const eyes = part("eyes", [0, -0.025, 0], "head");
    for (const side of [-1, 1])
      decal(eyes.flat, skull, 2.8, [side * 0.112 * wide, 0], [ew, eh], light, {
        round: er,
        lift: 0.02,
      });

    for (const [name, side] of [
      ["earL", -1],
      ["earR", 1],
    ]) {
      const made = part(
        name,
        [side * 0.165 * wide, skull[1] * 0.72, -0.01],
        "head",
      );
      Object.assign(
        made,
        kit.ear?.(g.ears, side) ?? ear(g.ears, side, coat, accent, shade),
      );
    }
  }
  function addArm(kit, arm, end, side) {
    const { part, stage, coat, shade, pale, trail, rim } = kit;
    const { plate = "#8e8fe1", cuff = "#7173ba", long = 1 } = kit;
    const elbow = [side * 0.052, -0.08 * long, -0.006];
    blob(arm.solid, [0, 0, 0], [0.058, 0.056, 0.06], coat, 2, 0, 14);
    tube(
      arm.solid,
      (t) => scale(elbow, t),
      (t) => 0.054 - t * 0.008,
      coat,
      1,
      [0, 0, 1],
      5,
    );
    const fore = part("fore" + end, elbow, "arm" + end);
    const reach = (t) => [side * t * 0.026, -t * 0.074 * long, t * 0.032];
    blob(fore.solid, [0, 0, 0], [0.046, 0.046, 0.046], coat, 2, 0, 12);
    tube(fore.solid, reach, (t) => 0.046 + t * 0.005, coat, 1, [0, 0, 1], 5);
    const palm = add(reach(1), [side * 0.006, -0.022, 0.008]);
    blob(fore.solid, palm, [0.05, 0.05, 0.056], coat, 2.2, 0, 14);
    for (const i of [-1, 0, 1])
      blob(
        fore.solid,
        add(palm, [
          side * 0.006,
          -0.04 + Math.abs(i) * 0.005,
          0.012 + i * 0.032,
        ]),
        [0.024, 0.028, 0.02],
        pale,
        2,
        0,
        10,
      );
    blob(
      fore.solid,
      add(palm, [-side * 0.03, -0.004, 0.046]),
      [0.02, 0.026, 0.021],
      pale,
      2,
      0,
      10,
    );
    if (stage >= 2) {
      tube(
        fore.solid,
        (t) => reach(0.1 + t * 0.68),
        (t) => 0.056 + t * 0.012,
        stage >= 3 ? cuff : shade,
        1,
        [0, 0, 1],
        3,
      );
      ring(
        fore.solid,
        reach(0.8),
        [0.062, 0.062],
        0.013,
        stage >= 3 ? rim : trail,
        16,
      );
    }
    if (stage >= 3) {
      blob(
        arm.solid,
        [side * 0.03, 0.025, 0],
        [0.095, 0.066, 0.102],
        plate,
        2.4,
        0.15,
        16,
      );
      ring(arm.solid, [side * 0.03, -0.01, 0], [0.095, 0.102], 0.014, rim, 20);
    }
  }
  function addHalo({ part }, skull) {
    const halo = part("halo", [0, skull[1] + 0.33, -0.02], "head");
    ring(halo.solid, [0, 0, 0], [0.16, 0.16], 0.018, gold, 32);
    for (const [name, side] of [
      ["starL", -1],
      ["starR", 1],
    ])
      blob(
        part(name, [side * 0.4, 0.26, 0], "head").solid,
        [0, 0, 0],
        [0.03, 0.05, 0.03],
        gold,
        0.8,
        0,
        8,
      );
  }

  function build(stage, genetics) {
    const g = genetics?.base ?? {};
    const accent = valid(genetics?.accents?.markings, "#ff9762");
    const trail = valid(genetics?.accents?.movement, "#96eaff");
    const pattern = Number.isFinite(g.pattern) ? g.pattern : 0;
    const coat = ["#4bded6", "#29dabd", "#24cfcb", "#40d3eb", "#67e9dc"][stage];
    const rim = stage === 4 ? gold : "#aeffff";
    const pale = tint(coat, "#ffffff", 0.45);
    const wide = g.silhouette === "broad" ? 1.16 : 1;
    const pear = g.silhouette === "pear" ? 0.42 : 0.06;
    const long = g.silhouette === "tall" ? 0.045 : 0;
    const parts = [];
    const part = (name, pivot, parent = null) => {
      const made = { name, pivot, parent, solid: [], flat: [] };
      parts.push(made);
      return made;
    };

    const kit = {
      ...{ part, g, stage, pattern, coat, shade, pale, accent, trail, rim },
      brow: "#a5fff2",
    };

    // Torso, with a pale belly and the gene marking on the back.
    const full = g.silhouette === "pear" ? 1.17 : 1;
    const waist = [0.2 * wide * full, 0.165 + long, 0.17 * full];
    const torso = part("torso", [0, 0.29 + long, 0]);
    blob(torso.solid, [0, 0, 0], waist, coat, 2.3, pear);
    decal(
      torso.flat,
      waist,
      2.3,
      [0, -0.02],
      [0.115 * wide, 0.1 + long],
      tint(coat, "#ffffff", 0.55),
      { fine: 2, taper: pear },
    );
    const neck = 0.41 + long * 2;

    // Head: a rounded box carrying the visor.
    const skull = [0.3 * wide, 0.225 + long * 0.4, 0.255];
    addHead(kit, skull, [0, neck + skull[1] - 0.015, 0], wide, long);

    // Legs: a round thigh, a knee, and a dark boot cuff over a foot with toes.
    for (const [end, side] of [
      ["L", -1],
      ["R", 1],
    ]) {
      const leg = part("leg" + end, [side * 0.108 * wide * full, 0.18, 0]);
      blob(
        leg.solid,
        [side * 0.004, 0, 0.012],
        [0.088, 0.08, 0.098],
        coat,
        2.2,
        0,
        16,
      );
      const shin = part("shin" + end, [0, -0.06, 0.008], "leg" + end);
      tube(
        shin.solid,
        (t) => [0, 0.02 - t * 0.06, 0],
        (t) => 0.066 + t * 0.012,
        shade,
        1,
        [1, 0, 0],
        4,
      );
      blob(
        shin.solid,
        [0, -0.068, 0.026],
        [0.08, 0.052, 0.105],
        coat,
        2.5,
        0.14,
        16,
      );
      for (const i of [-1, 0, 1])
        blob(
          shin.solid,
          [i * 0.049, -0.083, 0.115 - Math.abs(i) * 0.014],
          [0.03, 0.031, 0.036],
          pale,
          2.2,
          0,
          10,
        );
    }

    // Arms: an upper arm, an elbow, and a paw with three fingers and a thumb.
    // Gauntlets arrive at stage 2 and shoulder pads at stage 3.
    for (const [end, side] of [
      ["L", -1],
      ["R", 1],
    ]) {
      const arm = part("arm" + end, [side * 0.178 * wide, neck - 0.07, 0.005]);
      addArm(kit, arm, end, side);
    }

    // The tail curls up. Its accent is a tip or rings, by pattern.
    const tail = part("tail", [0, 0.2, -waist[2] * (1 + pear * 0.4) + 0.09]);
    tube(
      tail.solid,
      (t) => [
        0,
        0.02 + 0.25 * t ** 1.8,
        -0.21 * Math.sin(t * 2.1) - 0.06 * Math.min(1, t * 3),
      ],
      (t) =>
        (0.05 + 0.024 * Math.sin(t * Math.PI * 0.8) + 0.02 * (1 - t) ** 4) *
        (1 - t ** 6) ** 0.5,
      pattern % 2
        ? (t) => (t > 0.72 ? accent : coat)
        : (t) => (Math.floor(t * 7) % 2 && t > 0.4 ? accent : coat),
      1,
      [1, 0, 0],
      21,
    );

    if (stage >= 1) {
      const scarf = part("scarf", [0, neck, 0]);
      ring(scarf.solid, [0, 0, 0], [0.195 * wide, 0.175], 0.05, "#ff735b");
      blob(
        scarf.solid,
        [0.07, -0.005, 0.212],
        [0.036, 0.036, 0.024],
        gold,
        3,
        0,
        12,
      );
      const ribbon = (name, x, length, color) => {
        const cloth = part(name, [x, neck, -0.19]);
        tube(
          cloth.solid,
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
      };
      ribbon("ribbonL", -0.05, 0.34, "#ff735b");
      if (stage >= 3) ribbon("ribbonR", 0.05, 0.28, "#e4584f");
    }

    // Three fins a side, attached between the shoulders.
    if (stage >= 2)
      for (const [name, side] of [
        ["finL", -1],
        ["finR", 1],
      ]) {
        const fin = part(name, [side * 0.1, neck - 0.09, -0.15]);
        blob(fin.solid, [0, -0.05, 0], [0.05, 0.085, 0.045], shade, 2, 0, 12);
        for (let i = 0; i < 3; i++)
          tube(
            fin.solid,
            (t) => [
              side * t * (0.42 - i * 0.08),
              -i * 0.055 + t * (0.17 - i * 0.12),
              -0.03 - t * 0.1,
            ],
            (t) => 0.05 * Math.sin(Math.PI * (0.22 + t * 0.78)) ** 0.8,
            (t) => (t > 0.72 ? light : stage === 4 ? gold : trail),
            0.3,
            [0, 1, 0],
            10,
          );
      }
    if (stage >= 3) {
      blob(
        torso.solid,
        [0, -0.01, waist[2] + 0.008],
        [0.058, 0.05, 0.022],
        "#878cd9",
        4,
        0,
        14,
      );
      blob(
        torso.solid,
        [0, -0.01, waist[2] + 0.024],
        [0.036, 0.03, 0.02],
        rim,
        4,
        0,
        12,
      );
    }
    if (stage === 4) {
      addHalo(kit, skull);
    }
    return parts;
  }

  // Joint angles for a moment in time. Calm keeps pinmon still for people
  // who prefer reduced motion.
  function pose(time, walking, calm) {
    if (calm) return {};
    const s = Math.sin,
      t = time / 1000;
    if (walking) {
      const w = t * 11,
        swing = s(w);
      return {
        root: {
          move: [0, Math.abs(Math.cos(w)) * 0.055, 0],
          turn: [0.07, 0, swing * 0.035],
        },
        head: { turn: [-0.03 + s(w * 2) * 0.03, 0, -swing * 0.04] },
        legL: { turn: [swing * 0.75, 0, 0] },
        legR: { turn: [-swing * 0.75, 0, 0] },
        // A knee folds while its leg swings forward, so the foot clears.
        shinL: { turn: [Math.max(0, -Math.cos(w)) * 1.1, 0, 0] },
        shinR: { turn: [Math.max(0, Math.cos(w)) * 1.1, 0, 0] },
        armL: { turn: [-swing * 0.8, 0, -0.12] },
        armR: { turn: [swing * 0.8, 0, 0.12] },
        foreL: { turn: [-0.75 - swing * 0.3, 0, 0] },
        foreR: { turn: [-0.75 + swing * 0.3, 0, 0] },
        earL: { turn: [-0.16 + s(w * 2 - 0.7) * 0.1, 0, 0.04] },
        earR: { turn: [-0.16 + s(w * 2 - 0.7) * 0.1, 0, -0.04] },
        tail: { turn: [0, swing * 0.4, 0] },
        ribbonL: { turn: [0.12 + s(w * 1.4) * 0.16, s(w) * 0.14, 0] },
        ribbonR: { turn: [0.12 + s(w * 1.4 + 1) * 0.16, s(w + 1) * 0.14, 0] },
        finL: { turn: [0, 0.35, 0.1 * s(w)] },
        finR: { turn: [0, -0.35, -0.1 * s(w)] },
        halo: { move: [0, s(w - 1) * 0.015, 0], turn: [0.1, 0, 0] },
      };
    }
    const breath = s(t * 2.4),
      blink = t % 3.7 < 0.13 ? 0.1 : 1,
      twitch = t % 5.3 < 0.3 ? s((t % 5.3) * 21) * 0.2 : 0;
    return {
      torso: {
        size: [1 + breath * 0.015, 1 + breath * 0.02, 1 + breath * 0.02],
      },
      head: { move: [0, breath * 0.008, 0], turn: [0, 0, s(t * 0.9) * 0.04] },
      eyes: { size: [1, blink, 1] },
      earL: { turn: [0, 0, twitch] },
      earR: { turn: [0, 0, s(t * 1.2) * 0.03] },
      armL: { turn: [0, 0, -0.08 - breath * 0.03] },
      armR: { turn: [0, 0, 0.08 + breath * 0.03] },
      foreL: { turn: [-0.22 - breath * 0.04, 0, 0] },
      foreR: { turn: [-0.22 - breath * 0.04, 0, 0] },
      tail: { turn: [0, s(t * 2) * 0.35, 0] },
      ribbonL: { turn: [-0.5 + s(t * 1.7) * 0.06, s(t * 1.3) * 0.1, 0] },
      ribbonR: {
        turn: [-0.55 + s(t * 1.7 + 1) * 0.06, s(t * 1.3 + 1) * 0.1, 0],
      },
      finL: { turn: [0, s(t * 1.8) * 0.12, 0] },
      finR: { turn: [0, -s(t * 1.8) * 0.12, 0] },
      halo: {
        move: [0, s(t * 1.6) * 0.02, 0],
        turn: [0.1, 0, s(t * 1.1) * 0.06],
      },
      starL: { turn: [0, t * 1.5, 0], move: [0, s(t * 2) * 0.03, 0] },
      starR: { turn: [0, -t * 1.5, 0], move: [0, s(t * 2 + 2) * 0.03, 0] },
    };
  }
  // Move to the joint, turn around z, y then x, and resize.
  function joint(
    [px, py, pz],
    { move = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] } = {},
  ) {
    const [a, b, c] = turn.map(Math.cos),
      [i, j, k] = turn.map(Math.sin);
    const x = [b * c, b * k, -j],
      y = [i * j * c - a * k, i * j * k + a * c, i * b],
      z = [a * j * c + i * k, a * j * k - i * c, a * b];
    return [
      ...scale(x, size[0]),
      0,
      ...scale(y, size[1]),
      0,
      ...scale(z, size[2]),
      0,
      px + move[0],
      py + move[1],
      pz + move[2],
      1,
    ];
  }
  // A matrix for every part, in the order that build returned them. A part
  // may rest at an angle, and its pose turns it from there.
  function arrange(parts, root, angles) {
    const base = multiply(root, joint([0, 0, 0], angles.root));
    const placed = {};
    return parts.map(({ name, pivot, parent, rest }) => {
      const above = parent ? placed[parent] : base;
      const own = rest
        ? multiply(joint(pivot, { turn: rest }), joint([0, 0, 0], angles[name]))
        : joint(pivot, angles[name]);
      return (placed[name] = multiply(above, own));
    });
  }
  // Pinmon grows a little at every stage.
  const height = (stage) => [0.245, 0.265, 0.28, 0.295, 0.3][stage];
  const shapes = { surface, blob, tube, ring, decal, tint };
  return { build, pose, arrange, height, shapes, addHead, addArm, addHalo };
})();
