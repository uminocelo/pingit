// Pictures of a generated pinmon, for the menus, both games and public cards.
// A small software renderer draws the 3D body on a pixel grid, so a picture
// is the same everywhere and needs no graphics card, not even in the server.
const pinmonPicture = (() => {
  const { unit, dot, cross } = planetMath;
  // Two pixels for every pixel of the first pinmon's 48px art.
  const size = 96,
    ground = 84;
  const ink = "#191835";
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // Each view is the directions to the right, up and toward the viewer. The
  // menus turn pinmon a little, and the flat games see it from the front.
  const facing = (toward) => {
    const back = unit(toward),
      right = unit(cross([0, 1, 0], back));
    return [right, cross(back, right), back];
  };
  const views = {
    turned: facing([0.58, 0.3, 0.82]),
    front: facing([0, 0.16, 1]),
  };
  const sun = unit([-0.15, 0.85, 0.75]);

  function angles(genes, pose) {
    if (pose === "blink") return { eyes: { size: [1, 0.12, 1] } };
    if (pose === "breathe")
      return {
        torso: { size: [1.02, 1.03, 1.03] },
        head: { move: [0, 0.014, 0] },
      };
    if (pose === "land") return { root: { size: [1.07, 0.88, 1.07] } };
    if (pose === "jump" || pose === "fall") {
      // Mid-step, the limbs are spread.
      const moving = pinmonCreature.pose(genes, 170, true, false);
      return {
        ...moving,
        root: {
          size: pose === "jump" ? [0.97, 1.05, 0.97] : [1.02, 0.98, 1.02],
        },
      };
    }
    return {};
  }
  // Three corners per triangle, as seen by the viewer: x to the right, y up,
  // z closer, then how much light falls there.
  function look(parts, joints, view) {
    return pinmonBody.arrange(parts, identity, joints).map((m, i) => {
      const { solid, flat } = parts[i];
      const axis = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)],
        origin = m.slice(12, 15);
      const rows = views[view].map((to) => [
        ...axis.map((v) => dot(v, to)),
        dot(origin, to),
      ]);
      const lit = axis.map((v) => dot(v, sun));
      const see = (data) => {
        const count = data.length / 9,
          out = new Float64Array(count * 4);
        for (let n = 0; n < count; n++) {
          const k = n * 9;
          for (let c = 0; c < 3; c++) {
            const [x, y, z, w] = rows[c];
            out[n * 4 + c] =
              x * data[k] + y * data[k + 1] + z * data[k + 2] + w;
          }
          out[n * 4 + 3] =
            lit[0] * data[k + 3] + lit[1] * data[k + 4] + lit[2] * data[k + 5];
        }
        return out;
      };
      return [
        { data: solid, seen: see(solid), plain: false },
        { data: flat, seen: see(flat), plain: true },
      ];
    });
  }
  // Scale and position come from the body at rest, so poses do not jitter.
  function frame(shapes, view) {
    let left = Infinity,
      low = Infinity,
      end = -Infinity,
      high = -Infinity;
    for (const { seen } of shapes.flat())
      for (let k = 0; k < seen.length; k += 4) {
        left = Math.min(left, seen[k]);
        end = Math.max(end, seen[k]);
        low = Math.min(low, seen[k + 1]);
        high = Math.max(high, seen[k + 1]);
      }
    // From the front, the body stays in the middle whatever floats beside it.
    if (view === "front") left = -(end = Math.max(end, -left));
    // Small bodies look small, but never too small for the menus.
    const fit = Math.min(88 / (end - left), 78 / (high - low));
    return {
      scale: Math.min(fit, 0.62 * fit + 22),
      middle: (left + end) / 2,
      low,
    };
  }
  // Building takes longest, so the poses of one pinmon share its body.
  let last = {};
  function model(stage, genes, elements, view) {
    const key = JSON.stringify([stage, genes, elements, view]);
    if (last.key !== key) {
      const parts = pinmonCreature.build(stage, genes, elements);
      const rest = look(parts, {}, view);
      last = { key, parts, rest, fit: frame(rest, view) };
    }
    return last;
  }
  const hex = (color) =>
    "#" +
    color
      .map((v) =>
        Math.round(Math.max(0, Math.min(1, v)) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  // Three flat tones keep it close to the hand-made pixel art.
  function shade(color, tone, plain) {
    if (plain) return hex(color);
    if (tone > 0.8) return hex(color.map((v) => v + (1 - v) * 0.28));
    if (tone > 0.12) return hex(color);
    return hex(color.map((v, i) => v * 0.68 + [0.03, 0.02, 0.08][i]));
  }
  function draw(stage, genes, elements = [], pose = "idle", view = "turned") {
    const { parts, rest, fit } = model(stage, genes, elements, view);
    const { scale, middle, low } = fit;
    const shapes =
      pose === "idle" ? rest : look(parts, angles(genes, pose), view);
    const depth = new Float64Array(size * size).fill(-Infinity),
      owner = new Int32Array(size * size).fill(-1),
      grid = Array.from({ length: size }, () => Array(size).fill(null));
    for (const [part, layers] of shapes.entries())
      for (const { data, seen, plain } of layers)
        for (let k = 0, n = 0; k < seen.length; k += 12, n += 27) {
          const ax = size / 2 + (seen[k] - middle) * scale,
            ay = ground - (seen[k + 1] - low) * scale,
            bx = size / 2 + (seen[k + 4] - middle) * scale,
            by = ground - (seen[k + 5] - low) * scale,
            cx = size / 2 + (seen[k + 8] - middle) * scale,
            cy = ground - (seen[k + 9] - low) * scale;
          const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (Math.abs(area) < 1e-9) continue;
          // A pixel takes the color of whatever covers its center.
          const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
            x1 = Math.min(size - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)),
            y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
            y1 = Math.min(size - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const px = x + 0.5,
                py = y + 0.5;
              const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area,
                v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area,
                w = 1 - u - v;
              if (u < 0 || v < 0 || w < 0) continue;
              const z = u * seen[k + 2] + v * seen[k + 6] + w * seen[k + 10],
                at = y * size + x;
              if (z <= depth[at]) continue;
              depth[at] = z;
              owner[at] = part;
              const color = [6, 7, 8].map(
                (c) => (data[n + c] + data[n + 9 + c] + data[n + 18 + c]) / 3,
              );
              grid[y][x] = shade(
                color,
                u * seen[k + 3] + v * seen[k + 7] + w * seen[k + 11],
                plain,
              );
            }
        }
    // Ink goes around the body, and where one part passes in front of
    // another.
    const lines = [];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const at = y * size + x;
        for (const [i, j] of [
          [x, y - 1],
          [x, y + 1],
          [x - 1, y],
          [x + 1, y],
        ]) {
          if (i < 0 || j < 0 || i >= size || j >= size) continue;
          const next = j * size + i;
          if (
            owner[next] >= 0 &&
            (owner[at] < 0 ||
              (owner[at] !== owner[next] && depth[next] - depth[at] > 0.09))
          ) {
            lines.push([x, y]);
            break;
          }
        }
      }
    for (const [x, y] of lines) grid[y][x] = ink;
    return grid;
  }
  // The menus repeat a few poses, and public cards are often asked for again.
  const made = new Map();
  function svg(...args) {
    const key = JSON.stringify(args);
    const picture = made.get(key) ?? trace(...args);
    made.delete(key);
    made.set(key, picture);
    if (made.size > 40) made.delete(made.keys().next().value);
    return picture;
  }
  const trace = (...args) => paths(draw(...args));
  function paths(grid) {
    const runs = new Map();
    for (const [y, row] of grid.entries())
      for (let x = 0; x < size;) {
        const color = row[x];
        let end = x + 1;
        while (end < size && row[end] === color) end++;
        if (color)
          runs.set(
            color,
            (runs.get(color) ?? "") + `M${x} ${y}h${end - x}v1H${x}Z`,
          );
        x = end;
      }
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
      Array.from(runs, ([color, d]) => `<path fill="${color}" d="${d}"/>`).join(
        "",
      ) +
      "</svg>"
    );
  }
  // A player who hatched a generated pinmon has its body drawn from their
  // origin. Everyone else keeps the first pinmon.
  const body = (origin) =>
    origin?.hatched && origin.created
      ? pinmonGenes.create(origin, {}, { polyglot: origin.polyglot })
      : null;
  function of(stage, look, pose = "idle", view = "turned") {
    const genes = body(look?.origin);
    return genes
      ? svg(stage, genes, look.origin.elements, pose, view)
      : pinmonArt.svg(stage, look?.genetics, look?.traits, pose);
  }
  // The egg wears the colors of the pinmon inside. Cracks go from 0 to 3.
  function egg({ coat, second, accent }, cracks = 0) {
    const grid = Array.from({ length: size }, () => Array(size).fill(null));
    const rgb = (color) =>
      [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
    const shell = rgb(coat).map((v) => v + (1 - v) * 0.55);
    // Narrow at the top, and half as wide as it is tall below.
    const tall = 58,
      top = ground - tall;
    const half = (y) => {
      const t = (y + 0.5 - top) / tall;
      return t <= 0 || t >= 1
        ? 0
        : 23 * Math.sqrt(4 * t * (1 - t)) * (0.76 + t * 0.34);
    };
    const spots = [
      [38, 48, 5, second],
      [57, 42, 4, accent],
      [52, 63, 6, second],
      [34, 67, 4, accent],
      [62, 73, 4, second],
      [46, 34, 3, accent],
    ];
    for (let y = top; y < ground; y++)
      for (let x = 0; x < size; x++) {
        const across = (x + 0.5 - size / 2) / (half(y) || 1);
        if (Math.abs(across) >= 1) continue;
        const spot = spots.find(
          ([i, j, r]) => (x - i) ** 2 + (y - j) ** 2 < r * r,
        );
        const tone = 0.95 - (y - top) / tall - across * 0.35;
        grid[y][x] = shade(spot ? rgb(spot[3]) : shell, tone + 0.15, false);
      }
    // A jagged line that grows from the middle to both sides.
    const reach = [0, 9, 17, 30][cracks];
    for (let i = -reach; i <= reach; i++) {
      const y = 54 + Math.abs((((i % 8) + 8) % 8) - 4) * 2;
      for (const j of cracks === 3 ? [0, 1, 2] : [0, 1])
        if (grid[y + j]?.[48 + i])
          grid[y + j][48 + i] = cracks === 3 && j === 1 ? "#fff6c9" : ink;
    }
    const body = grid.map((row) => row.map(Boolean));
    for (let y = 1; y < size - 1; y++)
      for (let x = 1; x < size - 1; x++)
        if (
          !body[y][x] &&
          (body[y - 1][x] || body[y + 1][x] || body[y][x - 1] || body[y][x + 1])
        )
          grid[y][x] = ink;
    return paths(grid);
  }
  return { draw, svg, egg, body, of, size, ground };
})();
