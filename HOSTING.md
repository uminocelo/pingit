# Hosting Pingit

Pingit runs as **one** long-lived container with a persistent disk. Do not
run two copies against the same volume or use a serverless platform.

- [Play with friends from your computer](#play-with-friends-from-your-computer),
  without a server or domain
- [Set up](#set-up) a server for a permanent public address

## Play with friends from your computer

Pingit accepts plain HTTP only on localhost, so friends need an HTTPS link.
`scripts/host-friends.sh` makes one with an [ngrok](https://ngrok.com) tunnel.
Each friend raises their own pinmon on your Pingit. There is no live
multiplayer.

1. Create a free ngrok account, install ngrok and run the
   `ngrok config add-authtoken` command shown in its dashboard. Do this once.
2. [Back up](#back-up) your database if you are upgrading Pingit.
3. Start Docker, then run this from the Pingit folder:

   ```sh
   bash scripts/host-friends.sh
   ```

4. Send friends the link it prints. On the free plan ngrok shows each visitor
   a warning page first. They choose **Visit Site**, then pick a nickname.
5. Press Ctrl+C to stop. The link stops working and Pingit shuts down.

**Your own save.** While sharing, open the same link yourself, not localhost.
Browsers keep saves per address, so save a [Memory Card](README.md#memory-card)
on localhost first and load it at the link. It brings pinmon's evolved form too.

**Who can join.** Anyone with the link, so share it privately and stop sharing
when you are done. Visitors reach only Pingit, not the rest of your computer.
The free plan's warning page also shows visitors your public IP address, which
reveals your internet provider and rough location. Paid plans remove the page.
Nicknames are not protected by a password. Nothing important is stored
under them, but two friends should not pick the same one.

**Keep it running.** Your computer must stay on, online and awake. The script
stops a Mac from sleeping while idle, but closing the lid still suspends it.

**Limits.** A full visit downloads about 160 KB. ngrok's free plan
[has a monthly transfer limit](https://ngrok.com/docs/pricing-limits/free-plan-limits),
listed as 1 GB in December 2026, which is thousands of visits.

### GitHub sign-in for friends

Your localhost OAuth App does not work at the link. The free ngrok address
stays the same, so set this up once:

1. Create another GitHub OAuth App. Use the link as the homepage and the link
   plus `/auth/callback` as the callback.
2. Save its values in `.env.friends`, which Git ignores:

   ```sh
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   ```

3. Run the script again. `GITHUB_DATA_TOKEN` still comes from `.env`, and
   evolution needs it.

### Move to a server later

Follow [Set up](#set-up) on the server, then [back up](#back-up) here and
[restore](#restore) there. GitHub accounts, evolution, postcards and the
Memory Card key move with the database, and so do online saves. Other pets
and Skyrunner records stay in each friend's browser under the old link, so ask
everyone without an online save to save a Memory Card **before** you stop sharing, then load it at the new address.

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
totals, and pets of players who turned on online saves, so store them
privately. Other pets and game records live in players' browsers.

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
