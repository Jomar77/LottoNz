# Running the API on the homelab box

The compose file for `lottonz-api` lives in the homelab repo. This page has the
steps for the box that go with it. Nothing here runs by itself; set each one up
by hand.

Set this once in your shell, to the folder that holds the API's compose file:

```sh
STACK=/path/to/the/lottonz/stack
```

## New images, pulled every 15 minutes (#60)

CI pushes `ghcr.io/jomar77/lottonz-api:latest` and `:<commit sha>` after each
merge to `main`. The package is public, so the box pulls it without a login.

1. Point the compose service at the published image instead of a local build:

   ```yaml
   services:
     lottonz-api:
       image: ghcr.io/jomar77/lottonz-api:latest
   ```

2. Add a systemd timer (replace `/path/to/the/lottonz/stack`):

   ```sh
   sudo tee /etc/systemd/system/lottonz-pull.service >/dev/null <<'UNIT'
   [Unit]
   Description=Pull and restart lottonz-api if a new image is out
   After=docker.service
   Requires=docker.service

   [Service]
   Type=oneshot
   WorkingDirectory=/path/to/the/lottonz/stack
   ExecStart=/usr/bin/docker compose pull lottonz-api
   ExecStart=/usr/bin/docker compose up -d lottonz-api
   UNIT

   sudo tee /etc/systemd/system/lottonz-pull.timer >/dev/null <<'UNIT'
   [Unit]
   Description=Check for a new lottonz-api image every 15 minutes

   [Timer]
   OnBootSec=5min
   OnUnitActiveSec=15min

   [Install]
   WantedBy=timers.target
   UNIT

   sudo systemctl daemon-reload
   sudo systemctl enable --now lottonz-pull.timer
   systemctl list-timers lottonz-pull.timer      # shows the next run
   journalctl -u lottonz-pull.service -n 20      # what the last run did
   ```

   `up -d` only recreates the container when the pulled image changed.

3. Check it: merge a small change, wait about 20 minutes, then
   `curl -s https://lottonz-api.jncrd.dev/health` shows the new `version`.

### Rolling back

Pin the image to the commit before the bad one, stop the timer so it doesn't
move you back to `latest`, and restart:

```sh
sudo systemctl stop lottonz-pull.timer
# in compose: image: ghcr.io/jomar77/lottonz-api:<previous commit sha>
cd "$STACK" && docker compose up -d lottonz-api
```

Every commit on `main` has its own tag; the SHAs are in `git log --oneline`.
Once the fix is merged, set the image back to `:latest` and
`sudo systemctl start lottonz-pull.timer`.

## Uptime Kuma: down or stale data (#57)

`/health` stays 200 when the draws are old, so it needs two checks: one that
the API answers, and one for `"stale":true` in the reply.

In Uptime Kuma, add one monitor:

| Field | Value |
|---|---|
| Monitor Type | HTTP(s) - Keyword |
| URL | `https://lottonz-api.jncrd.dev/health` |
| Keyword | `"stale":true` |
| Invert Keyword | on (alerts when the keyword is there) |
| Heartbeat Interval | 300 seconds |
| Retries | 1 |
| Notifications | the homelab's usual channel |

A non-200 reply or no reply also fails a keyword monitor, so this one covers
both. With a 5-minute interval and one retry, an alert comes within 10 minutes.

Check it:

- **Down:** `docker stop <lottonz-api container>`; the alert comes within 10
  minutes. Start it again.
- **Stale:** point `RESULTS_JSON_PATH` at an old copy of `results.json`, for
  example one from `git show <old sha>:Frontend/public/results.json`, and
  restart. `/health` shows `"stale":true` and Kuma alerts. Put the path back.

## Draw scraper on a schedule (#23)

The scraper downloads the results spreadsheet from MyLotto with headless
Firefox, adds any newer draws from MyLotto's results API
(`pathway.mylotto.co.nz`), rebuilds `results.json` and `predictions.json`, then
commits and pushes them. The push starts the image build, and the timer above brings the new
image to the box.

On the box it needs, in a clone of this repo:

- PR #119 merged (the scraper used a `frontend/` path that only works on Windows).
- Firefox (ESR is fine). geckodriver is downloaded on the first run.
- A `~/Downloads` folder for the user that runs it: Firefox saves the
  spreadsheet there.
- The research dependencies: `pip install -r research/requirements.txt` in a venv.
- A way to push to this repo: a deploy key with write access, used only by this
  clone. Without it, set `ENABLE_AUTO_COMMIT=false` and copy `results.json`
  into the API's mounted data folder instead.

Then add a cron entry. MyLotto updates the spreadsheet once a month, in the
first week, and its results API after each draw (Wednesday and Saturday, about
8:20pm), so this checks every morning and only commits when there is something
new (the box's local time):

```sh
crontab -e
# 7am every day; pull first so the push isn't rejected after other merges
0 7 * * *  cd /path/to/LottoNz && git pull -q --rebase && cd research && ./.venv/bin/python src/scrapers/mylotto_scraper.py >> ~/lottonz-scraper.log 2>&1
```

The scraper has only run on Windows so far, so watch the log after the first
run. The morning after a draw, `/health` shows the new `draws_loaded` count and
`latest_draw`, and `stale` is false. It turns true once the newest draw is over
5 days old.
