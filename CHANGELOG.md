# Pingit releases

## v0.1.0-rc.1 · First release candidate

Pingit brings a GitHub-powered pinmon, two games and a language atlas
together in a browser console. This candidate is for local testing.

### Highlights

- Preview public GitHub activity by nickname or sign in with GitHub to keep
  verified evolution progress. Five stages run from Intern to Specialist.
- Explore 1,689 languages, follow documented influences and collect the
  Three skies postcard on the Erlang → Elixir → Gleam route.
- Take your pinmon into Tamagotchi and Skyrunner. The source archive includes
  both games. Standalone play retains the original local saves.
- Earn six cosmetic badges and optionally publish a profile and SVG README
  card. All profiles start private. Sharing requires verified sign-in.
- Game scores and care XP remain independent of evolution.

### Install and upgrade

Verify the source archive using `shasum -a 256 -c SHA256SUMS` in its directory.
Extract it, enter the extracted folder and run `docker compose up --build`.
Open http://localhost:3000. No credentials are required for local nickname
play. The [configuration guide](README.md) explains OAuth, public data sync
and the HTTPS origin required for external README embeds.

Existing installations should back up SQLite before starting the new image.
Use the same Compose project name to retain the profiles volume. Schema 6
migrates existing saves automatically. To roll back, stop the new service,
restore the pre-upgrade database and use the previous image. Check sharing
permissions before exposing any restored database.

### Validation and limits

- With Node 24 or newer, run `node --test *.test.mjs sprite.test.cjs evolution/*.test.mjs`,
  `node pingo-tamagotchi/test.js` and `node pingo-skyrunner/test.js`.
- For browser checks, install Playwright and Chromium, then run
  `node games.browser.mjs` with port 18757 free. It uses synthetic accounts
  and a temporary database.
- The single-worker sync queue logs outcome and duration without user IDs.
  Incomplete or rate-limited syncs retain the last successful snapshot.
- Before a stable release, compare one consenting account with its public
  GitHub history. External copies of public cards may persist after revocation.
- Git checkouts need both game repositories alongside Pingit. Publish the
  game commits before the parent tag. Automatic Git hosting source archives
  may omit submodules, so distribute the bundled source archive.
