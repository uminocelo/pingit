import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createSharing } from "./sharing.mjs";
import { migrate } from "./storage.mjs";
import { DatabaseSync } from "node:sqlite";
const files =
  "sprite.js planet.js pinmon-3d.js pinmon-genes.js pinmon-creature.js pinmon-picture.js";
const { art, genes, picture } = vm.runInThisContext(
  "(() => {" +
    files
      .split(" ")
      .map((name) => readFileSync(new URL(name, import.meta.url), "utf8"))
      .join("\n") +
    "\nreturn { art: pinmonArt, genes: pinmonGenes, picture: pinmonPicture }; })()",
);
const player = (id) => ({ id, created: 1767225600000 });
const filled = (row) => row.some(Boolean);

test("every form stands on the ground inside its picture, at every stage", () => {
  let id = 0;
  for (const form of genes.limits.form)
    for (let n = 0; n < 10; n++) {
      const view = n % 2 ? "front" : "turned",
        stage = n >> 1;
      if (view === "turned") id++;
      const body = genes.create(player(id), { form });
      const known = genes.elements.slice(1, 1 + stage);
      const grid = picture.draw(stage, body, known, "idle", view);
      // A thin tip may fall between two pixels.
      const feet = grid.slice(picture.ground - 3, picture.ground);
      assert.ok(feet.some(filled), form + " reaches the ground");
      assert.ok(!filled(grid[picture.ground + 1]), form + " is not below it");
      const edges = [
        ...grid[0],
        ...grid.flatMap((row) => [row[0], row.at(-1)]),
      ];
      assert.ok(!edges.some(Boolean), form + " is not cut");
      const pixels = grid.flat().filter(Boolean).length;
      assert.ok(pixels > 700, `${form} is easy to see: ${pixels}`);
    }
});

test("poses differ, and the same pinmon always gives the same picture", () => {
  const body = genes.create(player(3)),
    poses = ["idle", "blink", "breathe", "land", "jump", "fall"];
  const all = poses.map((pose) => picture.svg(2, body, ["fire"], pose));
  assert.equal(new Set(all).size, poses.length);
  picture.svg(2, genes.create(player(4)), []);
  assert.equal(
    picture.draw(2, body, ["fire"], "jump").join(),
    picture.draw(2, body, ["fire"], "jump").join(),
  );
  assert.notEqual(all[0], picture.svg(2, body, ["water"]));
  assert.match(
    all[0],
    /^<svg [^<>]+>(<path fill="#[0-9a-f]{6}" d="[\dMhvHZ ]+"\/>)+<\/svg>$/,
  );
});

test("the front view looks straight at the face, in the middle", () => {
  for (let id = 3; id < 9; id++) {
    const body = genes.create(player(id), { form: "upright", eyes: "tall" });
    const rows = picture.draw(1, body, [], "blink", "front");
    // The visor is ink on both sides of the middle, as wide on each.
    const reach = (row, step) => {
      let x = step > 0 ? 48 : 47;
      while (row[x] === "#191835") x += step;
      return Math.abs(x - 47.5);
    };
    const [left, right] = rows
      .map((row) => [reach(row, -1), reach(row, 1)])
      .sort((a, b) => b[0] + b[1] - a[0] - a[1])[0];
    assert.ok(left > 5 && Math.abs(left - right) <= 1, `${left} and ${right}`);
    assert.notEqual(
      picture.svg(1, body, [], "idle", "front"),
      picture.svg(1, body, [], "idle"),
    );
  }
});

test("only a hatched player leaves the first pinmon", () => {
  const origin = { ...player(9), elements: ["wind"], polyglot: false };
  for (const look of [undefined, null, {}, { origin: null }, { origin }])
    assert.equal(picture.of(1, look), art.svg(1));
  const hatched = { origin: { ...origin, hatched: true } };
  // Without the creation date there is no body to draw yet.
  const waiting = { origin: { ...hatched.origin, created: null } };
  assert.equal(picture.of(1, waiting), art.svg(1));
  assert.equal(
    picture.of(1, hatched),
    picture.svg(1, genes.create(origin), ["wind"]),
  );
  assert.notEqual(picture.of(1, hatched, "land"), picture.of(1, hatched));
});

test("an egg has the colors of its pinmon, stands on the ground and cracks", () => {
  const body = genes.create(player(3));
  const eggs = [0, 1, 2, 3].map((cracks) => picture.egg(body, cracks));
  assert.equal(new Set(eggs).size, 4);
  assert.notEqual(eggs[0], picture.egg(genes.create(player(4))));
  for (const svg of eggs) {
    assert.match(
      svg,
      /^<svg [^<>]+>(<path fill="#[0-9a-f]{6}" d="[^"<>]+"\/>)+<\/svg>$/,
    );
    const rows = [...svg.matchAll(/M\d+ (\d+)h/g)].map(([, y]) => Number(y));
    assert.equal(Math.max(...rows), picture.ground);
  }
});

test("a public card shows a hatched pinmon and none of its origin", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db);
  const slug = "a".repeat(24),
    origin = {
      id: 918273645,
      created: 1767225600000,
      elements: ["fire"],
      hatched: true,
    };
  db.exec("INSERT INTO profiles VALUES('github:918273645','tester')");
  db.prepare("INSERT INTO sharing(profile,slug,handle,xp) VALUES(?,?,0,0)").run(
    "github:918273645",
    slug,
  );
  const share = createSharing(
    db,
    { pinmon: () => ({ earned: { stage: "Junior", total: 1500 }, origin }) },
    "http://localhost",
  );
  let card;
  share(
    { method: "GET", headers: {} },
    { setHeader() {} },
    new URL(`http://localhost/p/${slug}/card.svg`),
    null,
    (status, body) => (card = [status, body]),
  );
  assert.equal(card[0], 200);
  const paths = picture.of(1, { origin }).replace(/^<svg [^>]+>/, "");
  assert.ok(card[1].includes(paths));
  assert.doesNotMatch(card[1], /918273645|1767225600000/);
});
