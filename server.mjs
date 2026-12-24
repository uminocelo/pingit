import card from "./card.js";
import { createSeal } from "./seal.mjs";
import { createSharing } from "./sharing.mjs";
import { files as coreFiles } from "./pinmon-core/index.mjs";
import { clientAddress, createLimiter, proxyHops } from "./limits.mjs";
import {
  deleteProfile,
  onlineSaves,
  purgeNicknames,
  chooseElement,
  meetRobot,
  rememberOrigin,
  retainNickname,
  spendSpark,
  chooseSkills,
  chooseOutfit,
  awardGoals,
  recordFeat,
  seePieces,
} from "./storage.mjs";
import { createSync } from "./sync.mjs";
import { createAtlas, routes as routeList } from "./evolution/atlas.mjs";
import { catalog, publicDataClient, languageCount } from "./public-data.mjs";
const atlas = createAtlas(catalog);
const routes = routeList
  .map(([id, name, languages]) => ({ id, name, stops: atlas.route(languages) }))
  .filter(({ stops }) => stops);
const standardRoute = routes.find(({ id }) => id === "first-route")?.stops;
const publicData = publicDataClient(process.env.GITHUB_DATA_TOKEN);
import { DatabaseSync } from "node:sqlite";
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
const hops = proxyHops(process.env.TRUST_PROXY);
if (import.meta.main && protocol === "https:" && !hops)
  console.warn(
    "TRUST_PROXY is not set. Behind a proxy all visitors share one rate limit.",
  );
const limitSignIn = createLimiter(20, 600000);
const limitSync = createLimiter(120, 600000);
const limitCards = createLimiter(60, 600000);
const limitSaves = createLimiter(300, 600000);
const limitSparks = createLimiter(120, 600000);
const random = () => randomBytes(32).toString("base64url");

const db = new DatabaseSync(process.env.DB_PATH || "pingit.sqlite");
const sync = createSync(db, publicData);
const saves = onlineSaves(db);
const cards = createSeal(db, process.env.CARD_KEY);
const sharing = createSharing(db, sync, origin);
if (import.meta.main)
  setInterval(
    () =>
      sync
        .tick()
        .then((result) => {
          if (result)
            console.info(JSON.stringify({ event: "github-sync", ...result }));
        })
        .catch(() => console.error("Sync queue unavailable")),
    1000,
  ).unref();
const digest = (value) =>
  createHash("sha256")
    .update(value || "")
    .digest("hex");
