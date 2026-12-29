# Robert Rauch-Institut and Kippr

- `site/`: the parody institute, static HTML
- `app/`: Kippr, the smoking app (Node 24, Hono, SQLite, Preact)
- `deploy/`: Caddy, systemd, backup, printable QR codes
- `areas.json`: the designated smoking areas of 40C3, from c3nav
- `app/client/40c3/`: logo, icons and fonts for the app and the printed posters, from the [40C3 style guide](https://events.ccc.de/congress/2026/infos/styleguide/) (design CC0, font licences next to the fonts)
- `halls.json`: the labels on the app's map, from c3nav. The drawing itself is `app/client/map.svg`; `npm run areas -- --write` refreshes both
- `PROMPT.md`: the specification

## Put it on a server

You need a Debian server with 1 GB of memory and DNS for `robert-rauch-institut.de` and `www` pointing to it. Run as root:

```bash
apt update && apt install -y caddy git curl
curl -fsSL https://deb.nodesource.com/setup_24.x | bash - && apt install -y nodejs
useradd --system --no-create-home kippr
# Fetching and building run as their own user, never as root, and without the packages' install scripts.
# The service user kippr can read the result but not change it.
useradd --system --create-home --home-dir /var/lib/kippr-build --shell /usr/sbin/nologin kippr-build
install -d -o kippr-build -g kippr-build /opt/c3rauch-rri
build() { su -s /bin/sh kippr-build -c "$*"; }
build git clone -b claude/dazzling-clarke-mf7wdc https://github.com/kirikakaese/c3rauch-rri /opt/c3rauch-rri
cd /opt/c3rauch-rri/app && build 'npm ci --ignore-scripts && npm run build'
(umask 077; cat ../deploy/kippr.env.example > /etc/kippr.env; build npm run -s keys >> /etc/kippr.env)
cp ../deploy/Caddyfile /etc/caddy/Caddyfile && cp ../deploy/kippr* /etc/systemd/system/ && rm /etc/systemd/system/kippr.env.example
systemctl daemon-reload && systemctl enable --now kippr kippr-backup.timer && systemctl reload caddy
```

Then enter the postal address and the hosting company. Name and email are already there. The copies stay on the server and are ignored by git: never commit an address, because the repository is public. Without them the Impressum and Datenschutz pages show an error.

```bash
cp -r /opt/c3rauch-rri/deploy/angaben.example /opt/c3rauch-rri/site/angaben
nano /opt/c3rauch-rri/site/angaben/person.html /opt/c3rauch-rri/site/angaben/hoster.html
```

If the repository is private, `git clone` asks for a GitHub login or token.

Then:

1. Save a copy of `/etc/kippr.env` somewhere safe. Without `KIPPR_KEY`, nobody can use 2FA any more.
2. Create your account in the app, add its nickname to `KIPPR_ADMINS` in `/etc/kippr.env`, run `systemctl restart kippr`. Moderation then appears under "Ich". There you can make others moderators; only accounts in `KIPPR_ADMINS` can.
3. Print `deploy/qr-sheet.html` from a browser. Ask the organisers before hanging anything up.

### Check a deployment

After every install or update, as root: `sh /opt/c3rauch-rri/deploy/check.sh`
It prints PASS or FAIL for the secrets file, the security headers, the https redirect, hidden files, the port, the services and the last backup.
It changes nothing and sends ten requests. Fix every FAIL before you announce the app.

Update, as root, one command:

```bash
cd /opt/c3rauch-rri && git fetch origin claude/dazzling-clarke-mf7wdc && git show FETCH_HEAD:deploy/update.sh | sh
```

It checks `/etc/kippr.env` and the tools, backs up the database, fetches and builds as `kippr-build` (a root-owned tree from an older install is handed over on the way), installs a changed Caddyfile or systemd unit, restarts `kippr`, waits for it to answer and runs `deploy/check.sh`.
It stops at the first failure, says whether the old version is still running and prints the command that goes back to the commit that was deployed before. Running it again is safe.

Backups: `/var/lib/kippr/backups`. To restore, stop `kippr`, copy one over `/var/lib/kippr/kippr.db`, delete `kippr.db-wal` and `kippr.db-shm`, and start again.

## Develop

In `app/`, with Node 24:

```bash
npm ci
npm run dev                # http://localhost:5173/app/, sets KIPPR_DEV=1: throwaway keys, never on a server
npm test                   # types and API tests
npm run e2e                # two phones in a real browser, needs Playwright: npm i --no-save playwright
npm run areas              # compare smoking areas with c3nav, add "-- --write" to save
npm run qr                 # rebuild the QR sheet after areas change
npm run infobeamer         # rebuild deploy/infobeamer.html, the slide for the screens; deploy/infobeamer.jpg is a 1920x1080 screenshot of it. Also deploy/pixelflut.html, the small banner for Pixelflut walls (deploy/pixelflut.png, 440x140)
npm run site-lighters      # redraw site/img after changing shared/lighter.ts
```
