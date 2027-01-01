#!/usr/bin/env python3
"""Stands in for lottonz-llm (an OpenAI-compatible server) so /ask can be driven end to end.

Only the model is faked: it picks a tool from the question's wording, then reads the tool's
real result back in a sentence. Tools, cache, budget and the page are the real thing.
A question containing "model down" gets a 503, like a model server that is failing.
Usage: llm_stub.py <port>       (launch.sh runs it inside the API container)
"""
import json
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DELAY = 0.4  # seconds per step, so the page's "Looking it up" state is observable


def pick_tool(q: str) -> tuple[str, dict] | None:
    q = q.lower()
    since = re.search(r"since (\d{4})", q)
    window = {"date_from": f"{since[1]}-01-01"} if since else {}
    if "latest draw" in q:
        return "latest_draws", {"n": 1}
    if m := re.search(r"how often has (\d+)", q):
        return "number_stats", {"number": int(m[1]), **window}
    if m := re.search(r"(\d+) (least|most) drawn", q):
        return "top_numbers", {"n": int(m[1]), "order": m[2], **window}
    if "ever drawn" in q:
        return "combo_lookup", {"numbers": [int(n) for n in re.findall(r"\d+", q)]}
    return None


def reply(messages: list[dict]) -> dict:
    last = messages[-1]
    if last["role"] == "tool":
        return {"role": "assistant", "content": f"[stub model] The data says: {last['content'][:160]}"}
    if (tool := pick_tool(last["content"])) is None:
        return {"role": "assistant", "content": "[stub model] Draws are random, so I can't predict one. Ask about past draws."}
    name, args = tool
    call = {"id": "call_1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}
    return {"role": "assistant", "content": None, "tool_calls": [call]}


class Handler(BaseHTTPRequestHandler):
    def send(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        self.send(200, {"status": "ok", "stub": "verify-lottonz"})

    def do_POST(self) -> None:
        req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        time.sleep(DELAY)
        if "model down" in req["messages"][1]["content"].lower():
            return self.send(503, {"error": {"message": "stub: model down"}})
        msg = reply(req["messages"])
        finish = "tool_calls" if msg.get("tool_calls") else "stop"
        self.send(200, {"id": "stub", "object": "chat.completion", "created": 0, "model": req["model"],
                        "choices": [{"index": 0, "message": msg, "finish_reason": finish}]})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
