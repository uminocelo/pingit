import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import gamepad from "./gamepad.js";
const { createPad } = gamepad;
const pad = (down = [], axes = [0, 0], index = 0) => ({
  index,
  connected: true,
  axes,
  buttons: Array.from({ length: 16 }, (_, i) => ({
    pressed: down.includes(i),
  })),
});

test("each button fires once per press, even while another is held", () => {
  const input = createPad();
  assert.deepEqual(input.poll([pad([0])], 0).press, { a: true });
  assert.deepEqual(input.poll([pad([0])], 40).press, {});
  assert.deepEqual(input.poll([pad([0, 1])], 80).press, { b: true });
  input.poll([pad()], 120);
  assert.deepEqual(input.poll([pad([0])], 160).press, { a: true });
});

test("directions repeat after a delay and change immediately", () => {
  const input = createPad();
  const x = (axes, now) => input.poll([pad([], axes)], now).x;
  assert.equal(x([0.5, 0], 0), 0);
  assert.equal(x([0.7, 0], 10), 1);
  assert.equal(x([0.5, 0], 200), 0);
  assert.equal(x([0.7, 0], 410), 1);
  assert.equal(x([0.7, 0], 450), 0);
  assert.equal(x([0.7, 0], 530), 1);
  assert.equal(x([-0.7, 0], 540), -1);
  assert.equal(input.poll([pad([13])], 600).y, 1);
});

test("a held launch button is ignored until everything is released", () => {
  const input = createPad(false);
  assert.deepEqual(input.poll([pad([0, 15])], 0).press, {});
  assert.equal(input.poll([pad([15])], 10).steer, 0);
  input.poll([pad()], 20);
  assert.deepEqual(input.poll([pad([0])], 30).press, { a: true });
  input.reset();
  assert.deepEqual(input.poll([pad([1])], 40).press, {});
});

test("only a pad that was used reports a disconnect", () => {
  const input = createPad();
  assert.equal(input.poll([pad()], 0).pad, null);
  assert.equal(input.poll([null], 10).lost, false);
  assert.equal(input.poll([null, pad([0], [0, 0], 1)], 20).pad.index, 1);
  assert.equal(input.poll([null, null], 30).lost, true);
  assert.equal(input.poll([null, null], 40).lost, false);
  assert.deepEqual(input.poll([pad([0])], 50).press, { a: true });
});

test("hub and games ship the same controller module", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  for (const game of ["pingo-tamagotchi", "pingo-skyrunner"])
    assert.equal(read(game + "/gamepad.js"), read("gamepad.js"));
});
