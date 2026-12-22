// All poses use a 48px grid and the same ground anchor. The art has no
// collision geometry; the Skyrunner simulation owns its contact bounds.
const pinmonArt = (() => {
  const ink = "#191835",
    light = "#efffff",
    gold = "#ffcb56";
  const fallback = {
    eyes: "tall",
    ears: "pointed",
    silhouette: "compact",
    markings: "freckles",
    pattern: 0,
  };
  const ears = {
    pointed: [
      "xx",
      "xxx",
      "xxxx",
      "xxxxx",
      "xxxxxx",
      "xxxxxxx",
      "xxxxxxxx",
      "xxxxxxxx",
    ],
    folded: [
      " xxxxx",
      "xxxxxxx",
      "xx  xxxx",
      "xx xxxxx",
      "  xxxxxx",
      "  xxxxxx",
      "  xxxxxx",
      "  xxxxxx",
    ],
    rounded: [
      "  xxxx",
      " xxxxxx",
      "xxxxxxxx",
      "xxxxxxxx",
      "xxxxxxxx",
      "xxxxxxxx",
      " xxxxxxx",
      "  xxxxxx",
    ],
    tufted: [
      " x   x",
      " xx  xx",
      " xxxxxx",
      "xxxxxxx",
      " xxxxxxx",
      "  xxxxxx",
      " xxxxxxx",
      " xxxxxxx",
    ],
  };
  const eyes = {
    round: [" xx ", "xxxx", "xxxx", " xx "],
    tall: ["xx", "xx", "xx", "xx", "xx"],
    square: ["xxx", "xxx", "xxx"],
    wide: ["xxxx", "xxxx", "xxxx"],
  };
  const marks = {
    diamonds: [" x ", "xxx", " x "],
    chevrons: ["x x", "xxx", " x "],
    bands: ["xxx", "   ", "xxx"],
    freckles: ["x x", "   ", " x "],
  };
  const color = (hex, alt) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex : alt);
  function draw(stage, genetics, traits, pose = "idle") {
    const g = genetics?.base ?? fallback;
    const accent = color(genetics?.accents?.markings, "#ff9762");
    const trail = color(genetics?.accents?.movement, "#96eaff");
    const grid = Array.from({ length: 48 }, () => Array(48).fill(null));
    function box(x, y, w, h, c) {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) grid[j][i] = c;
    }
    function pair(x, y, w, h, c) {
      box(x, y, w, h, c);
      box(48 - x - w, y, w, h, c);
    }
    function stamp(x, y, rows, c, both = true) {
      rows.forEach((row, j) =>
        [...row].forEach((v, i) => {
          if (v === "x") (both ? pair : box)(x + i, y + j, 1, 1, c);
        }),
      );
    }
    function outline() {
      const filled = [];
      grid.forEach((row, y) =>
        row.forEach((c, x) => {
          if (c && c !== ink) filled.push([x, y]);
        }),
      );
      for (const [x, y] of filled)
        for (const [i, j] of [
          [x, y - 1],
          [x, y + 1],
          [x - 1, y],
          [x + 1, y],
        ])
          if (!grid[j][i]) grid[j][i] = ink;
    }
    const air = pose === "jump" || pose === "fall",
      land = pose === "land",
      breath = pose === "breathe";
    const step = stage >= 2 ? 2 : stage;
    const y =
      24 -
      step * 2 +
      (land ? 3 : air ? -2 : breath ? -1 : 0) -
      (g.silhouette === "tall" ? 2 : 0);
    const x = 14 - step - (g.silhouette === "broad" ? 2 : 0) - (land ? 1 : 0);
    const bottom = land ? 39 : air ? 35 : 37;
    const coat = ["#4bded6", "#29dabd", "#24cfcb", "#40d3eb", "#67e9dc"][stage];
    const shade = "#188ba5";
    const rim = stage === 4 ? gold : "#aeffff";
    // Boots, rear fins and scarf tails follow the direction of travel.
    const foot = air ? (pose === "fall" ? 39 : 37) : 41;
    pair(15 - (land ? 2 : 0), bottom - 2, 6, foot - bottom + 2, ink);
    pair(15 - (land ? 2 : 0), bottom - 2, 6, foot - bottom + 1, shade);
    pair(15 - (land ? 2 : 0), foot - 2, 5, 2, coat);
    if (stage >= 2) {
      const wingY = y + (air ? 3 : 8);
      for (let i = 0; i < 3; i++) {
        pair(4 + i * 2, wingY + i * 4, 10 - i, 3, stage === 4 ? gold : trail);
        pair(4 + i * 2, wingY + i * 4, 4, 1, light);
      }
    }
    const tail = land ? 37 : air ? 33 : breath ? 32 : 34;
    if (stage >= 1) {
      box(6, tail - 1, 12, 4, "#bf465a");
      box(5, tail - 2, 7, 3, "#ff8062");
      box(5, tail - 2, 3, 1, "#ffe096");
    }
    outline();
    // Stepped body with a wider lower half for pear silhouettes.
    const pear = g.silhouette === "pear" ? 2 : 0;
    box(x + 3, y - 1, 42 - 2 * x, bottom - y + 2, shade);
    box(x, y + 2, 48 - 2 * x, bottom - y - 4, coat);
    box(x + 2, y, 44 - 2 * x, 5, coat);
    box(x - pear, y + 8, 48 - 2 * (x - pear), bottom - y - 9, coat);
    stamp(x, y - 7, ears[g.ears], coat);
    stamp(x + 2, y - 4, ["x", "xx", "xxx"], shade);
    pair(x + 3, y, 4, 1, light);
    pair(x + 1, y + 3, 1, 3, "#a5fff2");
    box(x + 6, y, 36 - 2 * x, 1, "#a5fff2");
    outline();
    // Visor and eyes stay centered for every form.
    const eyeY = y + 5;
    box(15, eyeY - 1, 18, 8, ink);
    pair(14, eyeY, 1, 6, ink);
    const eye = pose === "blink" ? ["xxx"] : eyes[g.eyes];
    stamp(
      19 - Math.floor(eye[0].length / 2),
      eyeY + Math.floor((6 - eye.length) / 2),
      eye,
      light,
    );
    pair(15, eyeY + 5, 2, 1, "#fb93a3");
    if (stage >= 1) {
      const band = bottom - 2;
      box(14, band, 20, 3, ink);
      box(15, band, 18, 2, "#ff735b");
      box(16, band, 9, 1, "#ffca7e");
      box(26, band, 3, 2, gold);
      if (stage >= 3) {
        box(4, tail - 4, 6, 3, "#ff735b");
        box(4, tail - 4, 4, 1, "#ffe096");
      }
    }
    // A seeded forehead motif and paired cheek pixels remain visible under armor.
    const markX = 22 + (g.pattern % 2);
    stamp(markX - 1, y, marks[g.markings], ink, false);
    stamp(markX, y, marks[g.markings], accent, false);
    if (stage > 0) pair(x + 1, eyeY + 2, 2, 1 + ((g.pattern >> 2) % 3), accent);
    if (stage >= 2) {
      const armY = air ? y + 6 : bottom - 6;
      pair(x - 3, armY, 6, 7, ink);
      pair(x - 2, armY + 1, 4, 5, stage >= 3 ? "#7173ba" : shade);
      pair(x - 2, armY + 1, 3, 2, stage >= 3 ? rim : coat);
      if (stage >= 3) {
        pair(x - 5, armY - 2, 8, 5, ink);
        pair(x - 4, armY - 1, 6, 3, "#8e8fe1");
        pair(x - 4, armY - 1, 6, 1, rim);
        pair(x - 3, armY, 2, 1, light);
        box(20, bottom - 3, 8, 4, ink);
        box(21, bottom - 3, 6, 3, "#878cd9");
        box(22, bottom - 3, 4, 3, rim);
      }
    }
    // Emit motion cues behind the outline without enlarging the body.
    const parallel = traits?.paradigms?.["concurrent computing"] ?? 0;
    const functional = traits?.paradigms?.["functional programming"] ?? 0;
    if (air) {
      pair(11, 39, 2, 3, trail);
      if (parallel > 0) pair(8, 40, 1, 2 + Math.round(3 * parallel), trail);
    }
    if (land) {
      pair(5, 40, 6, 1, trail);
      if (functional > 0) pair(7, 42, 4 + Math.round(4 * functional), 1, trail);
    }
    if (stage === 4) {
      const crown = breath ? 3 : 4;
      box(18, crown, 12, 1, gold);
      box(18, crown + 3, 12, 1, gold);
      pair(16, crown + 1, 2, 2, gold);
      box(21, crown, 5, 1, light);
      pair(5, breath ? 9 : 11, 1, 5, rim);
      pair(3, breath ? 11 : 13, 5, 1, rim);
      pair(10, 6, 2, 2, trail);
    }
    return grid;
  }

  function svg(...args) {
    const paths = new Map();
    for (const [y, row] of draw(...args).entries()) {
      for (let x = 0; x < row.length;) {
        const c = row[x];
        let end = x + 1;
        while (end < row.length && row[end] === c) end++;
        if (c)
          paths.set(
            c,
            (paths.get(c) || "") +
              "M" +
              x +
              " " +
              y +
              "h" +
              (end - x) +
              "v1H" +
              x +
              "Z",
          );
        x = end;
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 48 48" shape-rendering="crispEdges">' +
      Array.from(
        paths,
        ([c, d]) => '<path fill="' + c + '" d="' + d + '"/>',
      ).join("") +
      "</svg>"
    );
  }
  return { draw, svg };
})();
if (typeof module !== "undefined") module.exports = pinmonArt;
