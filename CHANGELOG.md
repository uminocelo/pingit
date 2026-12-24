# Pingit releases

## Unreleased

- The home menu looks more like a PS3: smooth ribbons of light, new background
  colors and rounder icons. The Pingit name left the corner of the menu.
- The Language atlas is now a small 3D planet. Walk your pinmon to six stops, or
  ask Maxi to guide you. The list is still available.
- Every pinmon is now a robot. Its skeleton comes from your GitHub ID and the date
  your account was created, with two, four or six legs and arms. Your languages give
  the shape of its armor, which grows with your rank. You see the change once, and
  your level, rank, skills and pet stay the same.
- A new page, pinmon → **Medals**, shows your element, class and role medals. Switch
  any of them there. The element colors your armor, and better ranks give better metal.
- Dress your robot under pinmon → **Armor**. Eight places can hold 47 pieces. You own
  the pieces of your languages and elements for good. Any place can stay empty or
  follow your languages by itself. Pieces change only the look.
- Earn more armor in the games: climb higher in Skyrunner, care for your pet on more
  days, follow Maxi around the Language atlas and collect postcards. The Armor page
  shows your next goals. There is no luck and no hurry.
- Your pinmon now grows by playing. New public commits give Sparks, up to 10 a
  day, and everyone gets 3 free ones a day. Feed them to pinmon in Tamagotchi or
  light one for a Skyrunner climb to raise its level. Levels never end.
- Ranks replace the stages: Iron, Silver, Gold, Platinum, Diamond and Master. They
  come from the level, not from XP, and are never lost. If you already play, you
  start at the first level of your rank: Junior is now Silver, Mid-level
  is Platinum, Senior is Diamond and Specialist is Master.
- The Tamagotchi skills moved to a skill tree under pinmon → **Skills**. Every 5
  levels give a point, and so does a big goal in each game. Take points back for
  free whenever you like. Skills your pet already learned stay. Care points no
  longer buy skills.
- Give your pinmon a class and a role, under pinmon → **Skills**. At Silver, your
  GitHub habits offer three of twelve classes, from Barbarian to Wizard. The roles
  are Top, Jungle, Mid, ADC/APC and Support. Learn element and class skills and
  take four of them to Pingit Arena, a game that is on its way.
- A new GitHub player gets a capsule. It opens after the first sync, with a robot
  of your own. Nicknames share a starter robot.
- Skills for a match show on your robot's head, arms and legs. Choose which goes where.
- Move your pet and best score to another browser with a Memory Card file,
  under **Settings**. You can switch back to the save you replaced.
- A card also carries your robot, so a nickname can show it. Files
  are encrypted by the server and do not open if edited. Pingits that share a
  `CARD_KEY` accept each other's cards.
- Keep your pet and best score online with a GitHub account, if you turn it on.
  Pingit asks which save to keep when two browsers changed the pet.
- Play with friends from your own computer. `scripts/host-friends.sh` shares
  Pingit through an ngrok link until you stop it.
- The database moves to schema 20. Back it up before upgrading, since older
  versions cannot open it.

## v0.3.0 · New routes and resumable sync

Climb three new language routes, collect their postcards and sync large
GitHub accounts reliably.

### Changes since v0.2.0

- Climb three new Skyrunner routes: Iron peaks, Message isles and Lambda
  heights. Choose one under **Language routes** in Skyrunner.
- Each route has its own postcard. See them all in **Records → Postcards**,
  under the trophy icon. Existing Three skies postcards are kept.
- Large accounts sync reliably. An interrupted sync continues where it
  stopped, and later syncs fetch only repositories that changed.
- Both game repositories now run their tests in CI.

### Install and upgrade

Download the bundled source archive and SHA256SUMS from the release.
Run `shasum -a 256 -c SHA256SUMS`, extract the archive and enter the
`pingit-0.3.0` directory. Run `docker compose up --build` and open
http://localhost:3000.

For a prebuilt image, use `ghcr.io/uminocelo/pingit:0.3.0` once the
container publication workflow has completed.

**Back up the SQLite volume before upgrading.** The database moves to schema 8
on first start and v0.2.0 cannot open it afterwards. To roll back, stop the
service, restore the pre-upgrade database and return to the v0.2.0 image or
source. The [hosting guide](HOSTING.md) has backup and restore commands.
Keep the same Compose project name and browser origin to retain server data
and local game saves.

### Release validation

64 automated tests, both game suites, both Chromium browser journeys and the
packaged image checks passed. A database created by the published v0.2.0
image was upgraded with its account, session and progress intact, and
v0.2.0 refused to open the upgraded copy. The route picker, new postcards and
gallery were tested by hand with a PS4 controller.

### Known limits

- Resuming was tested against a simulated GitHub with 300 repositories, not
  a real account of that size.
