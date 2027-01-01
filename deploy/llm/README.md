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

The target below is your STACK path relative to your home folder.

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

## 2. Back up the compose file

```bash
cd "$STACK" && cp docker-compose.yml docker-compose.yml.bak-llm
```

**Check:** `ls docker-compose.yml*` shows both files. **Undo** for every later step starts here:

```bash
cd "$STACK" && cp docker-compose.yml.bak-llm docker-compose.yml && docker compose up -d --remove-orphans
```

## 3. Add the model service and its network (#33)

Open the file and add the parts from [`compose.example.yml`](compose.example.yml):

```bash
vim docker-compose.yml
```

1. Under `services:`, paste the whole `lottonz-llm:` block. In vim: `:set paste`, then `i`, paste, `Esc`.
2. In the existing `lottonz-api:` service, add `data-lottonz` to its `networks:` list and the
   `LLM_*` and `ASK_*` lines to its `environment:`. Keep `ASK_ENABLED: "false"` for now.
   If `lottonz-api` has no `networks:` key yet, it is on `default`: write `networks: [default, data-lottonz]`
   (or the network cloudflared uses, such as `edge`), or the API drops off the tunnel.
3. Under the top-level `networks:`, add the network with the subnet the firewall plan reserves for it (#33):

   ```yaml
     data-lottonz:
       internal: true
       ipam: { config: [{ subnet: 172.31.3.0/24 }] }
   ```

   Check nothing else uses that range first:
   `docker network inspect $(docker network ls -q) -f '{{.Name}} {{range .IPAM.Config}}{{.Subnet}}{{end}}' | grep -F 172.31.3.0/24`
   must print nothing. If the file has no top-level `networks:` key yet, add one at column 0.
4. Save and quit: `Esc`, then `:wq`.

The canonical compose file lives in the homelab repo (see `deploy/api/README.md`): copy this change back there too, or a later redeploy drops `lottonz-llm`.

In the pasted `image:` line, replace `server-bXXXX` with `server-b13849` (a llama.cpp build checked on
1 Jan 2027, linux/amd64). Keep a fixed tag, never `:latest`.

**Check:** `docker compose config --quiet && echo OK` prints `OK`. An error names the line: fix it
in vim (indent with spaces, not tabs). **Undo:** step 2's undo.

## 4. Start it

```bash
docker compose pull lottonz-llm
docker compose up -d lottonz-llm lottonz-api
```

**Check:**

```bash
docker compose ps                                   # lottonz-llm and lottonz-api Up (api healthy)
docker compose logs --tail 20 lottonz-llm           # ends with the server listening on port 8081
docker compose exec lottonz-api python -c "import urllib.request; print(urllib.request.urlopen('http://lottonz-llm:8081/health', timeout=10).read())"
```

The last line should print `b'{"status":"ok"}'`. While the model loads it fails with 503: wait a minute and run it again.

**Undo:** `docker compose stop lottonz-llm`, then step 2's undo.

## 5. Check the model is cut off (#34)

The model's network must reach nothing but `lottonz-api`: not the internet, the LAN, the tailnet or
the box itself.

```bash
NET=$(docker network ls --format '{{.Name}}' | grep -x '.*_data-lottonz' | head -1); echo "$NET"
GW=$(docker network inspect "$NET" -f '{{range .IPAM.Config}}{{.Gateway}}{{end}}'); echo "${GW:-no gateway found}"
probe() { docker run --rm --network "$NET" curlimages/curl -sv -m 5 "$1" 2>&1 \
          | grep -iE 'unreachable|refused|resolve host|timed out|HTTP/0.9|^< HTTP' | head -1; }
probe https://example.com                                          # internet
probe http://$(ip route | awk '/default/ {print $3; exit}')        # LAN router
probe http://$(tailscale ip -4)                                    # tailnet (this box's 100.x address)
probe http://$GW:22                                                # the box itself
docker compose port lottonz-api 8080
```

**Check:**
- Each `probe` **passes** when it prints `Network is unreachable`, `Could not resolve host` or `timed out`.
- It **fails** when it prints `Connection refused` (the packet got through; on the `$GW:22` probe it can also mean a firewall `reject` rule, so check the rule type there), `Received HTTP/0.9` (an SSH banner) or a `< HTTP` line. If it prints anything else, or nothing, or `GW` says `no gateway found`, stop and look before going on.
- `docker compose port` passes when it prints an error or `:0`, and fails when it prints a host and port such as `0.0.0.0:8080`. The rate limiter trusts `CF-Connecting-IP`, which is safe only while the API has no published port.
- `echo $GW` shows `172.31.3.1`, and the host firewall covers the subnet: `sudo systemctl cat homelab-fw.service` and `sudo nft list ruleset | grep -F 172.31.3.0/24` (or `sudo iptables -S | grep -F 172.31.3.0/24`) show its rules. If no rule names it, add one the same way as for the other stack subnets before going on.

**Undo:** nothing to undo. If any check fails, run `docker compose stop lottonz-llm` and stop here.

## 6. Measure speed and score on the box (#35)

One request, to read the speed:

```bash
docker compose exec -T lottonz-api python - <<'PY'
import json, urllib.request
body = {"messages": [{"role": "user", "content": "latest draw?"}], "max_tokens": 40}
req = urllib.request.Request("http://lottonz-llm:8081/v1/chat/completions", json.dumps(body).encode(),
                             {"Content-Type": "application/json"})
print(json.load(urllib.request.urlopen(req, timeout=300))["timings"])
PY
```

Note `prompt_per_second` and `predicted_per_second`.

Then the full scorer. On the CPU it can take about an hour, so run it inside `tmux` to survive a dropped SSH:

The pull timer recreates the API container when a new image is out, which would kill the run, so pause it first:

```bash
sudo systemctl stop lottonz-pull.timer
tmux new -s eval
STACK=~/stacks/lottonz; cd "$STACK"     # tmux starts a fresh shell
docker compose exec -w /tmp lottonz-api sh -c "python -m api.build_dataset /tmp/eval && python -m api.eval_ask /tmp/eval/eval.jsonl"
```

Leave with `Ctrl-b d`, come back with `tmux attach -t eval`. When it finishes:

```bash
sudo systemctl start lottonz-pull.timer
```

**Check:** the last line says `PASS` and `latency p50` is under 20 s. That latency line is the bar
that counts. Copy the printed lines into `training/RESULTS.md` in your repo checkout on the PC. If it says `Read-only file system`, the
API service has `read_only: true`: add `tmpfs: [/tmp]` to `lottonz-api` in vim, `docker compose up -d lottonz-api`, and run it again.
**Undo:** `sudo systemctl start lottonz-pull.timer` if it is still stopped; the scorer writes only inside the container's `/tmp`.

## 7. Switch it on

```bash
vim docker-compose.yml        # set ASK_ENABLED: "true" under lottonz-api, then :wq
docker compose up -d lottonz-api
```

**Check:** `https://<api host>/ask?q=latest%20draw` returns JSON with an `answer`.
**Undo:** set `ASK_ENABLED: "false"` again and `docker compose up -d lottonz-api`. The stats pages keep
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

## Rollback at any point

```bash
cd "$STACK" && cp docker-compose.yml.bak-llm docker-compose.yml && docker compose up -d --remove-orphans
```

When a new GGUF replaces this one, bump `LLM_MODEL_VERSION` so cached answers from the old model retire.
