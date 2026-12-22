import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const host = "https://programminglanguages.info",
  index = host + "/languages/";
const cache = process.env.CACHE_DIR || ".language-cache";
mkdirSync(cache, { recursive: true });
async function get(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(18000),
        headers: { "User-Agent": "Pingit language catalog/1.0" },
      });
      if (r.ok) return await r.text();
      if (r.status === 429)
        await wait(1000 * (Number(r.headers.get("retry-after")) || 30));
      else if (r.status === 404) break;
    } catch (e) {
      if (i === 3) console.error(e.cause?.code);
    }
    await wait(1500 * 2 ** i);
  }
  throw Error(url);
}
const decode = (s) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, n) =>
      String.fromCodePoint(
        n.startsWith("x") ? parseInt(n.slice(1), 16) : Number(n),
      ),
    )
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();
const offline = process.argv.includes("--offline");
const robots = offline ? "" : await get(host + "/robots.txt");
if (
  !robots
    .split(/\r?\n/)
    .every(
      (line) =>
        !/^disallow:/i.test(line) ||
        /^disallow:\s*(\/info\/|\/\*\.json)?\s*$/i.test(line),
    )
)
  throw Error("Review updated robots.txt");
const input = cache + "/index";
const html = offline ? readFileSync(input, "utf8") : await get(index);
if (!offline) writeFileSync(input, html);
const rows = [...html.matchAll(/<li><a href="?([^">]+)"?>(.*?)<\/a>/g)].map(
  ([, path, title]) => ({
    name: decode(title),
    url: new URL(decode(path), host).href,
  }),
);
if (
  rows.length !==
    Number(html.match(/list of (\d+) computer programming languages/i)?.[1]) ||
  new Set(rows.map((row) => row.url)).size !== rows.length ||
  rows.some(
    (r) => !r.url.startsWith(host + "/language/") || r.url.endsWith(".json"),
  )
)
  throw Error("Review index format");
function parse(page) {
  if (!page.includes("<h1>")) throw Error("Missing language heading");
  const fields = new Map();
  for (const [, label, value] of page.matchAll(
    /<strong>([^<]+)<\/strong>([\s\S]*?)(?=<br|<p[ >]|<div|<\/section|<strong>)/g,
  )) {
    const key = label.trim().replace(/:$/, "").toLowerCase();
    const links = [...value.matchAll(/<a [^>]+>(.*?)<\/a>/gs)].map((m) =>
      decode(m[1]),
    );
    fields.set(
      key,
      links.length
        ? links
        : decode(value)
            .split(["file extensions", "aliases"].includes(key) ? "," : "•")
            .map((x) => x.trim())
            .filter(Boolean),
    );
  }
  if (!fields.has("wikidata")) throw Error("Review language metadata layout");
  const list = (k) => fields.get(k) || [];
  return {
    aliases: list("aliases"),
    createdYear: Number(list("created year")[0]) || null,
    createdBy: list("created by"),
    designedBy: list("designed by"),
    developedBy: list("developed by"),
    fileExtensions: list("file extensions"),
    paradigms: list("programming paradigms"),
    types: list("language types"),
    influencedBy: list("influenced by"),
    influenced: list("influenced"),
    wikidata: list("wikidata")[0] || null,
  };
}
let next = 0,
  done = 0;
async function worker() {
  while (next < rows.length) {
    const row = rows[next++],
      file = cache + "/" + encodeURIComponent(row.url) + ".html";
    try {
      if (!existsSync(file)) {
        if (offline) throw Error("Missing cached page");
        await wait(200);
        const raw = await get(row.url);
        parse(raw);
        writeFileSync(file + ".tmp", raw);
        renameSync(file + ".tmp", file);
      }
      Object.assign(row, parse(readFileSync(file, "utf8")));
      if (++done % 100 === 0) console.log(done);
    } catch (e) {
      console.error(row.url, e.message);
    }
  }
}
await Promise.all(Array.from({ length: 3 }, worker));
if (done !== rows.length) throw Error("Incomplete. Rerun to resume.");
const output =
  process.argv.slice(2).find((arg) => arg !== "--offline") || "languages.json";
writeFileSync(
  output + ".tmp",
  JSON.stringify(
    {
      source: index,
      author: "Ramiro Gómez",
      retrieved: new Date().toISOString().slice(0, 10),
      languages: rows,
    },
    null,
    2,
  ) + "\n",
);
renameSync(output + ".tmp", output);
console.log("Saved", done);
