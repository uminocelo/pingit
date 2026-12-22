# Pingit

Care for pinmon in Tamagotchi, which owns profiles and XP. Sync a public GitHub username there to earn snacks.
Skyrunner's record belongs to this browser across profiles. Home reads both saves.
Returning home closes the game and ends any active run.

Both games are pinned submodules. For a fresh local checkout with trusted sibling
repos, use `git -c protocol.file.allow=always clone --recurse-submodules /absolute/path/to/pingit`.
For hosting, publish both game commits alongside the hub first and clone recursively.
To advance a game after committing in its sibling repo, run e.g.
`git -C pingo-skyrunner pull --ff-only origin main`, then stage and commit
the updated submodule pointer here. Run both node test.js suites in their own directories.

## Web app

With both submodules checked out, run `docker compose up --build` and visit
http://localhost:3000. Alternatively run `node server.mjs` with Node 24.
Use `docker compose down` to stop the container.

Guest mode works immediately. For optional GitHub login register a dedicated
[OAuth App](https://github.com/settings/applications/new) with homepage
`http://localhost:3000` and callback `http://localhost:3000/auth/callback`.
Copy .env.example to .env, fill in the client ID and secret locally and run
`docker compose up --build` again (or `node --env-file=.env server.mjs`).
Never serve this directory with a generic static file server or commit .env.
Use the exact configured hostname. For external use place behind HTTPS and
update APP_URL and the GitHub URLs together.

Profile → GitHub account signs in or out. Sessions last one day or until server
restart. The server discards the GitHub token after reading identity. Sign-in
selects the matching local username on reload. Local pets remain editable by
anyone using this browser. Tamagotchi can still sync other public usernames.
There is no cloud save. Changing host or port gives a separate save origin.
