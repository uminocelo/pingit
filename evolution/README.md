# Pinmon evolution and language atlas

All pinmons descend from the same pixel creature. A player's history changes its appearance and the routes it discovers. Every combination of languages can reach Specialist. No single language or trait is required.

## What works now

The catalog and offline evaluator are independent of the live hub. Run these commands from this directory with Node 24 or newer.

- `node progression.test.mjs` checks the generated catalog and XP boundaries.
- `node scrape.mjs` reads the [alphabetical index](https://programminglanguages.info/languages/) by Ramiro Gómez, then fetches missing HTML pages with three paced workers. Interrupted runs can resume. Set CACHE_DIR to a fresh directory to refresh all pages.
- `node scrape.mjs --offline` rebuilds from that local cache. The scraper replaces languages.json only after all indexed pages parse. Do not commit cached HTML.

Each record keeps its page URL, name, aliases, Wikidata identifier, creation year, creator, designer and developer lists, extensions, paradigms, types and influence links by name. Missing years are null and missing lists are empty. Treat unknowns as missing evidence. Do not invent a year or infer a creator from a designer. IDs such as Q123 may reflect unresolved source labels.

```js
import { createEvaluator } from "./progression.mjs";
import { readFileSync } from "node:fs";
const evaluate = createEvaluator(JSON.parse(readFileSync("languages.json")));
const result = evaluate({
  repositories: 42, stars: 180, publicCommits: 3201,
  hasPages: true, hasProfile: true,
  languageBytes: { Go: 40, Elixir: 60 }
});
// 4,614.5 XP, Mid-level, 7,885.5 XP to Senior
```

## Progression rules

| Stage | Total XP | XP until next stage at entry |
| --- | ---: | ---: |
| Intern | 0 | 500 |
| Junior | 500 | 2,000 |
| Mid-level | 2,500 | 10,000 |
| Senior | 12,500 | 7,500 |
| Specialist | 20,000 | — |

Award 5 per public owned non-fork repository, 15 per received star, 0.5 per lifetime public commit contribution and 2 per distinct programming language with positive bytes. The two proposed 50 XP bonuses stack for repositories named username.github.io and username, matched case-insensitively under the owner. These repos still earn normal repo XP. Thresholds and special bonuses are initial balancing values. Never round before comparing thresholds.

## GitHub integration plan

1. Build the snapshot on the server. Paginate all eligible public repositories. Sum stargazer counts and [language bytes](https://docs.github.com/en/rest/repos/repos#list-repository-languages) across them. These bytes represent repository composition, not personal authorship. Filter to programming languages using GitHub Linguist classifications upstream. Keep valid languages missing from the atlas. Match canonical names first, then unambiguous aliases. Do not merge on file extensions alone.
2. Include public commits credited by GitHub on other people's projects, independent of the owned repo list. Query [contribution years and commit contributions](https://docs.github.com/en/graphql/reference/users) in non-overlapping annual windows with public-only visibility. Exclude restricted contributions and private repositories. Validate window boundaries and coverage before marking a lifetime total complete. Do not count issues, PRs or recent Events API entries as commits. If authenticated public API access is unavailable, show pending data. The current login discards its token, so provide a separate server-side public data client before enabling sync.
3. Cache completed snapshots for 24 hours in SQLite by GitHub numeric ID. Keep verified profiles separate from nickname previews. Persist the last successful snapshot, fetch time, best GitHub XP in half-points, awarded stage and genetics version. Never add a whole snapshot on refresh. Preserve the best total across star loss or repo deletion. On rate limits or partial failures keep the last complete snapshot and show its age. Retain local Tamagotchi XP for care skills until game rewards have an agreed conversion.
4. On first sync, show the shared ancestor and reveal the earned form. Thereafter record each newly crossed stage once. Show contribution breakdown, language distribution, next threshold and the reason for each trait on the profile screen.

## Genetics and travel plan

- Keep the ancestor's recognizable eyes and silhouette. Seed permanent markings from the numeric GitHub ID. Use all languages in proportion to bytes. Split each language's contribution evenly among its distinct paradigms, and separately among its types. Missing tags contribute to a neutral pool. Recompute accents on a complete refresh without replacing the creature.
- Use paradigms for movement effects, types for markings, and creation decades for scenery. Show designers, developers and creators as separate credits in the atlas. Use extensions in collectible matching puzzles. Display source links in the entry details.
- Start with one Skyrunner route. A concurrent trait can leave two echo trails, a functional trait can repeat the previous landing's light pattern. A mixed pinmon shows both in proportion. Keep jump height and scoring identical for everyone. An untagged language gets the ancestor's glow.
- Build travel links from explicit influence relationships. Match only unique targets, combine reciprocal evidence, and guard against cycles. Offer a common route to every game even when no influence data exists. Completing a route unlocks a postcard in the hub. Avoid attributing influence based only on a shared creator.
- Test equal XP across different language mixes, first sync for an established account, cross-repo commit credit, private-data exclusion, retries, stale snapshots, multi-stage jumps, renames, and stable markings across devices. Verify missing metadata never blocks travel.

## Delivery roadmap

See the [development plan](DEVELOPMENT.md) for milestones, dependencies and acceptance tests.

## Offline atlas

Pingit builds the graph in memory from the bundled languages.json on startup.
No network requests are needed. A unique canonical name takes precedence over
aliases. Ambiguous and unknown references are skipped. Each directed link
records the pages that explicitly document it. Routes reject repeated stops
and missing links, even when two languages share a creator.

Signed-in players can read the three standard stops through `GET /api/atlas`
or inspect a language with `GET /api/atlas?language=Elixir`. Each stop
includes its source, separate credits, decade scenery and accepted challenge
answers. Unknown years use timeless scenery. Missing extensions switch the
challenge to matching the name on the island sign.

Run `node --test evolution/atlas.test.mjs` to verify the graph and route.
