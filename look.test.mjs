import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import art from "./sprite.js";
import {
  files,
  pinmonGenes as genes,
  pinmonPicture as picture,
} from "./pinmon-core/index.mjs";
import { createSharing, pinmonLook as look } from "./sharing.mjs";
import { migrate } from "./storage.mjs";
const player = (id) => ({ id, created: 1767225600000 });
test("only a hatched player leaves the first pinmon", () => {
  const origin = { ...player(9), elements: ["wind"], polyglot: false };
  for (const given of [undefined, null, {}, { origin: null }, { origin }])
    assert.equal(look.of(1, given), art.svg(1));
  const hatched = { origin: { ...origin, hatched: true } };
  // Without the creation date there is no body to draw yet.
  const waiting = { origin: { ...hatched.origin, created: null } };
  assert.equal(look.of(1, waiting), art.svg(1));
  assert.equal(
    look.of(1, hatched),
    picture.svg(1, genes.create(origin), ["wind"]),
  );
  assert.notEqual(look.of(1, hatched, "land"), look.of(1, hatched));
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
  const paths = look.of(1, { origin }).replace(/^<svg [^>]+>/, "");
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
  assert(scripts.indexOf("look.js") < scripts.indexOf("reveal.js"));
});
