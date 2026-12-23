// The hub and both games carry identical copies, so each also works alone.
// createPad() only interprets snapshots. The caller decides when to poll.
const padButtons = { a: 0, b: 1, x: 2, y: 3, rb: 5, start: 9 };
function createPad(armed = true) {
  const delay = 400,
    interval = 120;
  let current = null,
    held = {},
    sign = { x: 0, y: 0 },
    repeatAt = 0;
  const pressed = (pad, i) => !!pad.buttons[i]?.pressed;
  const lean = (pad, axis, low, high, limit) =>
    Number(pressed(pad, high) || pad.axes[axis] > limit) -
    Number(pressed(pad, low) || pad.axes[axis] < -limit);
  const busy = (pad) =>
    Object.values(padButtons).some((i) => pressed(pad, i)) ||
    !!lean(pad, 0, 14, 15, 0.4) ||
    !!lean(pad, 1, 12, 13, 0.4);
  // Ignore everything until all buttons are released, for example after a
  // press that opened this screen.
  function reset() {
    armed = false;
    held = {};
    sign = { x: 0, y: 0 };
  }
  function poll(list, now) {
    const pads = Array.from(list ?? []).filter((pad) => pad?.connected);
    const out = { pad: null, lost: false, x: 0, y: 0, steer: 0, press: {} };
    const known = pads.find((pad) => pad.index === current);
    if (current !== null && !known) {
      out.lost = true;
      current = null;
      held = {};
      sign = { x: 0, y: 0 };
    }
    if (!armed) armed = !pads.some(busy);
    const pad = known && busy(known) ? known : (pads.find(busy) ?? known);
    if (!pad) return out;
    if (pad.index !== current) {
      current = pad.index;
      held = {};
      sign = { x: 0, y: 0 };
    }
    out.pad = pad;
    if (!armed) return out;
    for (const [name, i] of Object.entries(padButtons)) {
      const down = pressed(pad, i);
      if (down && !held[name]) out.press[name] = true;
      held[name] = down;
    }
    // A wider threshold to engage than to release avoids stick jitter.
    let x = lean(pad, 0, 14, 15, sign.x ? 0.4 : 0.6);
    let y = lean(pad, 1, 12, 13, sign.y ? 0.4 : 0.6);
    if (x) y = 0;
    if (x !== sign.x || y !== sign.y) {
      sign = { x, y };
      repeatAt = now + delay;
      Object.assign(out, { x, y });
    } else if ((x || y) && now >= repeatAt) {
      repeatAt = now + interval;
      Object.assign(out, { x, y });
    }
    out.steer = lean(pad, 0, 14, 15, 0.35);
    return out;
  }
  return { poll, reset };
}
function rumble(pad, duration = 60, strength = 0.4) {
  try {
    if (localStorage.pingoRumble === "false") return;
  } catch {}
  // Not every browser or controller can vibrate.
  pad?.vibrationActuator
    ?.playEffect?.("dual-rumble", {
      duration,
      strongMagnitude: strength,
      weakMagnitude: strength,
    })
    ?.catch(() => {});
}
if (typeof module !== "undefined") module.exports = { createPad };
