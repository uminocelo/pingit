import { isIP } from "node:net";

// Fixed windows in memory are enough for the single server process.
export function createLimiter(limit, windowMs, now = Date.now, max = 10000) {
  const hits = new Map();
  // Returns 0 when allowed, otherwise the seconds until the window ends.
  return function take(key) {
    const time = now();
    let entry = hits.get(key);
    if (!entry || entry.until <= time) {
      hits.delete(key);
      if (hits.size >= max) {
        for (const [old, { until }] of hits)
          if (until <= time) hits.delete(old);
        if (hits.size >= max) hits.delete(hits.keys().next().value);
      }
      hits.set(key, (entry = { count: 0, until: time + windowMs }));
    }
    if (entry.count >= limit) return Math.ceil((entry.until - time) / 1000);
    entry.count++;
    return 0;
  };
}

export function proxyHops(value) {
  if (!value) return 0;
  if (!/^[0-9]$/.test(value))
    throw Error("Set TRUST_PROXY to the number of proxies (0-9)");
  return Number(value);
}

// Clients can invent forwarded addresses. Only the entries appended by the
// configured number of proxies count, read from the right.
export function clientAddress(req, hops) {
  const direct = req.socket.remoteAddress ?? "";
  const forwarded = (req.headers["x-forwarded-for"] ?? "")
    .split(",")
    .map((part) => part.trim());
  const candidate = hops ? forwarded.at(-hops) : "";
  const address = (isIP(candidate ?? "") ? candidate : direct)
    .replace(/%.*$/, "")
    .replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIP(address) !== 6) return address;
  // One household or server usually controls a whole IPv6 /64.
  const [head, tail] = new URL("http://[" + address + "]").hostname
    .slice(1, -1)
    .split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return groups.slice(0, 4).join(":") + "::/64";
}
