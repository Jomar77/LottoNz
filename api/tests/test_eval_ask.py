"""The scorer must credit a correct model and catch invented numbers."""

import json
from types import SimpleNamespace as NS

from api import build_dataset as bd
from api import eval_ask


class ScriptedModel:
    """A stand-in server that answers each eval row the way the row expects.
    With lie=True it adds a number no tool returned."""

    def __init__(self, rows, lie=False):
        self.by_q = {next(m["content"] for m in r["messages"] if m["role"] == "user"): r for r in rows}
        self.lie = lie
        self.chat = NS(completions=NS(create=self._create))

    def _create(self, messages, **_):
        row = self.by_q[messages[1]["content"]]
        want = row["expect"]
        if want["tool"] is None or messages[-1]["role"] == "tool":
            text = row["messages"][-1]["content"] + (" Try 77." if self.lie else "")
            return NS(choices=[NS(message=NS(content=text, tool_calls=None))])
        call = NS(id="c1", function=NS(name=want["tool"], arguments=json.dumps(want["args"])))
        msg = NS(content="", tool_calls=[call])
        msg.model_dump = lambda exclude_none=True: {"role": "assistant", "content": "", "tool_calls": [
            {"id": "c1", "type": "function", "function": {"name": want["tool"], "arguments": json.dumps(want["args"])}}]}
        return NS(choices=[NS(message=msg)])


def _rows(tmp_path):
    bd.build(tmp_path, {"eval": 40})
    return [json.loads(l) for l in open(tmp_path / "eval.jsonl", encoding="utf-8")]


def test_a_correct_model_passes_every_bar(tmp_path):
    rows = _rows(tmp_path)
    summary, failures = eval_ask.evaluate(rows, ScriptedModel(rows))
    assert summary["tool"] == summary["args"] == summary["faithful"] == 1.0
    assert summary["passes"] and not failures


def test_invented_numbers_are_caught(tmp_path):
    rows = _rows(tmp_path)
    summary, failures = eval_ask.evaluate(rows, ScriptedModel(rows, lie=True))
    assert summary["faithful"] == 0.0
    assert not summary["passes"] and len(failures) == len(rows)


def test_wrong_tool_fails_tool_and_args():
    j = eval_ask.judge("latest draw?", {"tool": "latest_draws", "args": {"n": 1}},
                       [("top_numbers", {"n": 1})], [{}], "ok")
    assert j == {"tool": False, "args": False, "faithful": True}


def test_argument_list_order_is_ignored():
    want = {"tool": "combo_lookup", "args": {"numbers": [1, 2, 3, 4, 5, 6]}}
    j = eval_ask.judge("q", want, [("combo_lookup", {"numbers": [6, 5, 4, 3, 2, 1]})], [{}], "")
    assert j["args"] is True


def test_main_writes_failures_file(tmp_path):
    rows = _rows(tmp_path)
    out = tmp_path / "fails.jsonl"
    summary = eval_ask.main(str(tmp_path / "eval.jsonl"), client=ScriptedModel(rows, lie=True), failures_path=str(out))
    assert not summary["passes"]
    assert len(out.read_text().splitlines()) == len(rows)
