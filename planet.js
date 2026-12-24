// The Language atlas as a small 3D planet. Drawn with plain WebGL, so there
// is no library to download. Everything is original low-poly geometry.
const planetMath = {
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  unit(a) {
    const length = Math.hypot(...a) || 1;
    return [a[0] / length, a[1] / length, a[2] / length];
  },
  turn(v, axis, angle) {
    const { add, scale, cross, dot } = planetMath;
    const c = Math.cos(angle);
    return add(
      add(scale(v, c), cross(axis, v), Math.sin(angle)),
      axis,
      dot(axis, v) * (1 - c),
    );
  },
  // The part of v that runs along the ground at p.
  along: (v, p) => planetMath.unit(planetMath.add(v, p, -planetMath.dot(v, p))),
  angle: (a, b) => Math.acos(Math.max(-1, Math.min(1, planetMath.dot(a, b)))),
  multiply(a, b) {
    const out = new Array(16).fill(0);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        for (let k = 0; k < 4; k++)
          out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return out;
  },
  // Local x is side, y is away from the ground and z is forward.
  place(p, forward, lift = 0, size = 1) {
    const { cross, scale, add } = planetMath;
    const x = scale(cross(p, forward), size);
    return [
      ...x,
      0,
      ...scale(p, size),
      0,
      ...scale(forward, size),
      0,
      ...add(p, p, lift),
      1,
    ];
  },
};
// A road circles the planet and passes all six stops.
const planetStops = (() => {
  const { add, scale, along, unit } = planetMath;
  const road = (angle) => [Math.cos(angle), Math.sin(angle), 0];
  return {
    road,
    list: [0, 1, 2, 3, 4, 5].map((i) => {
      const angle = ((i * 60 + 32) * Math.PI) / 180;
      const side = i % 2 ? -1 : 1;
      const from = (offset) =>
        unit(
          add(
            scale(road(angle), Math.cos(offset)),
            [0, 0, side],
            Math.sin(offset),
          ),
        );
      const at = from(0.3);
      return {
        at,
        visit: from(0.05),
        beside: from(-0.2),
        face: along(road(angle), at),
      };
    }),
  };
})();
function planetShapes() {
  const { add, cross, dot, unit, scale } = planetMath;
  const data = [];
  let frame = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const rgb = (hex) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const world = (v, w) =>
    [0, 1, 2].map(
      (i) =>
        v[0] * frame[i] +
        v[1] * frame[4 + i] +
        v[2] * frame[8 + i] +
        w * frame[12 + i],
    );
  function triangle(a, b, c, color, center) {
    let normal = unit(cross(add(b, a, -1), add(c, a, -1)));
    if (dot(normal, add(a, center, -1)) < 0) normal = scale(normal, -1);
    normal = unit(world(normal, 0));
    for (const point of [a, b, c])
      data.push(...world(point, 1), ...normal, ...color);
  }
  const quad = (a, b, c, d, color, center) => {
    triangle(a, b, c, color, center);
    triangle(a, c, d, color, center);
  };
  return {
    data,
    rgb,
    quad,
    at: (matrix) => (frame = matrix),
    ball([x, y, z], [rx, ry, rz], hex, parts = 8) {
      const color = rgb(hex);
      const point = (i, j) => {
        const a = (i / parts) * Math.PI * 2,
          b = (j / (parts / 2)) * Math.PI;
        return [
          x + rx * Math.cos(a) * Math.sin(b),
          y + ry * Math.cos(b),
          z + rz * Math.sin(a) * Math.sin(b),
        ];
      };
      for (let i = 0; i < parts; i++)
        for (let j = 0; j < parts / 2; j++)
          quad(
            point(i, j),
            point(i + 1, j),
            point(i + 1, j + 1),
            point(i, j + 1),
            color,
            [x, y, z],
          );
    },
    // A cylinder, cone or disc standing on y.
    column([x, y, z], low, high, height, hex, parts = 8) {
      const color = rgb(hex),
        center = [x, y + height / 2, z];
      const point = (i, r, h) => [
        x + r * Math.cos((i / parts) * Math.PI * 2),
        y + h,
        z + r * Math.sin((i / parts) * Math.PI * 2),
      ];
      for (let i = 0; i < parts; i++) {
        quad(
          point(i, low, 0),
          point(i + 1, low, 0),
          point(i + 1, high, height),
          point(i, high, height),
          color,
          center,
        );
        triangle(
          [x, y + height, z],
          point(i, high, height),
          point(i + 1, high, height),
          color,
          center,
        );
      }
    },
    // Lean tilts the box sideways around its own center.
    box([x, y, z], [w, h, d], hex, lean = 0) {
      const color = rgb(hex),
        c = Math.cos(lean),
        s = Math.sin(lean);
      const point = (i, j, k) => {
        const px = (i * w) / 2,
          py = (j * h) / 2;
        return [x + px * c - py * s, y + px * s + py * c, z + (k * d) / 2];
      };
      for (const k of [-1, 1]) {
        quad(
          point(-1, -1, k),
          point(1, -1, k),
          point(1, 1, k),
          point(-1, 1, k),
          color,
          [x, y, z],
        );
        quad(
          point(k, -1, -1),
          point(k, 1, -1),
          point(k, 1, 1),
          point(k, -1, 1),
          color,
          [x, y, z],
        );
        quad(
          point(-1, k, -1),
          point(1, k, -1),
          point(1, k, 1),
          point(-1, k, 1),
          color,
          [x, y, z],
        );
      }
    },
  };
}
function planetScenery() {
  const { add, scale, unit, along, angle, place } = planetMath;
  const shapes = planetShapes();
  const { data, rgb, ball, column, box, at } = shapes;
  const random = (n) => {
    const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // Ground, with soft patches of lighter grass.
  const grass = rgb("#86c232"),
    light = rgb("#b5dd4c");
  const ground = (i, j) => {
    const a = (i / 96) * Math.PI * 2,
      b = (j / 48) * Math.PI;
    const p = [
      Math.cos(a) * Math.sin(b),
      Math.cos(b),
      Math.sin(a) * Math.sin(b),
    ];
    const mix =
      0.5 +
      0.25 * (Math.sin(p[0] * 5 + p[2] * 3) + Math.sin(p[1] * 6 - p[0] * 4));
    data.push(...p, ...p, ...grass.map((v, k) => v + (light[k] - v) * mix));
  };
  for (let i = 0; i < 96; i++)
    for (let j = 0; j < 48; j++)
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ])
        ground(i + x, j + y);
  // Road tiles, offset like bricks between two raised edges.
  const tones = ["#f3e6d0", "#e9d7bd", "#f8eedd"].map(rgb),
    edge = rgb("#c9a98d");
  const step = (Math.PI * 2) / 120;
  const tile = (from, to, low, high, height, color) => {
    const point = (a, z) => {
      const p = unit(add(planetStops.road(a), [0, 0, z]));
      data.push(...scale(p, height), ...p, ...color);
    };
    for (const [a, z] of [
      [from, low],
      [to, low],
      [to, high],
      [from, low],
      [to, high],
      [from, high],
    ])
      point(a, z);
  };
  for (let i = 0; i < 120; i++) {
    for (let j = 0; j < 4; j++) {
      const a = (i + (j % 2) / 2) * step,
        z = -0.08 + j * 0.04;
      tile(a, a + step, z, z + 0.04, 1.002, edge);
      tile(
        a + step * 0.06,
        a + step * 0.94,
        z + 0.003,
        z + 0.037,
        1.004,
        tones[Math.floor(random(i * 4 + j) * 3)],
      );
    }
    for (const z of [-0.09, 0.08])
      tile(i * step, (i + 1) * step, z, z + 0.01, 1.008, edge);
  }
  // Each stop has its own monument on a round plaza.
  const stone = "#efe4f2";
  const monuments = [
    () => {
      box([-0.022, 0.15, 0], [0.036, 0.27, 0.05], "#4fd8b4", 0.42);
      box([0.048, 0.085, 0], [0.036, 0.15, 0.05], "#90ffdc", -0.42);
      ball([-0.085, 0.29, 0], [0.026, 0.026, 0.026], "#e9fff8");
    },
    () => {
      column([0, 0.02, 0], 0.075, 0.06, 0.1, "#b06a3c", 10);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        box(
          [Math.cos(a) * 0.085, 0.19 + Math.sin(a) * 0.085, 0],
          [0.036, 0.036, 0.045],
          "#ffc37a",
          a,
        );
      }
      ball([0, 0.19, 0], [0.08, 0.08, 0.026], "#ffab52", 16);
      ball([0, 0.19, 0], [0.03, 0.03, 0.045], "#7c4527");
    },
    () => {
      for (const [x, h] of [
        [-0.075, 0.16],
        [0, 0.25],
        [0.075, 0.2],
      ]) {
        column([x, 0.02, 0], 0.026, 0.02, h, "#58b7e6");
        ball([x, h + 0.045, 0], [0.032, 0.032, 0.032], "#d4f4ff");
      }
      box([0, 0.12, 0], [0.16, 0.014, 0.014], "#ffffff");
      box([0, 0.07, 0], [0.16, 0.014, 0.014], "#ffffff");
    },
    () => {
      box([-0.045, 0.06, 0], [0.085, 0.085, 0.085], "#ff8fbf");
      box([0.05, 0.055, 0.01], [0.075, 0.075, 0.075], "#e86ba4");
      box([0, 0.135, 0], [0.07, 0.07, 0.07], "#ffc6de");
      column([0, 0.2, 0], 0, 0.045, 0.05, "#fff0f7", 4);
      column([0, 0.25, 0], 0.045, 0, 0.05, "#ffd7e8", 4);
    },
    () => {
      for (let i = 0; i < 4; i++)
        box(
          [0, 0.035 + i * 0.03, 0],
          [0.2 - i * 0.045, 0.03, 0.2 - i * 0.045],
          i % 2 ? "#e8c866" : "#f6dc87",
        );
      column([0, 0.14, 0], 0.026, 0.014, 0.12, "#fff3c4", 4);
      column([0, 0.26, 0], 0.014, 0, 0.03, "#ffb93d", 4);
    },
    () => {
      column([0, 0.02, 0], 0.095, 0.09, 0.07, "#f7efff", 12);
      ball([0, 0.09, 0], [0.09, 0.085, 0.09], "#a98af0", 12);
      box([0, 0.05, 0.088], [0.045, 0.06, 0.02], "#5c3f9e");
      column([0, 0.17, 0], 0.005, 0.005, 0.07, "#ffffff", 4);
      ball([0, 0.255, 0], [0.024, 0.024, 0.024], "#ffe27a");
    },
  ];
  for (const [i, stop] of planetStops.list.entries()) {
    at(place(stop.at, stop.face));
    column([0, -0.01, 0], 0.145, 0.135, 0.022, "#cdb7d8", 16);
    column([0, 0.004, 0], 0.12, 0.12, 0.016, stone, 16);
    monuments[i]();
  }
  // Trees and flowers keep clear of the road and the stops.
  const trees = [];
  for (let n = 0; trees.length < 15 && n < 400; n++) {
    const z = random(n) * 1.9 - 0.95,
      a = random(n + 0.5) * Math.PI * 2,
      r = Math.sqrt(1 - z * z);
    const p = [Math.cos(a) * r, Math.sin(a) * r, z];
    if (
      Math.abs(z) < 0.24 ||
      planetStops.list.some((stop) => angle(stop.at, p) < 0.3) ||
      trees.some((other) => angle(other, p) < 0.33)
    )
      continue;
    trees.push(p);
    const size = 0.85 + random(n + 0.2) * 0.5;
    at(place(p, along([0.3, 0.2, 1], p), 0, size));
    column([0, -0.01, 0], 0.02, 0.013, 0.12, "#9a6238", 6);
    ball([0, 0.17, 0], [0.085, 0.07, 0.085], "#2f9b52");
    ball([0.045, 0.21, 0.02], [0.055, 0.05, 0.055], "#46b562");
    ball([-0.04, 0.205, -0.02], [0.05, 0.045, 0.05], "#3aa95a");
  }
  for (let n = 0; n < 170; n++) {
    const z = random(n + 900) * 1.9 - 0.95,
      a = random(n + 950) * Math.PI * 2,
      r = Math.sqrt(1 - z * z);
    const p = [Math.cos(a) * r, Math.sin(a) * r, z];
    if (
      Math.abs(z) < 0.12 ||
      planetStops.list.some((s) => angle(s.at, p) < 0.17)
    )
      continue;
    at(place(p, along([0.1, 1, 0.3], p)));
    if (n % 3) column([0, 0, 0], 0.008, 0, 0.03, "#5fa624", 4);
    else
      ball(
        [0, 0.012, 0],
        [0.011, 0.009, 0.011],
        ["#fff6d8", "#ffb3dc", "#ffdf6b"][(n % 9) / 3],
        6,
      );
  }
  return { data, trees };
}
// Turns the pixel art into a solid figure, one block per pixel.
function planetPinmon(grid) {
  const shapes = planetShapes();
  const size = 0.0068,
    depth = size * 4.5;
  const rows = grid.map((row) => Array.from({ length: 48 }, (_, x) => row[x]));
  const hex = (color) =>
    color.length === 4
      ? "#" + [...color.slice(1)].map((c) => c + c).join("")
      : color;
  const count = new Map();
  for (const color of rows.flat())
    if (color && color !== "#191835")
      count.set(color, (count.get(color) || 0) + 1);
  const coat = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "#29dabd";
  const has = (x, y) => !!rows[y]?.[x];
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < 48; x++) {
      if (!has(x, y)) continue;
      const sides = [
        has(x - 1, y),
        has(x + 1, y),
        has(x, y - 1),
        has(x, y + 1),
      ];
      const color = shapes.rgb(hex(rows[y][x]));
      // The face is only on the front.
      const back = sides.every(Boolean) ? shapes.rgb(hex(coat)) : color;
      const l = (x - 24) * size,
        r = l + size,
        b = (41 - y) * size,
        t = b + size,
        c = [(l + r) / 2, (b + t) / 2, 0];
      shapes.quad(
        [l, b, depth],
        [r, b, depth],
        [r, t, depth],
        [l, t, depth],
        color,
        c,
      );
      shapes.quad(
        [l, b, -depth],
        [r, b, -depth],
        [r, t, -depth],
        [l, t, -depth],
        back,
        c,
      );
      if (!sides[0])
        shapes.quad(
          [l, b, -depth],
          [l, b, depth],
          [l, t, depth],
          [l, t, -depth],
          color,
          c,
        );
      if (!sides[1])
        shapes.quad(
          [r, b, -depth],
          [r, b, depth],
          [r, t, depth],
          [r, t, -depth],
          color,
          c,
        );
      if (!sides[2])
        shapes.quad(
          [l, t, -depth],
          [r, t, -depth],
          [r, t, depth],
          [l, t, depth],
          color,
          c,
        );
      if (!sides[3])
        shapes.quad(
          [l, b, -depth],
          [r, b, -depth],
          [r, b, depth],
          [l, b, depth],
          color,
          c,
        );
    }
  return shapes.data;
}
// Maxi, a round firefly with a lantern tail, a scarf and an explorer's hat.
function planetMaxi() {
  const { data, ball, column, box } = planetShapes();
  ball([0, 0.062, 0], [0.043, 0.047, 0.04], "#ff9e57", 10);
  ball([0, 0.055, 0.012], [0.032, 0.036, 0.033], "#ffe3b0", 10);
  ball([0, 0.05, -0.055], [0.03, 0.03, 0.036], "#fff27a", 10);
  ball([0, 0.052, -0.034], [0.034, 0.034, 0.014], "#7a4a86", 10);
  ball([0, 0.135, 0], [0.048, 0.044, 0.044], "#ffb872", 10);
  column([0, 0.092, 0], 0.036, 0.03, 0.014, "#3f7be0", 10);
  box([0.03, 0.075, 0.03], [0.014, 0.036, 0.01], "#3f7be0", 0.25);
  for (const side of [-1, 1]) {
    ball([side * 0.025, 0.14, 0.032], [0.02, 0.024, 0.016], "#ffffff", 10);
    ball([side * 0.023, 0.14, 0.045], [0.009, 0.013, 0.007], "#2a1f4d");
    ball([side * 0.045, 0.07, 0.012], [0.011, 0.02, 0.011], "#ff9e57", 6);
    ball([side * 0.018, 0.012, 0.012], [0.014, 0.01, 0.02], "#7a4a86", 6);
    box(
      [side * 0.026, 0.205, 0.004],
      [0.004, 0.05, 0.004],
      "#7a4a86",
      side * -0.45,
    );
    ball([side * 0.038, 0.23, 0.004], [0.009, 0.009, 0.009], "#fff27a", 6);
  }
  box([0, 0.112, 0.043], [0.018, 0.005, 0.006], "#8a3b4c");
  column([0, 0.166, 0], 0.058, 0.055, 0.006, "#5d8f5a", 12);
  column([0, 0.17, 0], 0.034, 0.026, 0.024, "#6fa56a", 12);
  const wings = planetShapes();
  for (const side of [-1, 1])
    wings.ball(
      [side * 0.058, 0.115, -0.03],
      [0.044, 0.03, 0.005],
      "#e6f7ff",
      8,
    );
  return { body: data, wings: wings.data };
}
function createPlanet(canvas, onFrame) {
  const { add, scale, dot, cross, unit, turn, along, angle, multiply, place } =
    planetMath;
  const gl = canvas.getContext("webgl", { antialias: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [
      gl.VERTEX_SHADER,
      `attribute vec3 position,normal,color; uniform mat4 view,model; uniform vec3 eye;
      varying vec3 n,c; varying float far;
      void main(){ vec4 p=model*vec4(position,1.); gl_Position=view*p;
      n=mat3(model[0].xyz,model[1].xyz,model[2].xyz)*normal; c=color; far=distance(p.xyz,eye); }`,
    ],
    [
      gl.FRAGMENT_SHADER,
      `precision mediump float; varying vec3 n,c; varying float far; uniform vec3 sun; uniform float glow;
      void main(){ float l=max(dot(normalize(n),sun),0.);
      vec3 lit=c*(.66+.46*l)+vec3(.05,.02,.05)*(1.-l);
      gl_FragColor=vec4(mix(lit,vec3(1.,.78,.86),clamp((far-1.8)*.25,0.,.3))+c*glow,1.); }`,
    ],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = Object.fromEntries(
    ["view", "model", "eye", "sun", "glow"].map((name) => [
      name,
      gl.getUniformLocation(program, name),
    ]),
  );
  const mesh = (data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { buffer, count: data.length / 9 };
  };
  function draw({ buffer, count }, model, glow = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [i, name] of ["position", "normal", "color"].entries()) {
      const slot = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 36, i * 12);
    }
    gl.uniformMatrix4fv(uniform.model, false, model);
    gl.uniform1f(uniform.glow, glow);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const scenery = planetScenery();
  const land = mesh(scenery.data);
  const maxiParts = planetMaxi();
  const maxiBody = mesh(maxiParts.body),
    maxiWings = mesh(maxiParts.wings);
  const shade = planetShapes();
  shade.column([0, 0, 0], 0.06, 0.06, 0.002, "#5d9423", 16);
  const shadow = mesh(shade.data);
  const start = planetStops.road(0);
  const player = { at: start, face: [0, -1, 0], goal: null, moving: false };
  const maxi = {
    at: unit(add(planetStops.road(0.14), [0, 0, 0.1])),
    face: [0, -1, 0],
    goal: null,
  };
  // The direction that points up on screen, kept along the ground.
  let ahead = [0, 1, 0],
    pinmon = null,
    frame,
    last = 0,
    view = identity,
    eye = [0, 0, 0],
    arrive = null;
  const solid = [
    ...planetStops.list.map(({ at }) => [at, 0.17]),
    ...scenery.trees.map((at) => [at, 0.055]),
  ];
  function walk(who, direction, distance) {
    const axis = unit(cross(who.at, direction));
    const move = (v) => turn(v, axis, distance);
    who.at = unit(move(who.at));
    who.face = along(move(direction), who.at);
    if (who !== player) return;
    ahead = along(move(ahead), who.at);
    for (const [center, radius] of solid) {
      const gap = radius - angle(who.at, center);
      if (gap <= 0) continue;
      const before = who.at;
      who.at = unit(turn(who.at, unit(cross(center, who.at)), gap));
      ahead = along(ahead, who.at);
      if (who.goal && angle(before, who.at) >= distance) who.stuck += distance;
    }
  }
  function follow(who, speed) {
    const left = angle(who.at, who.goal);
    who.stuck ??= 0;
    if (left > 0.02 && who.stuck < 0.6) {
      walk(
        who,
        along(add(who.goal, who.at, -1), who.at),
        Math.min(left, speed),
      );
      return true;
    }
    who.goal = null;
    who.stuck = 0;
    return false;
  }
  // x and y are the stick or keys, with y up.
  function step(dt, x, y) {
    const power = Math.min(1, Math.hypot(x, y));
    player.moving = false;
    if (power > 0.1) {
      player.goal = null;
      if (arrive) maxi.goal = null;
      arrive = null;
      const right = cross(ahead, player.at);
      walk(player, unit(add(scale(ahead, y), right, x)), 0.62 * power * dt);
      // Turning the view a little keeps the way forward visible.
      ahead = along(turn(ahead, player.at, -x * 0.8 * dt), player.at);
      player.moving = true;
    } else if (player.goal) {
      if (follow(player, 0.72 * dt)) {
        player.moving = true;
        ahead = along(add(ahead, player.face, 1.8 * dt), player.at);
      } else {
        const done = arrive;
        arrive = null;
        done?.();
      }
    }
    if (maxi.goal) follow(maxi, 0.86 * dt);
    if (!player.moving) {
      // At rest, pinmon looks back at the player.
      const toward = along(
        add(scale(ahead, -1), cross(ahead, player.at), 0.35),
        player.at,
      );
      player.face = along(add(player.face, toward, 5 * dt), player.at);
    }
    if (!maxi.goal)
      maxi.face = along(
        angle(maxi.at, player.at) < 0.5
          ? add(player.at, maxi.at, -1)
          : maxi.face,
        maxi.at,
      );
  }
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * ratio),
      h = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== h)
      Object.assign(canvas, { width: w, height: h });
  }
  function look() {
    const aspect = canvas.width / canvas.height || 1;
    const back = aspect < 0.8 ? 2.2 : 1.85;
    eye = add(scale(player.at, 1.95), ahead, -back);
    const target = add(scale(player.at, 0.92), ahead, 0.12);
    const z = unit(add(eye, target, -1)),
      x = unit(cross(player.at, z)),
      y = cross(z, x);
    const lens = 1 / Math.tan(0.4),
      near = 0.1,
      range = 12;
    view = multiply(
      [
        lens / aspect,
        0,
        0,
        0,
        0,
        lens,
        0,
        0,
        0,
        0,
        (range + near) / (near - range),
        -1,
        0,
        0,
        (2 * range * near) / (near - range),
        0,
      ],
      [
        x[0],
        y[0],
        z[0],
        0,
        x[1],
        y[1],
        z[1],
        0,
        x[2],
        y[2],
        z[2],
        0,
        -dot(x, eye),
        -dot(y, eye),
        -dot(z, eye),
        1,
      ],
    );
    return unit(add(add(player.at, x, 0.7), z, 0.5));
  }
  // Screen position from 0 to 1, or null behind the planet.
  function project(point) {
    const p = [0, 1, 2, 3].map(
      (i) =>
        view[i] * point[0] +
        view[4 + i] * point[1] +
        view[8 + i] * point[2] +
        view[12 + i],
    );
    if (p[3] <= 0 || dot(unit(point), eye) < 0.93) return null;
    return [(p[0] / p[3] + 1) / 2, (1 - p[1] / p[3]) / 2];
  }
  function paint(time) {
    resize();
    const sun = look();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uniform.view, false, view);
    gl.uniform3fv(uniform.sun, sun);
    gl.uniform3fv(uniform.eye, eye);
    draw(land, identity);
    const calm = still();
    const hop =
      player.moving && !calm ? Math.abs(Math.sin(time / 95)) * 0.028 : 0;
    const hover = 0.05 + (calm ? 0 : Math.sin(time / 420) * 0.012);
    draw(shadow, place(player.at, player.face, 0.009));
    draw(shadow, place(maxi.at, maxi.face, 0.009, 0.7));
    if (pinmon) draw(pinmon, place(player.at, player.face, 0.01 + hop));
    const body = place(maxi.at, maxi.face, hover, 1.12);
    draw(maxiBody, body, 0.04);
    const flap = calm ? 1 : 0.8 + 0.2 * Math.sin(time / 28);
    draw(
      maxiWings,
      body.map((v, i) => (i < 3 ? v * flap : v)),
      0.15,
    );
  }
  function tick(time) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;
    step(dt, ...onFrame.input());
    paint(time);
    onFrame.after();
  }
  const planet = {
    player,
    maxi,
    project,
    start() {
      cancelAnimationFrame(frame);
      last = 0;
      frame = requestAnimationFrame(tick);
    },
    stop: () => cancelAnimationFrame(frame),
    dress(grid) {
      if (pinmon) gl.deleteBuffer(pinmon.buffer);
      pinmon = mesh(planetPinmon(grid));
    },
    // Maxi flies ahead and waits across the road from the stop.
    lead(index, done) {
      const { visit, beside, at } = planetStops.list[index];
      maxi.goal = beside;
      planet.travel(visit, done);
      if (!still()) return;
      maxi.at = beside;
      maxi.goal = null;
      player.at = visit;
      ahead = along(add(at, visit, -1), visit);
    },
    travel(goal, done = null) {
      Object.assign(player, { goal, stuck: 0 });
      arrive = done;
      if (still()) {
        player.at = goal;
        ahead = along(ahead, goal);
      }
    },
    // Where a click on the canvas lands on the ground, if it does.
    pick(px, py) {
      const z = unit(add(eye, add(scale(player.at, 0.92), ahead, 0.12), -1)),
        x = unit(cross(player.at, z)),
        y = cross(z, x),
        reach = Math.tan(0.4);
      const ray = unit(
        add(
          add(
            scale(z, -1),
            x,
            (px * 2 - 1) * reach * (canvas.width / canvas.height),
          ),
          y,
          (1 - py * 2) * reach,
        ),
      );
      const b = dot(eye, ray),
        d = b * b - dot(eye, eye) + 1;
      return d < 0 ? null : unit(add(eye, ray, -b - Math.sqrt(d)));
    },
    near() {
      if (angle(player.at, maxi.at) < 0.2) return "maxi";
      const index = planetStops.list.findIndex(
        ({ at }) => angle(at, player.at) < 0.35,
      );
      return index < 0 ? null : index;
    },
  };
  return planet;
}
