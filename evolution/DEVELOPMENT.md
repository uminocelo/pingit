# Pingit development plan

**First playable release** — Sign in, meet a pinmon shaped by public GitHub history, see exactly how it evolved, and take that same creature into both games. Finish a language route in Skyrunner and bring a postcard back to the hub.

**Starting point** — The Docker hub, SQLite identity and session storage, two game submodules, [1,689-language catalog](languages.json), [scraper](scrape.mjs), [offline evaluator](progression.mjs) and [tests](progression.test.mjs) exist. M1.1 verified a real GitHub callback and persistent session. Hosted game saves now use separate identity keys. The container includes the evaluator and catalog. The public repository client is fixture-tested and requires GITHUB_DATA_TOKEN for live collection. Repository collection is available via CLI. Lifetime public commits are included in the CLI preview. Automatic sync and cached previews are available in Profile. Permanent verified XP and stage history are stored in SQLite. The session-scoped pinmon API supplies the hub. Verified stage reveals are active. The API provides versioned genetics. Personalized stage artwork and motion previews are available from the hub avatar.

## Rules to preserve

All pinmons share an ancestor. **Total XP alone determines the stage.** A generalist and a single-language developer with equal XP qualify equally. Languages influence appearance, effects and exploration. No language is required for a game or promotion.

| Stage | Entry XP | XP to next stage |
| --- | ---: | ---: |
| Intern | 0 | 500 |
| Junior | 500 | 2,000 |
| Mid-level | 2,500 | 10,000 |
| Senior | 12,500 | 7,500 |
| Specialist | 20,000 | Open-ended |

- Award 5 XP per eligible repository, 15 per star received, 0.5 per lifetime public commit contribution credited by GitHub, and 2 per distinct programming language with positive usage. Include commits credited on other people's public projects.
- Initial balance defaults follow the offline prototype. Count owned public non-forks for repositories, stars and languages. Add 50 each for username.github.io and username/username, case-insensitive. Those repositories also count normally. Stage thresholds and these two bonuses are tunable.
- Store integer half-points. Recompute each complete snapshot and retain the highest total earned. Do not add snapshots together or combine historical maxima for separate metrics. Display current XP and earned XP separately when they differ. Keep care XP, game scores and evolution XP separate for the first release.

## Delivery backlog

Work in numbered order unless a dependency allows earlier work. Each row is one independently testable change. Check it off only after its acceptance case passes.

### M1 · Identity and public GitHub data