- One very large account occupies the single sync worker while it runs.
- Language changes GitHub makes without a push can take up to 30 days to show.
- A PS4 controller is the only physical controller tested so far.
- Pets, Skyrunner records and nickname postcards stay in each browser.

## v0.2.0 · Controllers and public hosting

Play all of Pingit with a controller, and run it safely on a public address.

### Changes since v0.1.0

- Play the hub, Tamagotchi and Skyrunner with a controller, including
  Three skies. Optional vibration is in Settings.
- Delete a verified account and its public links from Profile. Nickname data
  expires 60 days after the last sign-in.
- Host Pingit publicly with per-address limits, a protected GitHub allowance,
  a health check and a [hosting guide](HOSTING.md).
- Browser checks run in CI and must pass before a container is published.

### Install and upgrade

Download the bundled source archive and SHA256SUMS from the release.
Run `shasum -a 256 -c SHA256SUMS`, extract the archive and enter the
`pingit-0.2.0` directory. Run `docker compose up --build` and open
http://localhost:3000.

For a prebuilt image, use `ghcr.io/uminocelo/pingit:0.2.0` once the
container publication workflow has completed.

**Back up the SQLite volume before upgrading.** The database moves to schema 7
on first start and v0.1.0 cannot open it afterwards. To roll back, stop the
service, restore the pre-upgrade database and return to the v0.1.0 image or
source. The [hosting guide](HOSTING.md) has backup and restore commands.
Keep the same Compose project name and browser origin to retain server data
and local game saves.

Set TRUST_PROXY to the number of proxies in front of a public deployment.
Otherwise all visitors share one rate limit. Local use needs no change.

### Release validation

59 automated tests, both game suites, both Chromium browser journeys and the
packaged image checks passed. A database created by the published v0.1.0
image was upgraded with its account, session and progress intact, and
v0.1.0 refused to open the upgraded copy. A PS4 controller was tested by hand
over USB and Bluetooth.

### Known limits

- A PS4 controller is the only physical controller tested so far. Others,
  especially those without the standard mapping, may behave differently.
- On-screen hints use Xbox button names. The [configuration guide](README.md)
  lists the PlayStation equivalents.
- Typing a nickname and signing in with GitHub need a keyboard, mouse or touch.
- Rate limits are kept in memory and reset when the server restarts.
- Backups made before an account was deleted still contain it.
- Pets and Skyrunner records stay in each browser.

## v0.1.0 · First stable release

Pingit brings GitHub-powered evolution, Tamagotchi, Skyrunner and a
1,689-language atlas into one web app.

### Changes since RC1

- Evolution History compares your two most recent complete verified syncs.
  See current XP changes by source and public commit changes by year.
- Commit history distinguishes revised counts at the same cutoff from
  extended contribution windows. Inconsistent or incomplete data keeps the
  last successful snapshot. Earned evolution stages stay unlocked.
- Release validation checks the pinned game repositories, SQLite restoration
  (including saved XP comparisons) and packaged app. Both AMD64 and ARM64
  container manifests must pass before the release image receives its tag.

### Install and upgrade

Download the bundled source archive and SHA256SUMS from the release.
Run `shasum -a 256 -c SHA256SUMS`, extract the archive and enter the
`pingit-0.1.0` directory. Run `docker compose up --build` and open
http://localhost:3000.

For a prebuilt image, use `ghcr.io/uminocelo/pingit:0.1.0` once the
container publication workflow has completed. The [configuration guide](README.md)
covers GitHub OAuth, the public data credential and the required public HTTPS
origin for README cards.

Back up the SQLite volume before upgrading from RC1. Keep the same Compose
project name and browser origin to retain server data and local game saves.
The database remains at schema 6. If rollback is needed, stop the service,
restore the pre-upgrade database and return to the RC1 image or source.
Review sharing permissions after restoring a backup.

### Release validation

The release snapshot passed 47 automated tests, both game suites, Chromium
browser checks, RC1 database migration and synthetic SQLite restoration.
Both container architectures passed the packaged app checks and the tested
image index was promoted by digest in a disposable local registry. A repeat
public GitHub profile comparison agreed on annual commit totals.

### Known limits

- Public GitHub contribution counts can change after a sync. An extended
  contribution window can include new commits and revisions to earlier counts.
- A deployment uses one sync worker per SQLite volume. GitHub API limits
  or incomplete responses can delay updates.
- Nickname play previews public activity. Permanent evolution and public
  sharing require verified GitHub sign-in. Sharing is opt-in, and previously
  copied public cards may persist after revocation.
- Tamagotchi care XP and Skyrunner scores remain separate from GitHub XP.
  Browser game saves stay local.
- The bundled source archive includes both pinned game repositories.
  GitHub's automatically generated source archives may omit them.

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
