# Serving the model on the ProDesk

Step by step for the ProDesk (Ubuntu 24.04, no desktop, user `naczfam3`, reached over Tailscale SSH).
Every step has a **Check** (what you should see) and an **Undo**. Edits use `vim`.

The LottoNz stack folder is `~/stacks/lottonz`, the folder `lottonz-pull.service` runs in. If yours
differs, change `STACK` below.

## Why these server flags

| Flag | Why |
|---|---|
| `-np 1` | One generation slot: a 4-core CPU can't do two at useful speed |
| `-t 3` | Leaves one core for everything else on the box |
| `-c 4096` | Enough for the system prompt, tools and a short exchange; keeps RAM small |
| `--jinja` | Uses the chat template inside the GGUF, which tool calling needs |
| `--cache-reuse 256` | Reuses the processed system prompt and tools between requests |
| `--no-webui` | No built-in chat page to expose by accident |

## 0. Set up your shell on the box

```bash
ssh naczfam3@<prodesk>          # its Tailscale name or 100.x address
STACK=~/stacks/lottonz
cd "$STACK" && ls               # you should see docker-compose.yml (or compose.yaml)
# STACK is lost when you log out: run the STACK= line again after reconnecting
# the commands below say docker-compose.yml: if yours is compose.yaml, use that name instead
mkdir -p "$STACK/models"
```

**Check:** `ls "$STACK/models"` runs without an error. **Undo:** `rmdir "$STACK/models"` (only while empty).

## 1. Copy the model to the box (#33)

You need `lottonz-q4_k_m.gguf` and `lottonz-q4_k_m.gguf.sha256` from the **passing** Colab run
(notebook step 6). The GGUF is about 1 GB.

The target below is `stacks/lottonz/models/`, your STACK path relative to your home folder. If your STACK is elsewhere, change that part in both commands, or the hash check below won't find the file.

**Linux, macOS or WSL on Windows** (rsync resumes a broken copy, just run it again):

```bash
# in the folder that holds both files; on WSL your Downloads folder is /mnt/c/Users/<you>/Downloads
rsync -P lottonz-q4_k_m.gguf lottonz-q4_k_m.gguf.sha256 naczfam3@<prodesk>:stacks/lottonz/models/
```

**Windows PowerShell** (no rsync; `scp` is built into Windows 10 and 11, but it can't resume, so a
dropped copy starts again):

```powershell
cd $HOME\Downloads
scp .\lottonz-q4_k_m.gguf .\lottonz-q4_k_m.gguf.sha256 naczfam3@<prodesk>:stacks/lottonz/models/
```

rsync needs rsync on the box too (`sudo apt install rsync` if `rsync --version` fails there).

**Check** on the box:

```bash
cd "$STACK/models" && sha256sum -c lottonz-q4_k_m.gguf.sha256
```

It must print `lottonz-q4_k_m.gguf: OK`, and the hash in the file must match the one Colab printed in step 6.
A `FAILED` line means the copy is broken: copy it again.

**Undo:** `rm "$STACK/models/lottonz-q4_k_m.gguf" "$STACK/models/lottonz-q4_k_m.gguf.sha256"`

## 2. Back up the compose file and .env

```bash
cd "$STACK" && cp docker-compose.yml docker-compose.yml.bak-llm && cp .env .env.bak-llm
```

**Check:** `ls -a` shows both `.bak-llm` files. **Undo** for every later step starts here:

```bash
cd "$STACK" && cp docker-compose.yml.bak-llm docker-compose.yml && cp .env.bak-llm .env && docker compose up -d --remove-orphans
```

## 3. Add the model to the stack (#33)

Your stack is one service, `lottonz-api`, on the shared `edge` network (cloudflared reaches it there as
`http://lottonz-api:8080`), with its settings in `.env`. The model joins the same stack and the same
`edge` network, and `lottonz-api` calls it by name at `http://lottonz-llm:8081`. It gets no published
port and no Cloudflare hostname. Other containers on `edge` can reach it too, so it only answers
requests that carry the API key from `.env`.

```bash
vim docker-compose.yml
```

Under `services:`, after the `lottonz-api` block, add the `lottonz-llm` block below. Leave
`lottonz-api` and `networks:` exactly as they are. In vim: go to the `pids_limit: 256` line, then
`:set paste`, `o`, paste, `Esc`, `:wq`. Indent with spaces.