| Issue | Work | Acceptance |
| --- | --- | --- |
| [x] 1.1 | Verify the real OAuth round trip, logout and restart. Key ownership by numeric GitHub ID. Nicknames get a read-only preview of public stats and a separate local game save. | Changing a handle preserves ownership. Entering the same name cannot open the verified save. A failed callback offers retry without exposing credentials. |
| [x] 1.2 | Package the evaluator and catalog in the Docker build. Keep scraped HTML, secrets and development tools out. Add a server-only GitHub client limited to public data. Use a deployment credential with no private repository access. Keep login tokens ephemeral. | A clean recursive checkout builds. A missing data credential shows sync unavailable while both games remain playable. Confirm private fixtures never reach storage. |
| [x] 1.3 | Paginate repositories, sum stars, detect special names and aggregate [language bytes](https://docs.github.com/en/rest/repos/repos#list-repository-languages). Filter programming languages with a pinned Linguist classification. Match canonical names before unique aliases. Retain unrecognized programming languages with neutral traits. | A fixture spanning two pages excludes forks and private repos. Go across three repos plus Elixir earns 4 language XP. A missing atlas row still earns XP. |
| [x] 1.4 | Collect [public commit contributions](https://docs.github.com/en/graphql/reference/users) from account creation to now in non-overlapping yearly windows. Exclude private, restricted and non-commit activity. Verify visibility and completeness before accepting totals. | Include a commit to another owner's project. Count New Year boundary events once. A partial year or API error leaves the lifetime total pending, never zero. |
| [x] 1.5 | Coordinate background refreshes on sign-in after 24 hours, plus manual refresh with a five-minute cooldown. Coalesce concurrent requests per account. Respect GitHub retry limits and retain the last complete snapshot. | Repeated logins reuse the cache. Simulate a rate limit midway through history. The previous total and sync time stay visible, and retry completes once. |

### M2 · Persistent evolution

Depends on M1 for live data. Start with fixtures while the collector is in progress.

| Issue | Work | Acceptance |
| --- | --- | --- |
| [x] 2.1 | Add versioned SQLite migrations for public snapshots, pinmons, stage history and unlocks. Link verified progress to the existing profile ID. Store the snapshot, high score and newly crossed stages in one transaction with unique profile/stage keys. | Restart Docker, replay the same snapshot and simulate an interrupted write. No XP duplication, lost progress or duplicate history. Existing sessions survive migration. |
| [x] 2.2 | Expose session-scoped GET /api/pinmon and POST /api/pinmon/refresh. Return sync status, last complete timestamp, XP breakdown, earned stage, XP remaining, language shares, traits and unlocks. Derive ownership from the session. Require same-origin writes. | Anonymous requests fail. Nickname previews cannot write verified progress. Two tabs see the same result. A refresh returns immediately with pending status while collection runs. |
| [x] 2.3 | Call the existing evaluator after each complete sync. Reveal the earned form on first login, record every crossed stage once and keep Specialist XP growing. | Test each boundary at minus 0.5 XP and exactly at threshold, a multi-stage jump, a star loss and recovery, and a zero-language Specialist. |

**Reference fixture** — 42 repos, 180 stars, 3,201 commits, Go and Elixir, both bonuses → 4,614.5 XP, Mid-level, 7,885.5 XP remaining. Also test 39,992 commits and two languages alone → exactly 20,000 XP.

### M3 · Genetics, artwork and hub

Start 3.1 and 3.2 from the offline evaluator. Connect 3.3 after M2.

| Issue | Work | Acceptance |
| --- | --- | --- |
| [x] 3.1 | Version the genetics recipe. Seed permanent eyes, ears, silhouette and markings from numeric ID. Weight every language by its share of bytes. Divide its weight evenly across distinct paradigms and separately across types. Keep missing evidence neutral. | Identical ID, recipe and snapshot produce identical traits across devices and input order. A new language changes accents without rerolling the base. Each trait pool sums to one. |
| [x] 3.2 | Draw five original pixel-art forms with the same recognizable eyes. Progress from a small ancestor to visible accents, mature movement, armor and a Specialist aura. Use types for markings and paradigms for movement effects. Supply idle, jump and landing poses and reduced-motion equivalents. | Compare all five forms at game and menu sizes. Mixed and unknown languages render correctly. Collision bounds stay identical. |
| [x] 3.3 | Add Evolution beneath pinmon in the console menu. Show the sprite, XP breakdown, next stage, language distribution, trait explanations, history, refresh and stale-data status. Make reveals skippable. | Keyboard, touch and controller users can inspect and exit. Returning from a game restores focus. Failed sync does not block play. |

### M4 · Shared games and first world route

Depends on M2 and M3. Keep standalone game behavior working and update the parent submodule pointers after each game passes its tests.

| Issue | Work | Acceptance |
| --- | --- | --- |
| [x] 4.1 | Pass a versioned appearance descriptor into both same-origin game frames. Keep credentials in the hub. Reuse the identity keys introduced in M1.1. Offer an explicit copy of a matching legacy save into an empty slot, preserving the original. | The same creature appears at home, during care and on the islands. Sign-out clears the active game. A standalone launch uses its original sprite and save. |
| [x] 4.2 | Build an offline atlas graph from explicit influence links. Resolve unique names, deduplicate edges, retain direction and guard against cycles. Use creation decades for scenery, extensions for puzzles, and separate credit fields for people. Link back to each source. | Verify Erlang → Elixir → Gleam against the catalog. Ambiguous links are skipped. Missing fields show an alternate challenge. No runtime scraping. |
| [x] 4.3 | Ship one Skyrunner route with a concurrent echo trail and functional landing ripple, blended by trait weights. Give every player a standard route. Completing all three stops awards a postcard viewable at home. | Equal physics and scoring for every genotype. Replay awards no duplicate postcard. Verified unlocks survive restart. Nickname postcards stay local. |

### M5 · Expansion after the playable release

1. [x] Add overlapping regions for functional, systems, concurrent, object-oriented and historical languages. Every destination must remain reachable from a common hub. A language may appear in multiple regions.
2. [x] Add cosmetic milestones for Pages, profile README, 100 and 1,000 stars, ten languages and 1,000 public commits. Grant once and explain each unlock in the profile.
3. [x] Offer opt-in public profiles and README cards. Publish only approved display fields. Test revocation and cache expiry before shipping.
4. [x] [Evaluate gameplay XP separately](GAMEPLAY-XP.md) after observing balance. Define reward caps and replay protection before allowing game actions to change evolution XP.

### M6 · Stable release readiness

1. [x] 6.1 Compare the two most recent complete verified GitHub snapshots in Evolution → History. Show net and per-source XP changes, including annual public commit differences. Preserve earned stages and the last comparison across failed syncs.
2. [x] 6.2 Check contribution window boundaries, changing historical totals and coverage failures against recorded synthetic fixtures. Distinguish a changed response at the same cutoff from an advancing cutoff.
3. [x] 6.3 Automate release checks for clean recursive checkouts, backup restoration and the packaged Docker image before deciding on a stable tag.
4. [x] 6.4 Reject contradictory partial commit pages, verify restored XP comparisons and test both architecture manifests before tagging the Docker image.
5. [x] 6.5 Complete stable release validation, changelog and release notes.

### M7 · Browser tests in CI

1. [x] 7.1 Run `games.browser.mjs` with a pinned Playwright and Chromium on pull requests, main and before publishing.
2. [x] 7.2 Script controller input in the browser checks with a fake `navigator.getGamepads`.

### M8 · Gamepad API

1. [x] 8.1 Share a polling module with per-button edges, hold-to-repeat and disconnect detection.
2. [x] 8.2 Play Skyrunner, including Three skies, with a controller. Pause on disconnect.
3. [x] 8.3 Care for pinmon in Tamagotchi with directional focus.
4. [x] 8.4 Ignore the launch press until release. Add vibration, its setting and on-screen hints.
5. [x] 8.5 Confirm the full journey once on a physical controller (PS4, USB and Bluetooth).

### M9 · Safe public hosting

1. [x] 9.1 Limit sign-ins and sync requests per address, trusting forwarded addresses only from configured proxies.
2. [x] 9.2 Cap queued nickname previews, sync verified players first and reserve part of the GitHub allowance for them.
3. [x] 9.3 Add `/healthz` and a Docker health check.
4. [x] 9.4 Delete verified accounts and expire nickname data.
5. [x] 9.5 Document hosting, backup and restore. Deployment itself is separate.

### M10 · Resumable sync

1. [x] 10.1 Save language bytes per repository. Refetch after a push and monthly, and forget repositories that leave the public list.
2. [x] 10.2 Resume interrupted syncs, including after a restart, without replacing the last complete snapshot.

### M11 · More Skyrunner routes

1. [x] 11.1 Add three routes whose every step is documented in the catalog.
2. [x] 11.2 Choose a route from a picker with keyboard, touch or controller. Keep existing postcards.
3. [x] 11.3 Show one postcard per route in Records.

### M12 · Memory Card

1. [x] 12.1 Move saves between browsers with an encrypted card file that carries the evolved form. Compare before replacing, and keep the replaced save.
2. [x] 12.2 Host for friends from a personal computer over HTTPS, with sign-in, access, uptime and moving to a server covered.
3. [x] 12.3 Keep verified saves on the server if the player opts in. Ask when two devices changed the pet.

### M13 · Atlas planet

1. [x] 13.1 Walk pinmon around a 3D planet with six region stops, using keyboard, touch or controller. Keep the list for browsers without WebGL.
2. [x] 13.2 Meet Maxi, who introduces the planet and guides pinmon to a stop.
3. [x] 13.3 Give pinmon a jointed 3D body for every stage and gene, with walking and resting motion.
4. [x] 13.4 Add elbows, knees, fingers and toes, and blend ears, legs and tail into the body.
5. [ ] 13.5 Adjust the look, speed and Maxi's lines after the owner has played it.

### M14 · Generated pinmons

`pinmon-core/genes.js` is genetics recipe 2. It mixes the GitHub ID and the date the account was created into a separate draw per gene, so new genes never change existing ones. `pinmon-core/creature.js` builds the body. Players still use recipe 1.

- **DNA** comes from the creation date only: terrestrial, aquatic, aerial or amphibious. It limits the other genes, and `forms` and `nature` in `pinmon-core/genes.js` say what each kind of body may have.
- **Terrestrial** forms are upright (2 or 4 legs), walker (horizontal, 2 to 8 legs) and snake.
- **Aquatic** pinmons can have those bodies too, or be a fish, shark or whale (horizontal, no legs), a sea snake or seahorse (vertical, no legs), or a squid, octopus or jellyfish (vertical, on tentacles, which count as legs). Vertical ones always have fins. Horizontal ones have none, as at least one pair of arms takes their place. A shark's back and tail fins are part of its body, not genes.
- **Aerial** pinmons are birds (two legs, feathers, a beak and a tail; the wings are the arms) or flying insects: butterfly, moth, dragonfly, fly and mosquito. Insects have six limbs: 2, 4 or 6 legs, and the rest are arms.
- **Amphibious** pinmons follow the three groups in nature. Frogs and toads have long hind legs and no tail. Salamanders, newts and axolotls have similar legs and one tail. Caecilians have no legs. Those with legs have four limbs: 4 legs, or 2 legs and 2 arms.
- **Body**: up to 6 arms, and eight builds. Legs and arms come in pairs. Height (0 to 9) changes the size and proportions of the whole body.
- **Arms**: short, medium, long or extra long. Kinds are hands, monkey, sloth, flipper, pincer, mantis and bug. Monkeys have long arms, sloths extra long ones and flippers short ones. `rest` on a part is the angle it hangs at; long arms open until they clear the ground.
- **Tails**: a body without legs has none, and neither do tentacled ones, insects, frogs and toads. A small tail is alone, medium allows up to 5 and long up to 9.
- **Elements** are not genes. `pinmonGenes.teaches` reads the paradigms of a language. `learn` sets the first element at first login, from the most recently used language for an Intern and from the main one for others, then adds one for each element with 10% of the player's code or 100 KB. Interns have room for 1 element, Juniors for 2, Mid-level for 3, Senior and Specialist for all 5. The rest wait for the next stage. None is ever lost. The first element chooses the gear earned at each stage, and the charms show them all. `combine` names every pair, for later mechanics. Object-oriented is fire, imperative is earth, functional is water, concurrent and event-driven is wind, and declarative and the rest are spirit. Elixir, Erlang, Gleam, Clojure and Scala teach wind and water. Without known paradigms a pinmon is neutral.
- **Markings** appear only with the Polyglot badge (`languages-10`). The gene is already drawn, so earning the badge changes nothing else.

The `origins` table keeps the creation date and elements of each GitHub player. The date is written once, at sign-in or by a sync, and elements are only added. Both inputs are public and never change, so a username is enough to know a pinmon, and every Pingit draws the same one. `GET /api/pinmon` returns them as `origin`, and a Memory Card carries them inside its sealed `look`, so a friend's Pingit can draw the same pinmon. Genes are never saved, so recipe 2 is now frozen: a hash of 2,000 pinmons in `pinmon-core/genes.test.mjs` fails if it changes. A new recipe needs a version saved with each origin. Deleting the account deletes the origin, and signing in again brings the same pinmon back.

`rules` in `pinmon-core/genes.js` lists which genes must agree, two or three at a time, and `possible` checks that some body has them all. `pinmon-core/genes.sample.json` guards the recipe: once players have recipe 2, a change to that file means redrawn pinmons.

1. [x] 14.1 Draw genes from a seed and build every body, with walking for each kind.
2. [x] 14.2 Agree on the options and how often each appears, after the owner has tried the generator.
3. [x] 14.3 Players who already have a pinmon are asked once to keep it or hatch a new one. After "keep", the egg stays in the pinmon menu. Hatching is final. Menus, both games, the planet, Memory Cards and public cards draw the new bodies.
4. [x] 14.4 Save the account creation date with the profile. New players start with an egg, which hatches after the first sync.
5. [ ] 14.5 Elements that grow. The rule and the look are ready in the generator. The list is saved at each sync, and each language is dated by the last push of its repositories. Still to do: design mechanics that give different skills, not stronger ones.

### M15 Pingit Incubator

A separate site where a GitHub username is enough to see an egg, get a README card and download the egg for Pingit.

1. [x] 15.1 Draw bodies from the GitHub ID and account creation date.
2. [x] 15.2 Move the body rules, 3D bodies and pictures to `pinmon-core`, shared by both projects.
3. [x] 15.3 Build the Incubator page and README card.
4. [x] 15.4 Cache, visitor limits, a queue and a way to hide a card.
5. [x] 15.5 Load an egg file in Pingit.
6. [ ] 15.6 Check both projects draw the same pinmon, then launch.

### M16 · Sparks, levels and ranks

GitHub gives the fuel, playing makes the pinmon grow. This replaces the rule that total XP alone determines the stage.

Ranks start at level 30 (Iron), 55 (Silver), 70 (Gold), 110 (Platinum), 200 (Diamond) and 350 (Master), and never go down. The five bodies stay: Unranked and Iron use Intern, Silver and Gold use Junior, Platinum uses Mid-level, Diamond uses Senior and Master uses Specialist. Current players start at the first level of their stage.

1. [x] 16.1 Count Sparks and levels on the server. The rules are in `sparks.js`.
2. [x] 16.2 Spend Sparks in the Tamagotchi and Skyrunner, and show them in the menu. Nicknames use only the free ones, saved in their browser.
3. [x] 16.3 Ranks replace stages everywhere. The database upgrade places current players.
4. [x] 16.4 One skill tree for all games. A point every 5 levels until 350, plus goals. It starts with the care branch.
5. [x] 16.5 Twelve classes, offered from GitHub habits and picked at Silver, and five roles chosen freely. They and the elements become branches of the tree, with four skills in a match.
6. [ ] 16.6 Pingit Arena, then regions that grow with the languages players use.

### M17 · Robot pinmons

Every pinmon becomes a robot with a skeleton, armor and medals. This replaces the bodies of M14. They were never in a release.

1. [x] 17.1 Skeletons from the GitHub ID and account date, always standing, with two, four or six legs and arms.
2. [x] 17.2 Armor in six language families that grows with rank and takes the color of the element.
3. [x] 17.3 Eight places for armor, three medals and the devices that show match skills.
4. [x] 17.4 Robots in every menu, game, card and on the planet. A Medals page, a capsule for new players and one screen that shows the change to the others.
5. [x] 17.5 Final checks. Safari, Firefox and phones still need a try by hand.

### M18 · Customize your robot

1. [x] 18.1 A list of 47 pieces. Players own those of their languages and elements for good.
2. [x] 18.2 An Armor page to try pieces on the robot and wear them. Outfits show in the menus, games, planet and cards.
3. [ ] 18.3 Pieces as rewards from Skyrunner, Tamagotchi and the Language atlas.
4. [ ] 18.4 Three special sets and paints.
5. [ ] 18.5 Final checks, then the Arena.

## Ideas for more games

Not scheduled. Each would live in its own repository, work alone, support controllers and keep evolution cosmetic.

- **Pingit Arena** (suggested first): 2–4 players on one screen knock pinmons off floating islands, with computer opponents and guest Memory Cards.
- **Pingit Kart**: top-down races on tracks themed on programming languages, for one or two players.
- **Pingit Beats**: press buttons in time with the music, for one or two players.
- **Pingit Dungeon**: small random dungeons, with a new one each day.
- **Friends board**: pinmon, stage and best scores of players on the same Pingit who choose to appear.

## Release checks

- Run `node evolution/progression.test.mjs`, both games' `node test.js` suites and the new integration tests for sync, migration, sessions and route rewards. Use recorded synthetic fixtures in automated tests.
- Back up the SQLite volume and test restoring it. Enable the new experience locally first. Compare one consenting profile with its public GitHub history. Verify no private data, credentials or callback codes appear in logs.
- Track sync success, duration, incomplete windows and rate-limit errors. Fall back to the last good snapshot if collection fails. Keep the original hub usable with evolution disabled.
- Release M1–M4 together once a fresh account, an established multilingual account and a nickname preview can each complete the first route. M5 is optional follow-up work.
