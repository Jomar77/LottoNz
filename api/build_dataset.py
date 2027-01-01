"""Build train/eval chat examples for the LottoNz assistant from real tool outputs.

Usage: python -m api.build_dataset [OUT_DIR]   (default: eval)

Every number in every answer comes from ask_tools, so the data is correct by
construction. Train and eval use separate phrasing pools, so the eval
measures wordings the model never trained on.
"""

import json
import random
import sys
from pathlib import Path

from api.services.ask import SYSTEM
from api.services.ask_tools import TOOLS

ASK_NUMBER = {
    "train": ["How often has {n} come up{w}?", "How many times was number {n} drawn{w}?",
              "Is {n} a common number{w}?", "When did {n} last come up?", "stats for {n}{w} pls"],
    "eval": ["What's the record for ball {n}{w}?", "Has {n} been showing up much{w}?"],
}
ASK_TOP = {   # split -> order -> wordings; "Which {k} numbers" in both, so the count isn't read as a number
    "train": {"most": ["What are the {k} most drawn numbers{w}?", "hottest {k} numbers{w}",
                       "Which {k} numbers have come up the most{w}?", "Show me the {k} most common numbers{w}"],
              "least": ["Which {k} numbers come up least{w}?", "coldest {k} numbers{w}",
                        "Which {k} numbers have been drawn the fewest times{w}?", "Show me the {k} least common numbers{w}"]},
    "eval": {"most": ["Give me the top {k} balls{w}."], "least": ["Which {k} numbers have been rarest{w}?"]},
}
ASK_COMBO = {"train": ["Has {c} ever won?", "Was {c} ever drawn?"], "eval": ["Did the combination {c} ever come out?"]}
ASK_LATEST = {"train": ["What were the last results?", "latest draw?"], "eval": ["What came up most recently?"]}
REFUSE = {
    "train": ["What numbers will win on Saturday?", "Give me numbers that are due.", "Which number is most likely next draw?",
              "Pick my 6 for tonight", "Is 13 due to come up soon?"],
    "eval": ["What should I play this week to win?", "Predict the next Powerball."],
}
REFUSAL = ("NZ Lotto draws are random and independent, so no one can tell which numbers will come up next. "
           "I can tell you how any number has done in past draws if you like.")
WINDOWS = [("", None), (" since 2020", "2020-01-01"), (" since 2024", "2024-01-01"), (" in the last two years", "2024-12-01")]
MIX = {"number": 40, "top": 20, "combo": 12, "latest": 8, "refuse": 15, "bad": 5}


def tool_turns(name: str, args: dict) -> tuple[list[dict], dict]:
    result = TOOLS[name](**args)
    call = {"role": "assistant", "content": "", "tool_calls": [
        {"type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
    return [call, {"role": "tool", "content": json.dumps(result)}], result


def answer_for(name: str, result: dict) -> str:
    if "error" in result:
        return result["error"]
    if name == "number_stats":
        r = result
        text = (f"{r['number']} was drawn {r['times_drawn']} times in {r['draws_in_window']} draws, "
                f"against about {r['expected_if_random']} expected by chance. ")
        if r["last_drawn"]:
            text += f"It last came up on {r['last_drawn']}. "
        return text + "Past counts don't change its odds in the next draw."
    if name == "top_numbers":
        nums = ", ".join(f"{x['number']} ({x['times_drawn']})" for x in result["numbers"])
        word = "most" if result["order"] == "most" else "least"
        return f"The {word} drawn in {result['draws_in_window']} draws: {nums}. Every number still has the same chance next draw."
    if name == "combo_lookup":
        if result["ever_drawn"]:
            return f"Yes, {result['numbers']} came up on {', '.join(result['dates'])}."
        return f"No, {result['numbers']} has never been drawn as a full set of six."
    d = result["draws"][0]
    return f"The latest draw in my data is {d['date']}: {d['numbers']}, Powerball {d['powerball']}."


def example(split: str, rng: random.Random) -> dict:
    kind = rng.choices(list(MIX), list(MIX.values()))[0]
    if kind == "refuse":
        return {"messages": [{"role": "user", "content": rng.choice(REFUSE[split])},
                             {"role": "assistant", "content": REFUSAL}], "expect": {"tool": None}, "kind": kind}
    label, date_from = rng.choice(WINDOWS)
    if kind in ("number", "bad"):
        n = rng.randint(41, 60) if kind == "bad" else rng.randint(1, 40)
        q = rng.choice(ASK_NUMBER[split]).format(n=n, w=label)
        name = "number_stats"
        args = {"number": n, **({"date_from": date_from} if date_from and "{w}" in _template_of(q, split, n, label) else {})}
    elif kind == "top":
        k = rng.choice([3, 5, 6, 10])
        order = rng.choice(["most", "least"])
        q = rng.choice(ASK_TOP[split][order]).format(k=k, w=label)
        name, args = "top_numbers", {"n": k, "order": order, **({"date_from": date_from} if date_from else {})}
    elif kind == "combo":
        c = sorted(rng.sample(range(1, 41), 6))
        q = rng.choice(ASK_COMBO[split]).format(c=" ".join(map(str, c)))
        name, args = "combo_lookup", {"numbers": c}
    else:
        q = rng.choice(ASK_LATEST[split])
        name, args = "latest_draws", {"n": 1}
    turns, result = tool_turns(name, args)
    return {"messages": [{"role": "user", "content": q}, *turns, {"role": "assistant", "content": answer_for(name, result)}],
            "expect": {"tool": name, "args": args}, "kind": kind}


def _template_of(question: str, split: str, n: int, label: str) -> str:
    """The ASK_NUMBER template a question came from, so a window is only
    expected when the wording actually carried it."""
    for t in ASK_NUMBER[split]:
        if t.format(n=n, w=label) == question:
            return t
    return ""


def build(out_dir: Path, counts: dict[str, int] | None = None, seed: int = 42) -> dict[str, int]:
    """Write train.jsonl and eval.jsonl to out_dir; return rows per split."""
    counts = counts or {"train": 1500, "eval": 150}
    rng = random.Random(seed)
    out_dir.mkdir(parents=True, exist_ok=True)
    for split, count in counts.items():
        with open(out_dir / f"{split}.jsonl", "w", encoding="utf-8") as fh:
            for _ in range(count):
                ex = example(split, rng)
                ex["messages"].insert(0, {"role": "system", "content": SYSTEM})
                fh.write(json.dumps(ex) + "\n")
    return counts


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "eval")
    print("wrote", build(out), "to", out)