```yaml
  lottonz-llm:
    image: ghcr.io/ggml-org/llama.cpp:server-b13849
    container_name: lottonz-llm
    restart: unless-stopped
    command: >
      -m /models/lottonz-q4_k_m.gguf --alias lottonz
      --host 0.0.0.0 --port 8081
      -c 4096 -np 1 -t 3 --jinja --no-webui --cache-reuse 256
    environment:
      LLAMA_API_KEY: ${LLM_API_KEY:?set LLM_API_KEY in .env}
    volumes: [ "./models:/models:ro" ]
    networks: [edge]
    read_only: true
    tmpfs: [ /tmp ]
    cap_drop: [ ALL ]
    security_opt: [ "no-new-privileges:true" ]
    mem_limit: 3g
    cpus: 3
    pids_limit: 256
    healthcheck:   # the image's own check looks at port 8080; this server listens on 8081
      test: [ "CMD", "curl", "-fsS", "http://localhost:8081/health" ]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 60s
```

`server-b13849` is a llama.cpp build checked on 1 Jan 2027 (linux/amd64). Keep a fixed tag, never
`:latest`. `cpus: 3` and `-t 3` leave one of the ProDesk's four cores for every other app.

Then the settings, in the stack's existing `.env`:

```bash
vim .env
```

`G` goes to the last line, `o` opens a new one. Paste these, `Esc`, `:wq`:

```bash
LLM_URL=http://lottonz-llm:8081/v1
LLM_MODEL=lottonz
LLM_API_KEY=
LLM_MODEL_VERSION=qwen3-1.7b-v1
ASK_ENABLED=false
ASK_PER_IP_DAILY=20
ASK_GLOBAL_DAILY=1500
ASK_WARM_HOURS=1-6
```

Keep `ASK_ENABLED=false` until step 7. `ASK_WARM_HOURS` is the container's clock (UTC unless you set `TZ`).
Bump `LLM_MODEL_VERSION` whenever a new GGUF replaces this one, so cached answers retire. Then fill in
the key without it showing on screen, and keep the file private:

```bash
sed -i "s/^LLM_API_KEY=$/LLM_API_KEY=$(openssl rand -hex 32)/" .env && chmod 600 .env
```

**Check:** `docker compose config --quiet && echo OK` prints `OK`, and
`docker compose config | grep -cE 'LLAMA_API_KEY: "?[0-9a-f]{64}'` prints `1` (the key reached the model service; an empty key makes `config` stop with `set LLM_API_KEY in .env`).
**Undo:** step 2's undo.

## 4. Start it

```bash
docker compose pull lottonz-llm lottonz-api
docker compose up -d lottonz-llm lottonz-api    # recreates the API with the new .env
```

**Check:**

```bash
docker compose ps                                   # lottonz-llm and lottonz-api Up (healthy) after about a minute
docker compose logs --tail 20 lottonz-llm           # ends with the server listening on port 8081
docker compose exec lottonz-api python -c "import urllib.request; print(urllib.request.urlopen('http://lottonz-llm:8081/health', timeout=10).read())"
docker compose exec lottonz-api grep -c LLM_API_KEY /app/api/services/ask.py   # 1: the image sends the key
systemctl cat lottonz-pull.service | grep ExecStart    # the update timer names lottonz-api only
```

The `/health` line should print `b'{"status":"ok"}'` (it needs no key), and the timer's `ExecStart` lines should name only `lottonz-api`, so it never restarts the model. While the model loads it fails with 503: wait a minute and run it again. If the `grep -c` prints `0`, the API image is older than the key support: wait for the next pull (up to 15 minutes), then rerun step 4.

**Undo:** `docker compose stop lottonz-llm`, then step 2's undo.

## 5. Check who can use the model (#34)

On `edge` the model has no published port and no tunnel hostname, so nothing outside the box reaches
it. Containers on `edge` can reach its port, which is why it needs the key. It also has an internet
route like the other stacks; llama-server makes no outbound calls.

