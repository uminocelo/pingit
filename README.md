# Pingit

Raise a pinmon shaped by public GitHub activity. Explore the language atlas,
care for your pet in Tamagotchi and collect a postcard in Skyrunner.
Evolution follows GitHub XP. Care levels and climbing records stay local
to each browser profile. Returning home ends the active game.

See the [release notes](CHANGELOG.md) for installation, checks
and known limitations. The packaged source includes both games.

## Get the source

```sh
git clone --recurse-submodules https://github.com/uminocelo/pingit.git
cd pingit
```

For an existing checkout, run `git submodule sync --recursive` and
`git submodule update --init --recursive`. The [Tamagotchi](https://github.com/uminocelo/pingit-tamagotchi)
and [Skyrunner](https://github.com/uminocelo/pingit-skyrunner) repositories
are pinned under the original `pingo-*` directory names to preserve game URLs.
[pinmon-core](https://github.com/uminocelo/pinmon-core) holds the genes, 3D
bodies and pictures that Pingit shares with the Incubator.
Push changes to these repositories before committing their updated pointers in Pingit.

## Web app

With all submodules checked out, run `docker compose up --build` and visit
http://localhost:3000. Alternatively run `node server.mjs` with Node 24.
Use `docker compose down` to stop the container.

Enter a GitHub nickname or sign in to access the games. For optional GitHub login register a dedicated
[OAuth App](https://github.com/settings/applications/new) with homepage
`http://localhost:3000` and callback `http://localhost:3000/auth/callback`.
Copy .env.example to .env, fill in the client ID and secret locally and run
`docker compose up --build` again (or `node --env-file=.env server.mjs`).
Never serve this directory with a generic static file server or commit .env.
Use the exact configured hostname. For external use place behind HTTPS and
update APP_URL and the GitHub URLs together.

Profile → GitHub account signs out. Nicknames are unverified, with a 30-day
session. OAuth uses a separate GitHub ID and a one-day session. Tokens are
discarded after reading identity. The SQLite database stores profiles and
hashed session identifiers in the profiles volume. Container restarts preserve
them. Removing the volume deletes them.

Hosted pets, event history and Skyrunner records stay in this browser unless
you move them with a [Memory Card](#memory-card) or turn on its online save.
Verified saves follow the numeric GitHub ID across renames. Unverified
nicknames get separate local slots. On first opening Tamagotchi with an empty slot,
a standalone save matching the current username offers **Copy save** or
**Start fresh**. Copying includes claimed events and preserves the source.
A username match cannot prove ownership. Only copy your own save.
The old Skyrunner device record has no username and stays in standalone play. Browser storage is visible to anyone
with access to this browser profile. Use separate browser profiles for privacy.

**Profile → Delete account** removes a verified player's server data, ends
every session and disables public links. Browser saves go only if selected.
To play with friends from your computer, or run Pingit on a public address, follow the [hosting guide](HOSTING.md).

Run `node --test resume.test.mjs` for interrupted and incremental syncs,
`node --test hosting.test.mjs` for limits, retention and deletion tests,
and `node --test identity.test.mjs` with Node 24 for isolated session tests.

## Public GitHub data for evolution

The server loads the [language atlas and evaluator](evolution/README.md)
from the image. Open **Profile → Evolution sync** for the latest GitHub XP
preview, rank, breakdown and sync time. The preview reflects current public data. Verified accounts also retain their
highest complete GitHub XP in SQLite. XP does not change the rank, which comes
from Sparks. Care XP stays separate. Without a data token the games still work.

Sign-in and hub startup queue a background sync when no complete result
exists or the last successful one is at least 24 hours old. **Refresh now**
can bypass the cache five minutes after the last request. Tabs sharing an
identity reuse one job. Nickname previews are separate from verified accounts.

The single Compose worker persists jobs, retry times and completed snapshots
in the existing SQLite volume. A partial response never replaces a complete
snapshot. Language bytes are saved per repository as they arrive, so a retry
continues where the last attempt stopped, even after a restart. Later syncs
fetch only repositories pushed since, and refresh everything after 30 days.
Repositories that leave the public listing are forgotten.
Rate limits pause the queue until GitHub permits retry. Transient
failures get up to two retries with increasing delays. Rate limit pauses that
still made progress do not count. After that use
**Refresh now** when the cooldown ends. Run only one worker per volume.

For deployment, create a dedicated fine-grained GitHub token restricted to
**Public repositories (read-only)** with no additional permissions or private
access. Set GITHUB_DATA_TOKEN in the local .env or deployment environment,
then run `docker compose up -d --build`. Never reuse the OAuth secret or a
player token. Keep the credential out of source control and Docker build args.
Run `docker compose exec pingit node public-data.mjs octocat` with a configured
token to preview an account. The client pages through owned public repositories
and requests [language bytes](https://docs.github.com/en/rest/repos/repos#list-repository-languages)
once per distinct non-fork. It returns star totals, special repository flags,
programming bytes and ranked shares from 0 to 1. The CLI does not write profiles or XP.
The preview also includes annual and lifetime public commit contributions,
and the XP breakdown. It reads [GitHub contribution
collections](https://docs.github.com/en/graphql/reference/users#contributionscollection)
from account creation through the reported UTC cutoff. Only commits GitHub
credits to the profile in public repositories count, including contributions
to other owners. It does not infer commit counts from profile squares.

Each year must match the requested bounds, repository count and sum of daily
commit counts. Split windows meet at UTC midnight without overlap. The
combined repository IDs, visibility, counts and total must reconcile with
the original response. A truncated single UTC day cannot be split further. A failed request or incomplete window aborts the preview. Treat that
result as pending and retain any previous complete snapshot.

The classification in evolution/linguist.json contains names with type
`programming` from [Linguist at the pinned revision](https://github.com/github-linguist/linguist/blob/ebda35ed17a8c60935e25f0a9845507b1417e479/lib/linguist/languages.yml)
and the upstream license. Names without atlas metadata still count toward XP.

Run `node --test *.test.mjs evolution/progression.test.mjs`
for offline coverage.

## Evolution storage

Startup upgrades unversioned M1 databases to SQLite schema version 17 inside
one transaction. Version 1 adopts profiles, sessions and the sync queue.
Version 2 moves the latest complete result for each profile to public_snapshots
and initializes pinmons and stage_history from verified snapshots. All stages
reached on first observation share that snapshot's time. Earlier stage dates
cannot be reconstructed. Version 3 tracks stage reveals. Version 4 links
unlocks to verified profiles so players can collect postcards before their
first sync. Version 5 grants eligible badges from the last complete verified
snapshot and preserves existing unlock times. Version 6 adds an empty
sharing table. No profile is published during the upgrade.
Version 7 records when each nickname preview expires, 60 days after its last
sign-in. Existing previews start a full period at the upgrade.
Version 8 adds language bytes per public repository, described below.
Version 9 adds this server's Memory Card key. Version 10 adds online saves.
Versions 11 to 13 add origins: the date GitHub created the account and the learned
elements. A robot's skeleton is drawn from the GitHub ID and that date alone, so a
player has the same one in every Pingit. Players from before get the date from their
next sign-in or sync. Version 14 adds Sparks and levels, described below.
Version 15 replaces stages with ranks. Current players start at the first level
of the rank with the same body, and keep their dates. Version 16 adds the skill
tree choices, and version 17 the class, the role and the skills for a match.
Version 18 turns every pinmon into a robot. It adds the element medal that a player
wears and whether they have seen the change, and removes the old body choices.
Version 19 adds the armor pieces that a player owns and the outfit they chose.
Version 20 adds the goals reached in the games and marks pieces not seen yet.

Successful syncs replace the latest snapshot, retain the highest XP in integer
half-points, record new ranks once and complete the queued job atomically.
Nickname snapshots never create a pinmon. Keep a SQLite backup before updates.
An older server needs its corresponding pre-upgrade database if rolled back.
Run `node --test storage.test.mjs` to exercise migration and crash recovery.

## Sparks and levels

`sparks.js` holds the rules. The server keeps the numbers of verified players.
A nickname has only the free Sparks, kept in its browser. A Memory Card carries the
level of a GitHub player, and a nickname that loads one goes on from there. Levels
that a nickname adds are not saved on a card. `energy.js` shows them under pinmon → **Sparks** and spends them
for the games. A game defines `setSparks(view, take)`, and `take()` resolves to the
new numbers, or null without a Spark. Tamagotchi feeds a Spark to the pet.
Skyrunner lights one for a climb with a golden trail, which never helps the score.
The care level comes from Tamagotchi's own XP and stays apart.

- A sync gives one Spark for each new public commit, up to 10 a day, for at most
  30 days at once. Unused ones add up. What is over the limit is lost. Commits
  from before the first sync do not count, and that sync gives 10 Sparks.
- Everyone also gets 3 free Sparks a day, which are spent first and do not add up.
- Ranks start at level 30 (Iron), 55 (Silver), 70 (Gold), 110 (Platinum), 200
  (Diamond) and 350 (Master), and are never lost. A better rank
  adds armor and makes room for more elements: one at first, two at Silver, three
  at Platinum and all five at Diamond.
- Only spent Sparks raise the level. Reaching a level takes (level² − 1) ÷ 13
  Sparks in total, rounded up, and there is no last level.
- `GET /api/pinmon` returns them as `sparks`, or null for nicknames.
- `POST /api/sparks/spend?game=…&receipt=…` spends one, with a same-origin
  verified session and its profile in `X-Pingit-Profile`. The game makes a new
  random receipt for each spend and repeats it when it retries, so a Spark is
  never spent twice. It answers 402 when there are none left.

Run `node --test sparks.test.mjs`, and `node games.browser.mjs sparks` for both
games (port 18761).

## Skill tree

`skills.js` holds the tree that all games share, and `talents.js` shows it under
pinmon → **Skills**. Tamagotchi uses the care skills. Element and class skills and
roles wait for Pingit Arena, and change nothing yet.

- Every 5 levels give a point until level 350, which makes 70. One big goal in
  each game gives 2 more: 4 Skyrunner postcards, and 50 Sparks fed in Tamagotchi.
- Care skills cost 1 or 2 points, element skills 5 and class skills 8 and 12.
  Taking them back is free at any time. An element skill needs that element.
- From Silver, a player picks one of three classes. `evolution/habits.mjs` offers
  the three strongest habits in the last sync, measured against typical amounts.
  A chosen class stays when later habits differ, and can be changed for free.
- A role is free for everyone. Up to four element or class skills go to a match.
  `equipped` lists them by place: head, right arm, left arm and legs. An empty name
  is a free place. The robot shows each skill there.
- `GET /api/pinmon` returns `skills`: points, points left, learned and
  equipped skills, class, role and goals, or null for nicknames, whose choices stay in their browser.
  `classes` lists the three offers, and is empty before the first sync.
- `POST /api/skills?learned=…&equipped=…&class=…&role=…` replaces every choice at
  once, so leaving one out clears it. It needs a
  same-origin verified session and its profile in `X-Pingit-Profile`. It answers
  400 when a choice is unknown, not offered or costs too much.
- The hub passes the learned care skills to the game with `setSkills`. Skills that
  a pet learned with care points before this tree stay, for free.

Run `node --test skills.test.mjs`.

## Pinmon API

- `GET /api/pinmon` reads the active session's profile without contacting GitHub.
- `POST /api/pinmon/element?element=water` wears the medal of a learned element,
  and answers 400 for any other. `POST /api/pinmon/met` records that the player has
  seen their robot. `POST /api/pinmon/outfit?head=web&chest=` replaces the outfit:
  an empty name leaves a place empty, and places left out follow the languages. It
  answers 400 for a piece that the player does not own.
- `POST /api/pinmon/feat?kind=climb&n=120` records what a game reached. Kinds are
  `climb`, `care` and `trip-` with a region. `POST /api/pinmon/seen?pieces=head-web`
  records that the player saw new pieces. All five need a same-origin verified session and its profile in
  `X-Pingit-Profile`.
- `POST /api/pinmon/refresh` has no request body. The request origin must match
  APP_URL. A 202 response means a refresh is queued, running or waiting to retry.
  Poll GET for completion. A 200 response means no job was queued, for example
  during cooldown. Both routes require a session (401). Cross-origin writes
  return 403. The server ignores client-supplied account identifiers.

Both return sync state, last complete sync time (`synced`), staleness, failure,
retry and refresh times in Unix milliseconds. The latest complete public
snapshot supplies `preview` (XP breakdown and total),
`languages` (ranked names, bytes and fractional shares) and `traits`
(paradigm and type weights). Before the first complete sync, preview and
traits are null and languages is empty.

Verified profiles also receive `earned` (highest total), `history` (each rank
with its dates) and `unlocks` (reward and unlockedAt). `origin` holds the GitHub ID,
the date the account was created, the learned elements, the `element` that the player
wears, and `met`, which is false until a player from before has seen their robot.
`armor` names the language family on the head, arms and legs. `pieces` lists the
pieces owned, like `head-web`, `outfit` the places that the player dressed, `counts` how far
they are in each goal and `fresh` the new pieces they have not seen. `origin` is private to
the session and never appears on a public profile. A nickname can only refresh
its own preview. It always has null earned progress and an empty unlock list.

## Evolution reveals

Each rank record has a nullable reveal time. A new rank is shown on the next
visit to Home, never during a game. The first reveal starts at Unranked and later
ones at the last seen rank. Skip jumps to the final form. Continue or Escape dismisses it. Reduced motion shows the result
immediately. A game or an open details dialog delays the introduction.

The pinmon response includes ordered history with earnedAt and revealedAt
timestamps. POST /api/pinmon/reveal?rank=Silver acknowledges the earned
ranks through Silver only. It requires a same-origin verified session and
a matching X-Pingit-Profile header to guard against stale tabs. The session
determines ownership. Closing the page before dismissal leaves the reveal pending.

## Robots

Every pinmon is a robot. `pinmon-core` holds its body, and `look.js` decides what a
player's robot wears, in the browser and for public cards.

- **Skeleton:** the GitHub ID and the date of the account decide the legs, arms,
  height, build, head, eyes and colors. They never change.
- **Armor:** languages give the shape, in six families. The strongest family has the
  head, the second the arms and the third the legs. Armor grows with rank, and
  changes with the last complete sync.
- **Element:** the medal that the player wears colors the armor.
- **Skills:** a small device shows each match skill on the head, an arm or the legs.

Looks never change XP or strength. Nicknames share one starter robot, with armor from
the languages of their preview.

`medals.js` shows the **Medals** page under pinmon. A player has one medal for the
element, one for the class and one for the role, and can switch each. Better ranks
give the medals better metal. A nickname's choices stay in its browser.

`wardrobe.js` shows the **Armor** page. There are 47 pieces for eight places, listed
in `pinmon-core/pieces.js`. A player owns the pieces of each language family with 5%
of their code, and the shoulders of each element they learned. They keep them when
their languages change. A dressed place stays as chosen, and the others follow the
languages. Piece ids are saved, so never rename one.

`goals.js` lists the goals that give the other 42 language pieces: seven heights in
Skyrunner, seven numbers of care days in Tamagotchi, six trips with Maxi and four
postcards. A care day needs some care and every need at 50% or more, once per UTC
day, and missed days do not matter. `rewards.js` compares the saves when the player
comes home, so the games know nothing about goals. Browsers report all but the
postcards, so these goals may only give looks. Loading a Memory Card or an online save
gives nothing. Rewards need a GitHub account.

## Personalized artwork

Select the avatar in the hub header to preview the current form. The preview
cycles through anticipation, takeoff, descent, landing, blinking and breathing.
Turning motion off in settings or using the system reduced-motion preference
keeps a static pose. Previewing does not advance XP or acknowledge a reveal.

`pinmon-core/picture.js` draws the 3D robot in software on a 96×96 grid, which fits
both games at their real pixel size. It needs no WebGL and also runs in the server for
public cards. It takes a rank (0–6) and an idle, breathe, blink, jump, fall or land
pose. The menus turn pinmon a little to the side, and the flat games ask for the
`front` view. Artwork never controls collision detection. The hub calls each
same-origin frame’s `setPinmon` on load and after sync. Version 1 carries the rank, an
SVG data URL and a foot anchor in pixels of a 48×48 grid. Credentials and raw GitHub
data stay out of the descriptor. Opening either game directly uses its own sprite and
standalone storage.

Until the first sync of a new player, `poseArt` shows a capsule in the colors of the
robot inside.

For browser checks, install the version of Playwright pinned in
`.github/workflows/validate.yml` (`npm install --no-save --no-package-lock
playwright@1.65.1`, then `npx playwright install --only-shell chromium`).
Run `node games.browser.mjs robots` for the capsule and medals (port 18760),
`node games.browser.mjs controller` for the gamepad journey (port 18758),
`node games.browser.mjs online` for online saves in two browsers (port 18759)
and `node games.browser.mjs` to
check both games, save copying, session changes and logout using synthetic
profiles on port 18757.
Run `node --test look.test.mjs` and `node --test pinmon-core/*.test.mjs` for looks,
poses and bounds.

## Evolution screen

Open **pinmon → Evolution** to inspect XP, languages, traits and rank history.
Use Left and Right to change tabs and Up and Down to scroll. Press Escape
or controller B to return. Tap a tab and swipe through its details on touch
screens. Select **Refresh now** or press controller A when refresh is available.

The progress bar shows the Sparks spent in the current level. Verified profiles
keep their highest XP while the XP tab shows the latest complete snapshot. Nickname profiles show a preview. If a refresh fails,
the last complete data stays visible and games remain available.

### Comparing syncs

For verified players, **pinmon → Evolution → History** shows how current XP
changed between the latest two complete syncs. A negative change leaves the
highest XP and the rank intact. Public commit differences are grouped by year.
The commit cutoff is the end of the requested contribution period, independent
of when the sync finished. A changed count at the same cutoff is a revision.
A later cutoff can include new activity and revisions. Closed years retain
their year-end cutoff. Older snapshots without cutoffs are labeled unknown.
A backwards cutoff cannot replace a verified snapshot.
Only one comparison is retained. Failed syncs leave it intact. Existing
verified accounts with a complete snapshot get a comparison after their next
successful sync. Nickname previews and public cards omit this history.

## Language routes

In Games → Pingit Skyrunner, choose **Language routes** and pick one. Land on
a higher island to reach each language in order, then answer its puzzle.
Wrong answers allow a retry while the climb is paused. The standard climb
and standalone game remain available.

| Route          | Languages                 |
| -------------- | ------------------------- |
| Three skies    | Erlang → Elixir → Gleam   |
| Iron peaks     | C → Go → Zig              |
| Message isles  | Simula → Smalltalk → Ruby |
| Lambda heights | ML → Haskell → Elm        |

Every step is a documented influence in the bundled catalog. The planet
changes color with the decade of the next language. Concurrent and functional
language weights control echo and ripple opacity, and reduced motion turns
both off. None of this changes jumps or scores.

Each route grants one postcard. Open **Records → Postcards** at home to see
them all. Verified accounts keep them in SQLite. Nickname profiles use browser
storage. The server validates the ordered answers, while the browser tracks
landings. Postcards are cosmetic and do not grant XP.

Routes are listed in `evolution/atlas.mjs`. A route's id is also its saved
postcard, so never rename one. `GET /api/atlas?routes` returns them all.

## Memory Card

**Settings → Memory Card** moves your pet to another browser, computer or
Pingit without an account. **Save to a file** downloads a small card with the
pet, its claimed events, your Skyrunner best and your postcards. Sign in on
the other browser and choose **Load a file**.

Both saves are shown before anything is replaced. The higher Skyrunner best
is kept, and claimed events travel with the pet so snacks are not granted
twice. **Previous save** switches back to the pet you replaced. Loading
again overwrites that previous save, so keep card files you care about.

A card made by a GitHub account also carries pinmon's evolved form, with the
GitHub ID and account creation date it comes from. A nickname
shows that form and whose card it came from, but it keeps evolving only on
the GitHub account. Nicknames gain the card's postcards too. GitHub profiles
keep their own evolution and postcards, whatever the card says.

The server encrypts each card, so an edited file does not open. The form comes
from the server's own records, never from the browser. The pet and best score
still live in the browser, where a determined player can change them **before**
saving a card, so they are not proof. Cards never change evolution XP.

A card opens on the Pingit that made it. To move cards between Pingits, give
each the same `CARD_KEY` of at least 20 characters. Anyone with that key can
make valid cards, so share it only with people you trust. Files are sent to
Pingit to be sealed or opened and are not stored. `card.js` checks the
contents and `seal.mjs` encrypts them.
Choosing a file needs a keyboard, mouse or touch, not only a controller.

### Online save

GitHub accounts can turn on **Online save** on the same screen. Pingit then
keeps the pet, claimed events and Skyrunner best on its server, and every
browser signed in to that account shares them. It is off until the player turns
it on, and nicknames cannot use it.

- The browser keeps its own copy, so games work offline and upload later.
- The higher Skyrunner best always stays.
- If the pet changed in two places, Pingit shows both and asks. The other one
  becomes **Previous save**. It asks too if the server was restored from an
  older backup.
- Turning it off, or deleting the account, deletes the online copy. Browsers keep theirs.

Whoever runs the server can read these saves. They come from browsers, so they
never affect evolution XP. `GET`, `PUT` and `DELETE /api/save` hold one save
of up to 500 KB per account. A write must name the revision it replaces, so an
outdated browser cannot overwrite a newer save.

## Controllers

Press any button to connect a gamepad through the browser's Gamepad API.
The stick or D-pad moves, A selects and B goes back. Hold a direction to repeat.

|                | Skyrunner                          | Tamagotchi           |
| -------------- | ---------------------------------- | -------------------- |
| Stick or D-pad | Steer, choose an answer            | Move between buttons |
| A              | Start, retry, answer               | Select               |
| X, Y, RB       | Double jump, flight, dash          |                      |
| Start          | Pause or resume                    |                      |
| B              | Home, unless climbing or answering | Home                 |

On a PlayStation controller, A is ✕, B is ○, X is □, Y is △, RB is R1 and
Start is Options.

Unplugging the controller in use pauses a climb. Turn off **Settings → Vibration**
to stop rumble. Nickname entry, GitHub sign-in and browser features that need
a click or key press, such as fullscreen, may still require other input.
The hub and each game ship identical copies of `gamepad.js`, checked by
`node --test gamepad.test.mjs`. Change all three together.

## Language atlas

Open **Games → Language atlas** to walk your own pinmon around a small 3D
planet. A road passes six stops: Functional, Systems, Concurrent,
Object-oriented, Historical and All languages. Walk with the arrow keys, WASD,
a stick or the D-pad, or click or tap the ground. Press Enter or A at a stop to
browse it. **Maxi**, a firefly in an explorer's hat, looks after the planet. Talk
to Maxi and pick a stop to be guided there.

**List view** shows the same regions as plain buttons, and is used by itself if the
browser cannot draw 3D. Reduced motion skips walking and hopping animations
when Maxi guides you. `planet.js` draws everything with WebGL and no library.

The planet and the pictures use the same 3D robot from `pinmon-core/robot.js`, so a
change there shows in both.

The regions overlap. Functional, Systems, Concurrent and Object-oriented match
the catalog’s type and paradigm tags. Historical includes known creation dates
before 1980. **All languages** includes every destination, even when the catalog
has no tags or date.

Search within a region, select a language and follow its influence links.
Back restores the previous entry or search page. In lists, arrow keys move through
choices, Backspace goes back outside search, and Escape closes the atlas.
The controller uses directional input, A to select and B to return.
The signed-in directory at `GET /api/atlas?regions` uses the bundled catalog.

## Profile achievements

Open **Profile → Achievements**. Choose one earned badge to wear beside
pinmon. Select it again to remove it. This preference stays in this browser
under your numeric GitHub identity. Nickname profiles can preview the designs.

| Badge         | Evidence in a complete public sync                            |
| ------------- | ------------------------------------------------------------- |
| Home port     | An owned username.github.io repository                        |
| Open book     | A nonempty root README.md in the matching username repository |
| Starlight     | 100 stars in total                                            |
| Constellation | 1,000 stars in total                                          |
| Polyglot      | 10 distinct programming languages                             |
| Long haul     | 1,000 lifetime public commit contributions                    |

Repository checks exclude forks. The Pages badge checks the repository name,
not whether the site is deployed. The README check records only its outcome.
Older snapshots without README evidence need a fresh sync for Open book.
If metadata is unavailable the check stays pending until a later sync.
Verified unlocks persist in SQLite with the first qualifying snapshot time.
Badges are cosmetic and do not affect XP or gameplay.

## Public profiles and README cards

Verified players can open **Profile → Public profile**. The preview is private.
Publishing creates a public page and a live SVG card with pinmon and its
rank. The GitHub handle and earned XP are optional and unchecked by default.
The artwork reflects the current appearance. Raw GitHub data, account IDs,
game saves, unlocks, sync status and history stay out of both responses.

Choose **Copy code** to get linked Markdown for a README. A localhost URL
works only on the host machine. Use a publicly reachable HTTPS deployment
and set APP_URL to its canonical origin before distributing links.

**Stop sharing** removes the publication. Both URLs then return 404 at
Pingit. Republish to change fields or get new links. Previously shared URLs
stay disabled. Anyone with a link can copy the card, and third-party caches
may keep copies. Public pages and private previews use no-store. SVG cards
require revalidation on each use. Pingit checks the publication before
evaluating the card ETag. Restoring a database backup can restore old
sharing permissions, so check them before exposing a restored instance.

Run `node --test sharing.test.mjs` for access, field, restart, cache and
revocation coverage with synthetic sessions.

## Gameplay balance

Evolution XP still comes exclusively from GitHub. Run
`node evolution/gameplay-balance.mjs` to compare synthetic care and
Skyrunner play against the proposed limits. The [balance evaluation](evolution/GAMEPLAY-XP.md)
documents observations, replay safeguards and prerequisites for a future pilot.
The simulator stays outside the Docker image.

## Release validation

From the hub root, run `bash scripts/check-release.sh` with Git, Bash and
Docker available. This checks the current **committed HEAD**, excluding local
edits, ignored files and credentials. To check a published tag containing the M6 comparison feature, run

```sh
bash scripts/check-release.sh https://github.com/uminocelo/pingit.git refs/tags/v0.3.0
```

Use trusted repositories only. The script fetches the selected revision and
both pinned games into a temporary directory, checks the pins and runs the
Node 24 suites with networking disabled. It builds the Dockerfile for the
runner's native platform, restores synthetic SQLite data into an empty
Docker volume and starts the image with its default command. It checks
anonymous access, the restored session, evolution, rewards, atlas and assets
for both games. The test containers have no published ports. The script
removes the temporary checkout, container, volume and image tag on exit.

The **Release checks** workflow runs for pull requests, pushes to main and
manual runs. The manual container publisher calls the same checks against
its requested tag before granting the publish job package-write access.
If the tag moves to a different commit, publishing stops. Validation alone
never creates a release or pushes an image. The publisher builds and uploads
the multi-platform image by digest, without assigning the release tag.
It pulls and checks the individual Linux amd64 and arm64 manifests, including
restored XP comparisons, then assigns the release tag to the tested image
index. A failed check prevents this promotion. The browser
job runs `games.browser.mjs` against the validated commit, and a failure also
blocks publishing. Backups of real deployments remain a separate check.
