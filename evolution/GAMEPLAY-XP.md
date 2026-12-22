# M5.4 · Gameplay and evolution XP

**Keep the live conversion at zero.** Care XP pays for local pet
levels, Skyrunner records height and Three skies grants a cosmetic postcard.
GitHub progress alone determines evolution. There is no rollout flag, reward
endpoint or database migration for this experiment.

## What the games allow

Run `node evolution/gameplay-balance.mjs` from the hub with both game
submodules checked out. The experiment runs the game modules offline and
uses synthetic events. It reads no player data.

- A fresh pet can repeat Play, Feed and Nap 100 times without advancing the
  clock. That produces 200 local XP with no extra snacks from GitHub. A
  one-for-one conversion would reach Junior in 250 cycles from zero.
- The real Skyrunner physics reaches three successive 90-unit ledges in
  2.1 simulated seconds at a score of 31 m under scripted steering. This
  excludes puzzles, menus and network time. It is a repeatable movement
  fixture, not a human completion time.
- The postcard endpoint validates answers and grants once. It cannot attest
  landings. The care save lives in IndexedDB. Neither is sufficient evidence
  for an evolution award.

## Candidate for a future pilot

Use half-point integers. Each accepted event is one half-point. The first
verified Play followed by Feed within a UTC day could earn 0.5 XP. The first
verified completion of all three stops and puzzles that day could earn
another 0.5 XP. Either game is optional. Repeated taps, naps, scores, pickups,
legacy saves, earlier postcards and nickname sessions earn zero.

| Per verified GitHub ID | Proposed maximum |
| --- | ---: |
| Each game per UTC date | 0.5 XP |
| Both games per UTC date | 1 XP |
| Today plus six preceding UTC dates | 5 XP |
| Across the account lifetime | 50 XP |

At midnight UTC a new daily allowance opens. The seven-date limit still
includes yesterday. There is no banked allowance or retroactive conversion.

| Consecutive days starting with an empty ledger | One game daily | Both daily |
| ---: | ---: | ---: |
| 1 | 0.5 | 1 |
| 7 | 3.5 | 5 |
| 30 | 15 | 22 |
| 70 | 35 | 50 |
| 365 | 50 | 50 |

One day at the cap equals two public commits. Seven days can match one
repository. The lifetime ceiling equals one Pages bonus. It covers at most
10% of the gap to Junior, 2.5% to Mid-level, 0.5% to Senior and 0.67% to
Specialist. Even half a point could promote a player at 499.5 XP. If ever
enabled, add this ledger once to the best GitHub total and keep the components
separate. Never feed the combined total back into the GitHub high-water mark.

## Replay protection required before any rollout

The simulator assumes trusted events in server receipt order. Its in-memory
sets model decisions only. A client cannot establish trust by sending an
event ID, timestamp, amount or `evidence` flag.

1. Bind a server-issued, short-lived challenge to the verified numeric owner,
   game and run. Verify the care transitions or ordered landings and puzzle
   results on the server. Reject stale sessions, mismatched identities and
   expired challenges before consuming a receipt.
2. Use server UTC time. In one SQLite write transaction consume the unique
   receipt, check per-source, daily, rolling and lifetime limits, record the
   decision and update progression only for an accepted half-point. Record
   capped receipts too. Parallel tabs and retries must return the original
   decision with zero additional XP, including after midnight or restart.
3. Retain a durable award ledger independent of browser saves, public sharing
   settings and GitHub snapshot replacement. Use unique constraints for both
   receipt IDs and awarded account/source/date combinations. Verify crash
   recovery, concurrent submissions and backup restoration before enabling.
4. Keep awards disabled until a consented observation period covers at least
   two full weekly windows. Compare eligible days, repeat attempts, cap hits
   and projected promotions by stage with the GitHub-only baseline. Review
   the near-threshold promotions and proposed conversion with the maintainer
   before enabling it. No live player behavior was measured in M5.4.

Run `node --test evolution/gameplay-balance.test.mjs` for the model and
`node games.browser.mjs` with Playwright for the live separation checks.