```bash
cd "$STACK"
KEY=$(grep '^LLM_API_KEY=' .env | cut -d= -f2)
ASK='{"messages":[{"role":"user","content":"hi"}],"max_tokens":1}'
docker run --rm --network edge curlimages/curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -d "$ASK" http://lottonz-llm:8081/v1/chat/completions
docker run --rm --network edge curlimages/curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -H "Authorization: Bearer $KEY" -d "$ASK" http://lottonz-llm:8081/v1/chat/completions
docker port lottonz-llm
docker port lottonz-api
```

**Check:**
- The first `curl` (no key) prints `401`. The second (with the key) prints `200`. (`/health` answers without a key by design; it doesn't run the model.)
- Both `docker port` lines print nothing: no host port is published.
- The tunnel config has no hostname for the model: `grep -n lottonz-llm ~/stacks/edge/cloudflared/config.yml` prints nothing.

**Undo:** nothing to undo. If the first `curl` prints `200`, the key isn't set: run `docker compose stop lottonz-llm` and check step 3.

## 6. Measure speed and score on the box (#35)

One request, to read the speed:

```bash
docker compose exec -T lottonz-api python - <<'PY'
import json, urllib.request
import os
body = {"messages": [{"role": "user", "content": "latest draw?"}], "max_tokens": 40}
req = urllib.request.Request("http://lottonz-llm:8081/v1/chat/completions", json.dumps(body).encode(),
                             {"Content-Type": "application/json", "Authorization": "Bearer " + os.environ["LLM_API_KEY"]})
print(json.load(urllib.request.urlopen(req, timeout=300))["timings"])
PY
```

Note `prompt_per_second` and `predicted_per_second`.

Then the full scorer. On the CPU it can take about an hour, so run it inside `tmux` to survive a dropped SSH.
The pull timer recreates the API container when a new image is out, which would kill the run, so pause it first:

```bash
sudo systemctl stop lottonz-pull.timer
while systemctl is-active -q lottonz-pull.service; do sleep 5; done   # let a pull that already started finish
tmux new -s eval
STACK=~/stacks/lottonz; cd "$STACK"     # tmux starts a fresh shell
docker compose exec -w /tmp lottonz-api sh -c "python -m api.build_dataset /tmp/eval && python -m api.eval_ask /tmp/eval/eval.jsonl"
```

Leave with `Ctrl-b d`, come back with `tmux attach -t eval`. When it finishes:

```bash
sudo systemctl start lottonz-pull.timer
```

**Check:** the last line says `PASS` and `latency p50` is under 20 s. That latency line is the bar
that counts. Copy the printed lines into `training/RESULTS.md` in your repo checkout on the PC.
**Undo:** `sudo systemctl start lottonz-pull.timer` if it is still stopped; the scorer writes only inside the container's `/tmp`.

## 7. Switch it on

```bash
vim .env                      # change ASK_ENABLED=false to ASK_ENABLED=true, then :wq
docker compose up -d lottonz-api
```

**Check:** `https://<api host>/ask?q=latest%20draw` returns JSON with an `answer`.
**Undo:** set `ASK_ENABLED=false` again and `docker compose up -d lottonz-api`. The stats pages keep
working and cached answers keep being served.

## 8. Edge cache (#37)

Cloudflare Cache Rule: the API hostname and path starts with `/ask`, eligible for cache, edge TTL
from the `Cache-Control` header. Leave `/predict/*` uncached.
**Check:** a repeat request shows `cf-cache-status: HIT`. **Undo:** turn the rule off.

## 9. Monitor (#39)

Uptime Kuma keyword monitor on `/ask?q=latest%20draw` expecting `answer`.
**Check:** the monitor goes green. **Undo:** pause or delete the monitor.

## 10. Frontend (#40)

Set `VITE_ASK_ENABLED=true` in Vercel and redeploy.
**Check:** the ask box shows on the site. **Undo:** remove the variable and redeploy.

## 11. Copy the compose change into the homelab repo

The homelab repo keeps a copy of every stack's compose file (`.env` never goes there). Refresh it as
`docs/stacks-in-repo.md` in that repo says, so a rebuild of the box gets `lottonz-llm` too.

## Rollback at any point

```bash
cd "$STACK" && cp docker-compose.yml.bak-llm docker-compose.yml && cp .env.bak-llm .env && docker compose up -d --remove-orphans
```
