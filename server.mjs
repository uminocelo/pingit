import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const {
  GITHUB_CLIENT_ID: id,
  GITHUB_CLIENT_SECRET: secret,
  APP_URL = "http://localhost:3000",
} = process.env;
const { origin, protocol, hostname } = new URL(APP_URL);
if (protocol !== "https:" && !["localhost", "127.0.0.1"].includes(hostname))
  throw Error("Set HTTPS APP_URL");
const callback = origin + "/auth/callback";
const enabled = Boolean(id && secret);
const random = () => randomBytes(32).toString("base64url");
const sessions = new Map();
setInterval(() => {
  for (const [key, s] of sessions)
    if (s.until < Date.now()) sessions.delete(key);
}, 60000).unref();
const files = new Map();
function add(dir, names) {
  for (const file of names.split(" ")) {
    const path = dir + file;
    files.set(path, readFileSync(new URL("." + path, import.meta.url)));
  }
}
add("/", "index.html menu.css menu.js hub.js");
add("/pingo-tamagotchi/", "index.html style.css game.js app.js");
add("/pingo-skyrunner/", "index.html style.css game.js physics.js");
async function github(url, options) {
  const r = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Accept: "application/json", ...options.headers },
  });
  if (!r.ok) throw Error();
  return r.json();
}
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "frame-ancestors 'self'; base-uri 'none'; object-src 'none'",
  );
  const send = (status, data = "", type = "text/plain") => {
    res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
    res.end(data);
  };
  const redirect = (url) => {
    res.setHeader("Location", url);
    send(303);
  };
  const key = req.headers.cookie?.match(/(?:^|; *)pingo_sid=([\w-]+)/)?.[1];
  const session = sessions.get(key);
  const valid = session?.until > Date.now();
  function replace(data, seconds) {
    sessions.delete(key);
    const token = random();
    if (seconds)
      sessions.set(token, { ...data, until: Date.now() + seconds * 1000 });
    res.setHeader(
      "Set-Cookie",
      "pingo_sid=" +
        token +
        "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" +
        seconds +
        (protocol === "https:" ? "; Secure" : ""),
    );
  }
  try {
    const url = new URL(req.url, origin);
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (req.method === "POST" && path === "/auth/logout") {
      if (req.headers.origin !== origin) return send(403);
      replace({}, 0);
      return send(204);
    }
    if (req.method !== "GET") return send(405);
    if (files.has(path))
      return send(
        200,
        files.get(path),
        { html: "text/html", css: "text/css", js: "text/javascript" }[
          path.split(".").pop()
        ],
      );
    if (path === "/api/session")
      return send(
        200,
        JSON.stringify({ enabled, user: (valid && session.user) || null }),
        "application/json",
      );
    if (!enabled) return send(404);
    if (path === "/auth/login") {
      if (sessions.size >= 10000) return send(503, "Try later");
      const state = random(),
        verifier = random();
      replace({ state, verifier }, 600);
      return redirect(
        "https://github.com/login/oauth/authorize?" +
          new URLSearchParams({
            client_id: id,
            redirect_uri: callback,
            state,
            code_challenge_method: "S256",
            code_challenge: createHash("sha256")
              .update(verifier)
              .digest("base64url"),
          }),
      );
    }
    if (path === "/auth/callback") {
      const code = url.searchParams.get("code");
      if (
        !valid ||
        !session.verifier ||
        session.state !== url.searchParams.get("state") ||
        !code
      )
        return redirect("/?login=failed");
      sessions.delete(key);
      const token = await github(
        "https://github.com/login/oauth/access_token",
        {
          method: "POST",
          body: new URLSearchParams({
            client_id: id,
            client_secret: secret,
            code,
            redirect_uri: callback,
            code_verifier: session.verifier,
          }),
        },
      );
      if (!token.access_token) throw Error();
      const user = await github("https://api.github.com/user", {
        headers: { Authorization: "Bearer " + token.access_token },
      });
      if (!user.login || !user.id) throw Error();
      replace({ user: { id: user.id, login: user.login } }, 86400);
      return redirect("/");
    }
    send(404);
  } catch {
    redirect("/?login=failed");
  }
}).listen(3000);