const remove = db.prepare("DELETE FROM sessions WHERE hash=?");
const cleanup = db.prepare("DELETE FROM sessions WHERE expires<=?");
cleanup.run(Date.now());
setInterval(() => cleanup.run(Date.now()), 60000).unref();
purgeNicknames(db);
setInterval(() => purgeNicknames(db), 3600000).unref();
const health = db.prepare("SELECT count(*) FROM github_pause");
const welcome = readFileSync(new URL("login.html", import.meta.url), "utf8");
const files = new Map();
function add(dir, names) {
  for (const file of names.split(" ")) {
    const path = dir + file;
    files.set(path, readFileSync(new URL("." + path, import.meta.url)));
  }
}
add(
  "/",
  "index.html menu.css gamepad.js menu.js skills.js goals.js look.js reveal.js medals.js wardrobe.js rewards.js journal.js planet.js world.js atlas-planet.js badges.js postcards.js card.js sparks.js energy.js talents.js memory.js online.js publish.js removal.js hub.js",
);
add("/pinmon-core/", coreFiles.join(" "));
add("/pingo-tamagotchi/", "index.html style.css gamepad.js game.js app.js");
add("/pingo-skyrunner/", "index.html style.css gamepad.js game.js physics.js");
const failures = new Map(
  Object.entries({
    cookie:
      "The sign-in cookie was missing or expired. Allow cookies for Pingit and start again.",
    state: "This sign-in was replaced. Start again in one tab.",
    denied: "GitHub authorization was canceled.",
    code: "GitHub did not return an authorization code. Start again.",
    incorrect_client_credentials:
      "GitHub rejected the OAuth app credentials. Check Pingit’s client ID and secret.",
    redirect_uri_mismatch:
      "GitHub rejected the redirect URI. Check the OAuth app callback URL.",
    bad_verification_code:
      "GitHub rejected the one-time code. Start a fresh sign-in.",
    token: "Pingit could not exchange the code with GitHub.",
    profile: "Pingit could not load your GitHub profile.",
    save: "Pingit could not save your session.",
  }),
);
async function github(url, options) {
  const r = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Accept: "application/json", ...options.headers },
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.json();
}
export function createPingitServer() {
  return createServer(async (req, res) => {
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
    if (req.url === "/healthz") {
      try {
        health.get();
        return send(200, "ok");
      } catch {
        return send(503, "database unavailable");
      }
    }
    // Returns whole minutes to wait, or 0 when the request may continue.
    const readBody = async (limit) => {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) return null;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks).toString("utf8");
    };
    const limited = (take) => {
      const wait = take(clientAddress(req, hops));
      if (wait) res.setHeader("Retry-After", wait);
      return Math.ceil(wait / 60);
    };
    const redirect = (url) => {
      res.setHeader("Location", url);
      send(303);
    };
    const key = req.headers.cookie?.match(/(?:^|; *)pingo_sid=([\w-]+)/)?.[1];
    const session = db
      .prepare(
        "SELECT state,verifier,expires AS until,profile,login FROM sessions LEFT JOIN profiles ON profile=profiles.id WHERE hash=?",
      )
      .get(digest(key));
    if (session?.profile) {
      const [kind, value] = session.profile.split(":");
      session.user = {
        login: session.login,
        saveKey: session.profile,
        verified: kind === "github",
        id: kind === "github" ? Number(value) : null,
      };
    }
    const valid = session?.until > Date.now();
    function replace(data, seconds) {
      remove.run(digest(key));
      const token = random();
      if (seconds) {
        let profile = null;
        if (data.user) {
          profile = data.user.id
            ? "github:" + data.user.id
            : "nickname:" + data.user.login;
          db.prepare(
            "INSERT INTO profiles VALUES(?,?) ON CONFLICT(id) DO UPDATE SET login=excluded.login",
          ).run(profile, data.user.login);
          if (data.user.id) rememberOrigin(db, profile, data.user.created);
          else retainNickname(db, profile);
        }
        db.prepare("INSERT INTO sessions VALUES(?,?,?,?,?)").run(
          digest(token),
          profile,
          data.state || null,
          data.verifier || null,
          Date.now() + seconds * 1000,
        );
      }
      res.setHeader(
        "Set-Cookie",
        "pingo_sid=" +
          token +
          "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" +
          seconds +
          (protocol === "https:" ? "; Secure" : ""),
      );
    }
    let stage = "cookie";
    function fail(reason, err) {
      console.warn(
        "OAuth callback failed:",
        reason,
        err?.message?.match(/^HTTP [0-9]{3}$/)?.[0] || "",
      );
      return redirect("/?login=" + reason);
    }
    try {
      const url = new URL(req.url, origin);
      const path = url.pathname === "/" ? "/index.html" : url.pathname;
      if (path === "/api/sharing" || path.startsWith("/p/")) {
        return sharing(req, res, url, valid ? session : null, send);
      }
      if (path === "/api/account") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "DELETE") return send(405);
        if (req.headers.origin !== origin || !session.user.verified)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        deleteProfile(db, session.profile);
        replace({}, 0);
        return send(204);
      }
      if (path === "/api/save") {
        if (!valid || !session.user) return send(401);
        if (!["GET", "PUT", "DELETE"].includes(req.method)) return send(405);
        if (!session.user.verified) return send(403);
        if (req.method !== "GET" && req.headers.origin !== origin)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        const wait = limitSaves(session.profile);
        if (wait) {
          res.setHeader("Retry-After", wait);
          return send(429);
        }
        const revision = url.searchParams.get("revision") ?? "";
        if (req.method === "DELETE") {
          saves.remove(session.profile);
          return send(204);
        }
        if (req.method === "GET") {
          const current = saves.get(session.profile);
          return current && current.revision === revision
            ? send(204)
            : send(200, JSON.stringify(current), "application/json");
        }
        const body = await readBody(500000);
        if (body === null) return send(413);
        let save;
        try {
          save = card.parse(body);
        } catch {
          return send(400);
        }
        // Evolution and postcards already have their own server records.
        const result = saves.put(session.profile, revision, {
          ...save,
          owner: session.user.login,
          postcards: [],
          look: null,
          seal: null,
        });
        return result
          ? send(200, JSON.stringify(result), "application/json")
          : send(412);
      }
      if (path === "/api/card/seal" || path === "/api/card/open") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin) return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        if (limited(limitCards)) return send(429);
        const body = await readBody(card.maxBytes);
        if (body === null) return send(413);
        if (path === "/api/card/seal") {
          let save;
          try {
            save = card.parse(body);
          } catch {
            return send(400);
          }
          // Never trust a form sent by the browser. It comes from this
          // server's records, or from a card this server opened.
          let look = null;
          if (session.user.verified) {
            const { earned, sparks, traits, origin, armor, outfit } =
              sync.pinmon(session.profile);
            if (earned && traits)
              look = {
                owner: session.user.login,
                level: sparks.level,
                total: earned.total,
                traits,
                origin,
                armor,
                outfit,
              };
          } else look = JSON.parse(cards.open("look", save.seal) ?? "null");
          const sealed = {
            ...save,
            owner: session.user.login,
            savedAt: Date.now(),
            look,
            seal: null,
          };
          return send(200, cards.seal("card", JSON.stringify(sealed)));
        }
        const text = cards.open("card", body.trim());
        if (text === null) return send(422);
        const save = card.parse(text);
        if (save.look)
          save.seal = cards.seal("look", JSON.stringify(save.look));
        return send(200, JSON.stringify(save), "application/json");
      }
      if (path === "/api/pinmon/reveal") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin || !session.user.verified)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        return send(
          sync.acknowledgeReveal(session.profile, url.searchParams.get("rank"))
            ? 204
            : 400,
        );
      }
      if (
        [
          "/api/pinmon/element",
          "/api/pinmon/met",
          "/api/pinmon/outfit",
          "/api/pinmon/feat",
          "/api/pinmon/seen",
        ].includes(path)
      ) {
        if (!valid || !session.user) return send(401);
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin || !session.user.verified)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        if (path === "/api/pinmon/element")
          return send(
            chooseElement(db, session.profile, url.searchParams.get("element"))
              ? 204
              : 400,
          );
        // One name for each place. An empty one leaves the place empty, and the
        // places left out are automatic.
        if (path === "/api/pinmon/outfit")
          return send(
            chooseOutfit(
              db,
              session.profile,
              Object.fromEntries(url.searchParams),
            )
              ? 204
              : 400,
          );
        // What a game reached. The browser reports it, so it only gives looks.
        if (path === "/api/pinmon/feat")
          return send(
            recordFeat(
              db,
              session.profile,
              url.searchParams.get("kind"),
              Number(url.searchParams.get("n") ?? 1),
            )
              ? 204
              : 400,
          );
        if (path === "/api/pinmon/seen") {
          const pieces = url.searchParams.get("pieces") ?? "";
          seePieces(db, session.profile, pieces.split(","));
          return send(204);
        }
        meetRobot(db, session.profile);
        return send(204);
      }
      if (path === "/api/sparks/spend") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin || !session.user.verified)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        const game = url.searchParams.get("game");
        const receipt = url.searchParams.get("receipt") ?? "";
        if (
          !["tamagotchi", "skyrunner"].includes(game) ||
          !/^[\w-]{16,64}$/.test(receipt)
        )
          return send(400);
        const wait = limitSparks(session.profile);
        if (wait) {
          res.setHeader("Retry-After", wait);
          return send(429);
        }
        const result = spendSpark(db, session.profile, game, receipt);
        // 402: out of Sparks. Nothing was spent.
        return result
          ? send(200, JSON.stringify(result), "application/json")
          : send(402);
      }
      if (path === "/api/skills") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin || !session.user.verified)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        // An empty name between commas is a free place.
        const list = (name) => url.searchParams.get(name)?.split(",") ?? [];
        const result = chooseSkills(
          db,
          session.profile,
          {
            learned: list("learned").filter(Boolean),
            equipped: list("equipped"),
            class: url.searchParams.get("class") || null,
            role: url.searchParams.get("role") || null,
          },
          sync.pinmon(session.profile).classes,
        );
        return result
          ? send(200, JSON.stringify(result), "application/json")
          : send(400);
      }
      if (path === "/api/atlas/postcard") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin || !session.user.verified)
          return send(403);
        if (req.headers["x-pingit-profile"] !== session.profile)
          return send(409);
        const answers = url.searchParams.getAll("answer");
        const id = url.searchParams.get("route") ?? "first-route";
        const stops = routes.find((route) => route.id === id)?.stops;
        if (
          !stops ||
          answers.length !== stops.length ||
          !stops.every((stop, i) => stop.challenge.answers.includes(answers[i]))
        )
          return send(400);
        const result = db
          .prepare(
            "INSERT INTO unlocks(profile,reward,unlocked_at) VALUES(?,?,?) ON CONFLICT(profile,reward) DO NOTHING",
          )
          .run(session.profile, id, Date.now());
        if (result.changes) awardGoals(db, session.profile);
        return send(result.changes ? 201 : 204);
      }
      if (path === "/api/atlas") {
        if (!valid || !session.user) return send(401);
        if (req.method !== "GET") return send(405);
        if (url.searchParams.has("regions"))
          return send(
            200,
            JSON.stringify(atlas.destinations),
            "application/json",
          );
        if (url.searchParams.has("routes"))
          return send(200, JSON.stringify(routes), "application/json");
        const label = url.searchParams.get("language");
        const result = label === null ? standardRoute : atlas.lookup(label);
        return result
          ? send(200, JSON.stringify(result), "application/json")
          : send(404);
      }
      if (path === "/api/pinmon" || path === "/api/pinmon/refresh") {
        if (!valid || !session.user) return send(401);
        const refresh = path === "/api/pinmon/refresh";
        if (req.method !== (refresh ? "POST" : "GET")) return send(405);
        if (refresh) {
          if (req.headers.origin !== origin) return send(403);
          if (limited(limitSync)) return send(429);
          sync.schedule(session.profile, true);
        }
        const result = sync.pinmon(session.profile);
        const pending = ["queued", "syncing", "waiting"].includes(result.state);
        return send(
          refresh && pending ? 202 : 200,
          JSON.stringify(result),
          "application/json",
        );
      }
      if (path === "/api/evolution" || path === "/api/evolution/refresh") {
        if (!valid || !session.user) return send(401);
        if (req.method === "GET" && path === "/api/evolution")
          return send(
            200,
            JSON.stringify(sync.status(session.profile)),
            "application/json",
          );
        if (req.method !== "POST") return send(405);
        if (req.headers.origin !== origin) return send(403);
        if (limited(limitSync)) return send(429);
        const result = sync.schedule(
          session.profile,
          path === "/api/evolution/refresh",
        );
        return send(
          ["queued", "syncing", "waiting"].includes(result.state) ? 202 : 200,
          JSON.stringify(result),
          "application/json",
        );
      }
      if (req.method === "POST" && path === "/auth/logout") {
        if (req.headers.origin !== origin) return send(403);
        replace({}, 0);
        return send(204);
      }
      const slowDown = (minutes) =>
        gate(
          "Too many sign-ins from your network. Try again in " +
            minutes +
            (minutes === 1 ? " minute." : " minutes."),
          429,
        );
      function gate(error = "", status = 200) {
        res.setHeader("Referrer-Policy", "same-origin");
        return send(
          status,
          welcome
            .replace(
              "<!--error-->",
              error ? '<p role="alert">' + error + "</p>" : "",
            )
            .replace(
              "<!--oauth-->",
              enabled
                ? '<a href="/auth/login">Sign in with GitHub</a><hr>'
                : "",
            ),
          "text/html",
        );
      }
      if (req.method === "POST" && path === "/auth/nickname") {
        if (req.headers.origin !== origin) return send(403);
        if (
          !req.headers["content-type"]?.startsWith(
            "application/x-www-form-urlencoded",
          )
        )
          return send(415);
        const wait = limited(limitSignIn);
        if (wait) return slowDown(wait);
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 512) return send(413);
        }
        const login = (new URLSearchParams(body).get("login") || "")
          .trim()
          .replace(/^@/, "")
          .toLowerCase();
        if (!/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/.test(login))
          return gate(
            "Enter a GitHub username with up to 39 letters, numbers or single internal hyphens.",
          );
        replace({ user: { login } }, 30 * 86400);
        sync.schedule("nickname:" + login);
        return redirect("/");
      }
      if (req.method !== "GET") return send(405);
      if (files.has(path) && !(valid && session.user)) {
        if (path === "/index.html")
          return gate(
            url.searchParams.has("login")
              ? failures.get(url.searchParams.get("login")) ||
                  "GitHub sign-in failed. Please try again."
              : "",
          );
        return send(401);
      }
      if (
        path === "/pingo-tamagotchi/app.js" ||
        path === "/pingo-skyrunner/game.js"
      )
        return send(
          200,
          "if(window.parent!==window) window.pingitProfile=" +
            JSON.stringify({
              login: session.user.login.toLowerCase(),
              saveKey: session.user.saveKey,
            }) +
            ";\n" +
            files.get(path),
          "text/javascript",
        );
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
          JSON.stringify({
            enabled,
            evolution:
              valid && session.user
                ? { configured: publicData.configured, languageCount }
                : null,
            user: (valid && session.user) || null,
          }),
          "application/json",
        );
      if (!enabled) return send(404);
      if (path === "/auth/login") {
        // Bind the session cookie to the callback host even when opened via a loopback alias.
        if (protocol === "http:" && req.headers.host !== new URL(origin).host)
          return redirect(origin + "/auth/login");

        const wait = limited(limitSignIn);
        if (wait) return slowDown(wait);
        // Count unfinished sign-ins only, so nickname sessions cannot fill it.
        if (
          db
            .prepare("SELECT count(*) AS n FROM sessions WHERE profile IS NULL")
            .get().n >= 10000
        )
          return send(503, "Try later");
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
        if (!valid || !session.verifier) return fail("cookie");
        if (session.state !== url.searchParams.get("state"))
          return fail("state");
        const error = url.searchParams.get("error");
        if (error === "access_denied") return fail("denied");
        if (error === "redirect_uri_mismatch") return fail(error);
        if (!code) return fail("code");
        stage = "token";
        remove.run(digest(key));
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
        if (!token.access_token)
          return fail(
            [
              "incorrect_client_credentials",
              "bad_verification_code",
              "redirect_uri_mismatch",
            ].includes(token.error)
              ? token.error
              : "token",
          );
        stage = "profile";
        const user = await github("https://api.github.com/user", {
          headers: { Authorization: "Bearer " + token.access_token },
        });
        if (
          typeof user.login !== "string" ||
          !user.login ||
          !Number.isSafeInteger(user.id) ||
          user.id <= 0
        )
          throw Error();
        stage = "save";
        const created = Date.parse(user.created_at);
        replace({ user: { id: user.id, login: user.login, created } }, 86400);
        sync.schedule("github:" + user.id);
        return redirect("/");
      }
      send(404);
    } catch (err) {
      if (req.url.startsWith("/auth/callback")) return fail(stage, err);
      send(500, "Unable to open Pingit. Try again.");
    }
  });
}
if (import.meta.main) createPingitServer().listen(3000);
