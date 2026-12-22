# Pingo

Run `python3 -m http.server 8080 --bind 127.0.0.1` here and open http://127.0.0.1:8080/.
Use the same browser, hostname and port as your standalone game to see existing saves.
Tamagotchi owns profiles and XP. Sync a public GitHub username there to earn snacks.
Skyrunner's record belongs to this browser across profiles. Home reads both saves.
Returning home closes the game and ends any active run.

Both games are pinned submodules. For a fresh local checkout with trusted sibling
repos, use `git -c protocol.file.allow=always clone --recurse-submodules /absolute/path/to/pingo`.
For hosting, publish both game commits alongside the hub first and clone recursively.
To advance a game after committing in its sibling repo, run e.g.
`git -C pingo-skyrunner pull --ff-only origin main`, then stage and commit
the updated submodule pointer here. Run both node test.js suites in their own directories.
