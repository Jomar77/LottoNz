"""Tool-calling loop for the "Ask the draws" assistant.

Talks to any OpenAI-compatible chat server (Ollama on a laptop, llama.cpp's
llama-server on the ProDesk). Every number in an answer must come from a
tool in ask_tools; the model only picks the tool and phrases the result.
"""

import json
import os
from functools import lru_cache

from api.services.ask_tools import TOOL_SCHEMAS, TOOLS

LLM_URL = os.environ.get("LLM_URL", "http://lottonz-llm:8081/v1")
MODEL = os.environ.get("LLM_MODEL", "lottonz")

SYSTEM = """You answer questions about past NZ Lotto draws for LottoNz.
Use a tool for every number you state, and never state a number a tool did not return.
NZ Lotto draws are independent and random. Never predict, rank or recommend numbers for a future draw;
if asked, say so in one sentence and offer a question about past draws instead.
Answer in at most three short sentences, in NZ English."""

FALLBACK = "Sorry, I couldn't answer that. Try asking about one number, a date range or the latest draw."


@lru_cache(maxsize=1)
def get_client():
    """The shared OpenAI-compatible client, built on first use."""
    from openai import OpenAI

    # llama-server checks this when started with an API key; unset means no key.
    return OpenAI(base_url=LLM_URL, api_key=os.environ.get("LLM_API_KEY") or "none", timeout=60)


def run_tool(name: str, arguments: str | None) -> dict:
    """Call one tool with the model's JSON arguments; errors become results."""
    fn = TOOLS.get(name)
    if fn is None:
        return {"error": "unknown tool"}
    try:
        return fn(**json.loads(arguments or "{}"))
    except (TypeError, ValueError) as exc:
        return {"error": f"bad arguments: {type(exc).__name__}"}


def ask_with_data(question: str, max_steps: int = 3, client=None) -> tuple[str, dict | None]:
    """Answer one question, calling tools as the model asks. Returns the answer
    and the last tool result without an error ({"tool", "result"}), so the page
    can show the numbers behind the sentence. Never raises for a model or
    server failure: returns (FALLBACK, None) instead."""
    client = client or get_client()
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": question}]
    data = None
    try:
        for _ in range(max_steps):
            reply = client.chat.completions.create(
                model=MODEL, messages=messages, tools=TOOL_SCHEMAS, temperature=0.2, max_tokens=300,
                extra_body={"chat_template_kwargs": {"enable_thinking": False}},  # Qwen: no hidden reasoning
            )
            msg = reply.choices[0].message
            if not msg.tool_calls:
                text = (msg.content or "").strip()
                return (text, data) if text else (FALLBACK, None)
            messages.append(msg.model_dump(exclude_none=True))
            for call in msg.tool_calls:
                result = run_tool(call.function.name, call.function.arguments)
                if "error" not in result:
                    data = {"tool": call.function.name, "result": result}
                messages.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(result)})
    except Exception:  # connection refused, timeout, malformed reply: the caller shows FALLBACK
        return FALLBACK, None
    return FALLBACK, None


def ask(question: str, max_steps: int = 3, client=None) -> str:
    """The answer text alone (eval and scripts)."""
    return ask_with_data(question, max_steps, client)[0]
