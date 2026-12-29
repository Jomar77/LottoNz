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


def test_freeform_questions_print_tools_and_answer(tmp_path, capsys):
    """#28: hand-written questions are shown with the tools used, for reading by hand."""

    class OneTool:
        def __init__(self):
            self.chat = NS(completions=NS(create=self._create))

        def _create(self, messages, **_):
            if messages[-1]["role"] == "tool":
                return NS(choices=[NS(message=NS(content="It came up 99 times.", tool_calls=None))])
            call = NS(id="c1", function=NS(name="number_stats", arguments=json.dumps({"number": 13})))
            msg = NS(content="", tool_calls=[call])
            msg.model_dump = lambda exclude_none=True: {"role": "assistant", "content": ""}
            return NS(choices=[NS(message=msg)])

    qs = tmp_path / "q.txt"
    qs.write_text("# a comment\nis 13 unlucky?\n\n", encoding="utf-8")
    answers = eval_ask.freeform(str(qs), OneTool())
    out = capsys.readouterr().out
    assert len(answers) == 1
    assert "is 13 unlucky?" in out and "number_stats" in out and "It came up 99 times." in out


def test_the_freeform_file_has_20_questions():
    from pathlib import Path

    lines = Path(__file__).resolve().parents[2].joinpath("eval", "freeform.txt").read_text(encoding="utf-8")
    assert len([l for l in lines.splitlines() if l.strip() and not l.startswith("#")]) == 20


def test_scoring_waits_longer_than_the_app(monkeypatch):
    """One slow first reply (model still loading) must not end the whole run; latency is scored separately."""
    seen = {}

    class Client:
        def with_options(self, timeout):
            seen["timeout"] = timeout
            return self

    monkeypatch.setattr(eval_ask, "get_client", lambda: Client())
    eval_ask.scoring_client()
    assert seen["timeout"] == 300
    monkeypatch.setenv("EVAL_TIMEOUT", "30")
    eval_ask.scoring_client()
    assert seen["timeout"] == 30
