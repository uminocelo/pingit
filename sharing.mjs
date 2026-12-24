import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { pinmonGenes, pinmonPicture } from "./pinmon-core/index.mjs";
import pinmonArt from "./sprite.js";
import { stages } from "./evolution/progression.mjs";

// The hub's own script chooses the pinmon, so a public card shows the same one.
const chooser = readFileSync(new URL("look.js", import.meta.url), "utf8");
export const pinmonLook = vm.runInThisContext(
  `(pinmonArt, pinmonGenes, pinmonPicture) => { ${chooser}\nreturn pinmonLook; }`,
  { filename: "look.js" },
)(pinmonArt, pinmonGenes, pinmonPicture);

// Only this projection can reach either public renderer. The sprite is
// generated from fixed pixel shapes and palette values, never profile markup.
function display(pinmon, login, settings) {
  const index = Math.max(
    0,
    stages.findIndex(([stage]) => stage === pinmon.earned?.stage),
  );
  return {
    stage: stages[index][0],
    sprite: pinmonLook.of(index, pinmon),
    handle:
      settings.handle && /^[a-z0-9-]{1,39}$/i.test(login) ? "@" + login : "",
    xp:
      settings.xp && pinmon.earned
        ? pinmon.earned.total.toLocaleString("en-US") + " XP"
        : "",
  };
}
function card({ sprite, stage, handle, xp }) {
  const label = ["Pingit", handle, "pinmon", stage, xp]
    .filter(Boolean)
    .join(" · ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="188" viewBox="0 0 540 188" role="img" aria-label="${label}">
<title>${label}</title>
<defs>
<linearGradient id="sky" x2="1" y2="1"><stop stop-color="#45447e"/><stop offset="1" stop-color="#181731"/></linearGradient>
<radialGradient id="halo"><stop stop-color="#a8a2ff" stop-opacity=".42"/><stop offset="1" stop-color="#9286e7" stop-opacity="0"/></radialGradient>
</defs>
<rect width="540" height="188" rx="20" fill="url(#sky)"/>
<circle cx="94" cy="91" r="91" fill="url(#halo)"/>
<path d="M20 157Q140 102 281 146T540 131M3 167Q115 124 258 155T535 145" stroke="#b2abff" stroke-opacity=".22" fill="none"/>
<path fill="#adfff0" d="M33 38h3v9h-3zM30 41h9v3h-9zM147 24h3v9h-3zM144 27h9v3h-9zM486 40h4v4h-4zM505 22h2v2h-2zM148 119h2v2h-2z"/>
<ellipse cx="94" cy="148" rx="44" ry="6" fill="#171632" opacity=".65"/>
${sprite.replace("<svg ", '<svg x="22" y="21" width="144" height="144" ')}
<g font-family="system-ui, sans-serif">
<text x="190" y="48" font-size="15" letter-spacing="3" font-weight="700" fill="#91f0df">PINGIT  /  PINMON</text>
<text x="188" y="98" font-size="38" font-weight="700" fill="#fff">${stage}</text>
${xp ? '<text x="190" y="127" font-size="18" fill="#ffdc9c">' + xp + "</text>" : ""}
${handle ? '<text x="190" y="161" font-size="' + (handle.length > 30 ? 12 : 16) + '" font-family="monospace" fill="#e5e4ff">' + handle + "</text>" : ""}
</g></svg>`;
}
function page(data) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${data.handle || "Pinmon"} · Pingit</title>
<style>body{margin:0;display:grid;place-items:center;min-height:100svh;background:radial-gradient(ellipse at top,#51558b,#17152e 75%);color:white;font:16px system-ui}main{width:min(92vw,540px)}svg[role=img]{display:block;width:100%;height:auto;box-shadow:0 25px 65px #08072266;border-radius:20px}a{color:#aaffe9}footer{display:flex;justify-content:space-between;align-items:center;padding:20px 5px;font-size:14px}</style>
<main>${card(data)}<footer>Pinmon on Pingit<a href="/">Meet your pinmon →</a></footer></main></html>`;
}
export function createSharing(db, sync, origin) {
  const current = db.prepare(
    "SELECT slug,handle,xp FROM sharing WHERE profile=?",
  );
  const find = db.prepare(
    "SELECT profile,login,handle,xp FROM sharing JOIN profiles ON profiles.id=sharing.profile WHERE slug=?",
  );
  const publish = db.prepare(
    "INSERT INTO sharing(profile,slug,handle,xp) VALUES(?,?,?,?) ON CONFLICT(profile) DO NOTHING",
  );
  const revoke = db.prepare("DELETE FROM sharing WHERE profile=? AND slug=?");
  function settings(profile, send) {
    const row = current.get(profile);
    return send(
      200,
      JSON.stringify(
        row
          ? {
              url: origin + "/p/" + row.slug,
              handle: !!row.handle,
              xp: !!row.xp,
            }
          : { url: null },
      ),
      "application/json",
    );
  }
  return function sharing(req, res, url, session, send) {
    const match = url.pathname.match(
      /^\/p\/([a-zA-Z0-9_-]{24})(\/card\.svg)?$/,
    );
    if (match) {
      if (!["GET", "HEAD"].includes(req.method)) return send(405);
      const row = find.get(match[1]);
      if (!row) return send(404);
      const data = display(sync.pinmon(row.profile), row.login, row);
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      );
      if (!match[2]) return send(200, page(data), "text/html");
      const svg = card(data);
      const tag = '"' + createHash("sha256").update(svg).digest("hex") + '"';
      // Even conditional requests must first resolve an active publication.
      res.setHeader(
        "Cache-Control",
        "public, max-age=0, no-cache, must-revalidate",
      );
      res.setHeader("ETag", tag);
      if (req.headers["if-none-match"] === tag) return send(304);
      return send(200, svg, "image/svg+xml");
    }
    if (url.pathname !== "/api/sharing") return send(404);
    if (!session?.user) return send(401);
    if (!session.user.verified) return send(403);
    const { profile } = session;
    if (req.headers["x-pingit-profile"] !== profile) return send(409);
    if (req.method === "GET") {
      if (!url.searchParams.has("preview")) return settings(profile, send);
      const data = display(sync.pinmon(profile), session.login, {
        handle: url.searchParams.has("handle"),
        xp: url.searchParams.has("xp"),
      });
      return send(200, card(data), "image/svg+xml");
    }
    if (req.method !== "POST" && req.method !== "DELETE") return send(405);
    if (req.headers.origin !== origin) return send(403);
    if (req.method === "DELETE") {
      if (
        !revoke.run(profile, req.headers["x-pingit-publication"] || "").changes
      )
        return send(409);
    } else {
      const selected = req.headers["x-pingit-fields"];
      if (
        !["pinmon", "pinmon,handle", "pinmon,xp", "pinmon,handle,xp"].includes(
          selected,
        )
      )
        return send(400);
      if (
        !publish.run(
          profile,
          randomBytes(18).toString("base64url"),
          Number(selected.includes("handle")),
          Number(selected.includes("xp")),
        ).changes
      )
        return send(409);
    }
    return settings(profile, send);
  };
}
