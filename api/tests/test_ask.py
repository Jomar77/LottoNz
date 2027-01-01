"""The ask loop with a scripted stand-in for the model server."""

import json
from types import SimpleNamespace as NS

from api.services import ask as ask_mod
from api.services.ask_tools import number_stats


class FakeClient:
    """Returns scripted messages in order and records what it was sent."""

    def __init__(self, *messages):
        self._messages = list(messages)
        self.sent = []
        self.chat = NS(completions=NS(create=self._create))

    def _create(self, **kwargs):
        self.sent.append(json.loads(json.dumps(kwargs["messages"], default=str)))
        if not self._messages:
            raise AssertionError("model called more often than scripted")
        msg = self._messages.pop(0)
        if isinstance(msg, Exception):
            raise msg
        return NS(choices=[NS(message=msg)])


def _text(content):
    return NS(content=content, tool_calls=None)


def _call(name, args):
    call = NS(id="c1", function=NS(name=name, arguments=json.dumps(args)))
    msg = NS(content="", tool_calls=[call])
    msg.model_dump = lambda exclude_none=True: {
        "role": "assistant", "content": "",
        "tool_calls": [{"id": "c1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
    return msg


def test_calls_the_tool_and_passes_its_result_back():
    client = FakeClient(_call("number_stats", {"number": 7, "date_from": "2020-01-01"}), _text("7 was drawn often."))
    assert ask_mod.ask("how often has 7 come up since 2020?", client=client) == "7 was drawn often."
    tool_msg = client.sent[1][-1]
    assert tool_msg["role"] == "tool"
    assert json.loads(tool_msg["content"]) == number_stats(7, date_from="2020-01-01")


def test_ask_with_data_returns_the_last_tool_result():
    client = FakeClient(_call("number_stats", {"number": 99}), _call("number_stats", {"number": 7}), _text("7 came up."))
    answer, data = ask_mod.ask_with_data("how often has 7 come up?", client=client)
    assert answer == "7 came up."
    assert data == {"tool": "number_stats", "result": number_stats(7)}


def test_ask_with_data_drops_numbers_when_the_last_tool_failed():
    client = FakeClient(_call("number_stats", {"number": 7}), _call("number_stats", {"number": 99}), _text("Numbers run 1 to 40."))
    assert ask_mod.ask_with_data("how often has 99 come up?", client=client) == ("Numbers run 1 to 40.", None)


def test_ask_with_data_is_none_without_a_tool_or_on_failure():
    assert ask_mod.ask_with_data("will 7 win?", client=FakeClient(_text("Draws are random."))) == ("Draws are random.", None)
    assert ask_mod.ask_with_data("latest?", client=FakeClient(ConnectionError("x"))) == (ask_mod.FALLBACK, None)


def test_plain_answer_needs_no_tool():
    client = FakeClient(_text("  Draws are random, so I can't predict that.  "))
    assert ask_mod.ask("what will win saturday?", client=client) == "Draws are random, so I can't predict that."
    assert len(client.sent) == 1


def test_unknown_tool_and_bad_arguments_become_errors():
    assert ask_mod.run_tool("nope", "{}") == {"error": "unknown tool"}
    assert ask_mod.run_tool("number_stats", "{not json")["error"].startswith("bad arguments")
    assert ask_mod.run_tool("number_stats", '{"wrong": 1}')["error"].startswith("bad arguments")


def test_server_failure_returns_fallback():
    client = FakeClient(ConnectionError("refused"))
    assert ask_mod.ask("latest draw?", client=client) == ask_mod.FALLBACK


def test_gives_up_after_max_steps():
    calls = [_call("latest_draws", {"n": 1}) for _ in range(3)]
    assert ask_mod.ask("latest draw?", client=FakeClient(*calls), max_steps=3) == ask_mod.FALLBACK


def test_empty_answer_returns_fallback():
    assert ask_mod.ask("hi", client=FakeClient(_text(None))) == ask_mod.FALLBACK
    assert ask_mod.ask("hi", client=FakeClient(_text("   "))) == ask_mod.FALLBACK


def test_client_sends_the_llm_api_key_from_the_environment(monkeypatch):
    """The model shares the edge network with other stacks, so llama-server needs a key and the API must send it."""
    from api.services import ask
    monkeypatch.setenv("LLM_API_KEY", "k-test")
    ask.get_client.cache_clear()
    try:
        assert ask.get_client().api_key == "k-test"
    finally:
        ask.get_client.cache_clear()
