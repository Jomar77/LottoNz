# Serving the model next to the API

| Flag | Why |
|---|---|
| `-np 1` | One generation slot: a 4-core CPU can't do two at useful speed |
| `-t 3` | Leaves one core for everything else on the box |
| `-c 4096` | Enough for the system prompt, tools and a short exchange; keeps RAM small |
| `--jinja` | Uses the chat template inside the GGUF, which tool calling needs |
| `--cache-reuse 256` | Reuses the processed system prompt and tools between requests |
| `--no-webui` | No built-in chat page to expose by accident |

## Steps

1. **Copy the model** (#33). `sha256sum lottonz-q4_k_m.gguf` on the training side, copy it to
   `models/` in the stack folder, and check the hash matches on the server.
2. **Add the services** from `compose.example.yml` (#33), with `ASK_ENABLED: "false"`.
3. **Check isolation** (#34). From a throwaway container on `data-lottonz`: no internet, no LAN,
   no tailnet. Confirm the host firewall rules cover the new subnet.
4. **Measure speed** (#35). From inside `lottonz-api`, post one chat request to
   `http://lottonz-llm:8081/v1/chat/completions` and read `timings` (`prompt_per_second`,
   `predicted_per_second`). Then run `python -m api.eval_ask eval/eval.jsonl` from inside
   `lottonz-api`; that latency line is the one that counts (median under 20 s).
5. **Switch on.** Set `ASK_ENABLED: "true"` and `docker compose up -d lottonz-api`.
6. **Edge cache** (#37). Cloudflare Cache Rule: the API hostname and path starts with `/ask`,
   eligible for cache, edge TTL from the `Cache-Control` header. Leave `/predict/*` uncached.
   A repeat request should show `cf-cache-status: HIT`.
7. **Monitor** (#39). Uptime Kuma keyword monitor on `/ask?q=latest%20draw` expecting `answer`.
8. **Frontend** (#40). Set `VITE_ASK_ENABLED=true` in Vercel and redeploy.

**Rollback:** set `ASK_ENABLED: "false"` and `docker compose up -d lottonz-api`. The stats pages keep
working and cached answers keep being served.

The API's rate limiter keys on `CF-Connecting-IP`. That is safe only while the API has no published
host port: `docker compose port lottonz-api 8080` should print nothing.
