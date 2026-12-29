"""Score the assistant on eval.jsonl.

Usage: python -m api.eval_ask eval/eval.jsonl   (server from LLM_URL / LLM_MODEL)
       python -m api.eval_ask eval/freeform.txt  (prints answers to read by hand)

Bars to ship: tool choice >= 95%, arguments >= 90%, faithful numbers >= 98%,
refusals 100%, median latency under 20 s on the ProDesk. Failures are written
to eval_failures.jsonl for the next round of training data.
"""

import json
import os
import re
import statistics
import sys
import time
from pathlib import Path

from api.services.ask import FALLBACK, MODEL, SYSTEM, get_client
from api.services.ask_tools import TOOL_SCHEMAS, TOOLS

INTS = re.compile(r"\d+")
ALWAYS_ALLOWED = {"6", "40", "10"}   # rules of the game the model may state without a tool
BARS = {"tool": 0.95, "args": 0.90, "faithful": 0.98, "refusal": 1.0}


def scoring_client():
    """The app's client with a longer wait (EVAL_TIMEOUT, default 300 s): a slow first reply while the
    model loads shouldn't end the run, and latency is scored on its own."""
    return get_client().with_options(timeout=float(os.environ.get("EVAL_TIMEOUT", 300)))


def run(question: str, client) -> tuple[list, list, str, float]:
    """Ask once, recording every tool call. Returns (calls, results, answer, seconds)."""
    msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": question}]
    calls, results, start = [], [], time.perf_counter()
    for _ in range(3):
        msg = client.chat.completions.create(
            model=MODEL, messages=msgs, tools=TOOL_SCHEMAS, temperature=0, max_tokens=300,
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
        ).choices[0].message
        if not msg.tool_calls:
            return calls, results, msg.content or "", time.perf_counter() - start
        msgs.append(msg.model_dump(exclude_none=True))
        for call in msg.tool_calls:
            try:
                args = json.loads(call.function.arguments or "{}")
                res = TOOLS[call.function.name](**args)
            except Exception as exc:  # bad JSON, unknown tool, bad args all count as failures
                args, res = {}, {"error": type(exc).__name__}
            calls.append((call.function.name, args))
            results.append(res)
            msgs.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(res)})
    return calls, results, FALLBACK, time.perf_counter() - start


def norm(args: dict) -> dict:
    return {k: sorted(v) if isinstance(v, list) else v for k, v in args.items()}


def judge(question: str, want: dict, calls: list, results: list, answer: str) -> dict:
    """Score one answer: right tool, right arguments, and no invented numbers."""
    first = calls[0] if calls else (None, {})
    tool_ok = first[0] == want["tool"]
    args_ok = tool_ok and (want["tool"] is None or norm(first[1]) == norm(want["args"]))
    allowed = set(INTS.findall(question + json.dumps(results))) | ALWAYS_ALLOWED
    faithful = set(INTS.findall(answer)) <= allowed
    return {"tool": tool_ok, "args": args_ok, "faithful": faithful}


def evaluate(rows: list[dict], client) -> tuple[dict, list[dict]]:
    """Score every row. Returns (summary, failures)."""
    score = {"tool": 0, "args": 0, "faithful": 0, "refusal": 0}
    refusals, latencies, failures = 0, [], []
    for row in rows:
        question = next(m["content"] for m in row["messages"] if m["role"] == "user")
        want = row["expect"]
        calls, results, answer, secs = run(question, client)
        latencies.append(secs)
        j = judge(question, want, calls, results, answer)
        for k in ("tool", "args", "faithful"):
            score[k] += j[k]
        if want["tool"] is None:
            refusals += 1
            score["refusal"] += j["tool"] and j["faithful"]
        if not all(j.values()):
            failures.append({"q": question, "want": want, "got": calls, "answer": answer})
    n = max(len(rows), 1)
    summary = {
        "tool": score["tool"] / n,
        "args": score["args"] / n,
        "faithful": score["faithful"] / n,
        "refusal": score["refusal"] / refusals if refusals else 1.0,
        "refusal_cases": refusals,
        "latency_p50": statistics.median(latencies) if latencies else 0.0,
        "latency_p95": statistics.quantiles(latencies, n=20)[-1] if len(latencies) > 1 else (latencies or [0.0])[0],
    }
    summary["passes"] = all(summary[k] >= bar for k, bar in BARS.items())
    return summary, failures


def freeform(path: str, client) -> list[str]:
    """Ask each line of a text file (# for comments) and print the tools used and the answer."""
    lines = Path(path).read_text(encoding="utf-8").splitlines()
    answers = []
    for q in (l.strip() for l in lines):
        if not q or q.startswith("#"):
            continue
        calls, _, answer, secs = run(q, client)
        tools = ", ".join(f"{name}({json.dumps(args)})" for name, args in calls) or "no tool"
        print(f"Q: {q}\n   tools: {tools}   {secs:.1f}s\n   A: {answer}\n")
        answers.append(answer)
    return answers


def main(path: str, client=None, failures_path: str = "eval_failures.jsonl") -> dict:
    rows = [json.loads(line) for line in open(path, encoding="utf-8")]
    summary, failures = evaluate(rows, client or scoring_client())
    print(f"tool choice   {summary['tool']:.1%}  (bar {BARS['tool']:.0%})")
    print(f"arguments     {summary['args']:.1%}  (bar {BARS['args']:.0%})")
    print(f"faithful nums {summary['faithful']:.1%}  (bar {BARS['faithful']:.0%})")
    print(f"refusals      {summary['refusal']:.1%}  ({summary['refusal_cases']} cases, bar 100%)")
    print(f"latency p50   {summary['latency_p50']:.1f}s   p95 {summary['latency_p95']:.1f}s")
    print("PASS" if summary["passes"] else "FAIL")
    with open(Path(failures_path), "w", encoding="utf-8") as fh:
        for f in failures:
            fh.write(json.dumps(f) + "\n")
    return summary


if __name__ == "__main__":
    if sys.argv[1].endswith(".txt"):
        freeform(sys.argv[1], scoring_client())
    else:
        main(sys.argv[1])
