# Hosting Pingit

Pingit runs as **one** long-lived container with a persistent disk. Do not
run two copies against the same volume or use a serverless platform.

## Set up

1. Point a domain at the server and create a GitHub OAuth App with homepage
   `https://pingit.example.com` and callback
   `https://pingit.example.com/auth/callback`.
2. Copy `.env.example` to `.env` and fill it in. Never commit this file.

   ```sh
   APP_URL=https://pingit.example.com
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   GITHUB_DATA_TOKEN=...
   TRUST_PROXY=1
   ```

3. Create `compose.override.yaml` so the service returns after a reboot:

   ```yaml
   services:
     pingit:
       restart: unless-stopped
   ```

4. Run `docker compose up -d --build`. Compose publishes port 3000 on
   127.0.0.1 only, so the proxy below must run on the same machine.
5. Put an HTTPS proxy in front. With [Caddy](https://caddyserver.com), which
   obtains certificates automatically, the whole Caddyfile is:

   ```
   pingit.example.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```

6. Open the site, sign in and check **Profile → Evolution sync**.

## Proxy addresses and rate limits

TRUST_PROXY is the number of proxies in front of Pingit. Use 1 for the setup
above and 2 if a CDN also sits in front of Caddy. The CDN must then be the
only way in, and Caddy must trust it to keep its forwarded address.

- **Too low or empty:** all visitors share one limit and block each other.
- **Too high:** visitors can invent addresses and avoid the limits.

Each address gets 20 sign-in attempts and 120 sync requests per 10 minutes.
An IPv6 /64 network counts as one address. Extra requests receive 429 with
Retry-After. Limits are kept in memory and reset when the server restarts.

At most 50 nickname previews wait for GitHub at once, and verified players
sync first. Previews pause when less than a fifth of the token's hourly
allowance remains.

## Health

`GET /healthz` returns 200 when the server can read its database and 503
otherwise. It does not contact GitHub. Docker checks it every 30 seconds.
`docker compose ps` shows the result. Docker alone does not restart an
unhealthy container, so point an uptime monitor at the public URL.

## Memory Card key

Pingit creates a key for Memory Card files in its database, so backups
contain it and cards keep working after a move. Set `CARD_KEY` only to accept
cards from other Pingits that use the same value.

## Back up

This takes a consistent copy while Pingit keeps running:

```sh
docker compose exec -T pingit node -e '
  const { DatabaseSync, backup } = require("node:sqlite");
  backup(new DatabaseSync("/data/pingit.sqlite"), "/tmp/backup.sqlite")'
(umask 077; docker compose exec -T pingit cat /tmp/backup.sqlite > pingit-backup.sqlite)
docker compose exec -T pingit rm /tmp/backup.sqlite
```

Keep copies on another machine. They contain GitHub usernames and activity
totals, so store them privately. Pets and game records live in players'
browsers and are not included.

## Restore

This replaces the current database. Back it up first.

```sh
docker compose stop pingit
docker compose run --rm --no-deps -T pingit sh -c '
  rm -f /data/pingit.sqlite-journal /data/pingit.sqlite-wal /data/pingit.sqlite-shm
  cat > /data/pingit.sqlite' < pingit-backup.sqlite
docker compose up -d
```

A backup brings back accounts deleted and profiles unshared since it was
made. Delete backups on a schedule, and repeat those removals after a restore.

## Upgrade

Back up, check out the new release with its submodules, then run
`docker compose up -d --build`. Database upgrades run on startup and cannot
be reversed. To go back, restore the backup with the previous release.

## Player data

Verified players can use **Profile → Delete account** to remove everything
the server stores about them, including sessions and public links. Browser
saves are removed only if they tick that option. Nickname data is removed 60
days after the last sign-in, which is 30 days after its session ends.
