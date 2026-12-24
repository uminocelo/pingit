import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  files,
  pinmonArmor as armor,
  pinmonPicture as picture,
  pinmonSkeleton as skeleton,
} from "./pinmon-core/index.mjs";
import { createSharing, pinmonLook as look } from "./sharing.mjs";
import { migrate } from "./storage.mjs";
const origin = {
  ...{ id: 9, created: 1767225600000 },
  ...{ elements: ["fire", "wind"], element: "wind" },
};
const sets = { head: "systems", arms: "data", legs: "web" };

test("everyone is a robot, and nobody else has the one of a GitHub account", () => {
  const starter = look.of(1);
  // Without the creation date there is no skeleton to draw yet.
  for (const given of [null, {}, { origin: null }])
    assert.equal(look.of(1, given), starter);
  assert.equal(look.genes({ ...origin, created: null }), look.genes(null));
  assert.deepEqual(look.genes(origin), skeleton.create(origin));
  assert.notEqual(look.of(1, { origin }), starter);
  assert.notEqual(look.of(1, { origin }, "land"), look.of(1, { origin }));
});

test("the element medal colors the armor, and languages give its shape", () => {
  const { element, wears } = look.wear({ origin, armor: sets });
  assert.equal(element, "wind");
  assert.deepEqual(wears, armor.dress(sets, "wind"));
  assert.notEqual(
    look.of(4, { origin, armor: sets }),
    look.of(4, { origin: { ...origin, element: "fire" }, armor: sets }),
  );
  assert.equal(look.wear({}).element, "neutral");
});

test("each match skill shows in its own place, and free places stay free", () => {
  const { skills } = look.wear({
    skills: { equipped: ["", "off-note", "", "fire-burst"] },
  });
  assert.deepEqual(Object.keys(skills), ["right", "legs"]);
  assert.equal(skills.right[0], "bard");
  assert.equal(skills.legs[0], "fire");
  assert.deepEqual(look.wear({ skills: { equipped: ["nothing"] } }).skills, {});
  assert.equal(
    look.of(2, { origin, armor: sets, skills: null }),
    picture.svg(2, skeleton.create(origin), {
      ...look.wear({ origin, armor: sets }),
    }),
  );
});

test("a public card shows the robot and none of its origin", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db);
  const slug = "a".repeat(24),
    origin = {
      id: 918273645,
      created: 1767225600000,
      elements: ["fire"],
      element: "fire",
    };
  db.exec("INSERT INTO profiles VALUES('github:918273645','tester')");
  db.prepare("INSERT INTO sharing(profile,slug,handle,xp) VALUES(?,?,0,0)").run(
    "github:918273645",
    slug,
  );
  const share = createSharing(
    db,
    { pinmon: () => ({ sparks: { rank: 2 }, origin }) },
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
  const paths = look.of(2, { origin }).replace(/^<svg [^>]+>/, "");
  assert.ok(card[1].includes(paths));
  assert.doesNotMatch(card[1], /918273645|1767225600000/);
});

test("the menu loads the shared scripts in their order, before it uses them", () => {
  const html = readFileSync(new URL("index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/script src="([^"]+)"/g)].map(([, s]) => s);
  const shared = files.map((file) => "pinmon-core/" + file);
  assert.deepEqual(
    scripts.filter((name) => name.startsWith("pinmon-core/")),
    shared,
  );
  assert(scripts.indexOf(shared.at(-1)) < scripts.indexOf("look.js"));
  assert(scripts.indexOf("skills.js") < scripts.indexOf("look.js"));
  assert(scripts.indexOf("look.js") < scripts.indexOf("reveal.js"));
});

test("a chosen outfit replaces the automatic armor, also on public cards", () => {
  const plain = { origin, armor: sets };
  const dressed = { ...plain, outfit: { head: "functional", chest: "" } };
  assert.deepEqual(look.wear(dressed).wears, {
    ...look.wear(plain).wears,
    ...{ head: "functional", chest: null },
  });
  assert.notEqual(look.of(4, dressed), look.of(4, plain));
  assert.equal(look.of(4, { ...plain, outfit: {} }), look.of(4, plain));
});
