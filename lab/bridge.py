"""Translate OpenAI-compatible native function calls to the SSE consumed by Qwen Code."""

import re, json, threading, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import contextmanager
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlsplit


def validate_endpoint(base, model):
    if not isinstance(base, str) or not base.strip():
        raise ValueError(
            "Set BASE_URL in the first cell or configure MOLDCELL_LOCAL_API."
        )
    base = base.strip().rstrip("/")
    try:
        url = urlsplit(base)
        port = url.port
    except ValueError:
        raise ValueError("Check the hostname and port in BASE_URL.") from None
    if (
        url.scheme not in ("http", "https")
        or not url.hostname
        or port == 0
        or url.username is not None
        or url.query
        or url.fragment
        or any(c.isspace() for c in base)
    ):
        raise ValueError(
            "Use an HTTP(S) base URL without credentials, query or fragment."
        )
    if url.path.endswith("/chat/completions"):
        raise ValueError(
            "Remove /chat/completions from BASE_URL. The adapter appends it."
        )
    if not isinstance(model, str) or not model.strip() or model.strip().startswith("-"):
        raise ValueError("Set MODEL to the endpoint's model ID.")
    return base, model.strip()


@contextmanager
def local_stream(
    base, model, debug=False, *, project=None, upstream_key=None, vllm=None
):
    secret = uuid.uuid4().hex
    if vllm is None:
        vllm = not upstream_key

    class Bridge(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            if (
                self.path != "/v1/chat/completions"
                or self.headers.get("Authorization") != "Bearer " + secret
            ):
                self.send_error(403)
                return
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if project:
                body = project(body)
            if debug:
                print("Qwen", list(body), body.get("max_tokens"), flush=True)
            payload = {
                k: body[k] for k in ("messages", "tools", "tool_choice") if body.get(k)
            }
            payload.update(
                model=model,
                temperature=0,
                max_tokens=400,
                stream=False,
            )
            if vllm:
                payload["chat_template_kwargs"] = {"enable_thinking": False}
            headers = {"Content-Type": "application/json"}
            if upstream_key:
                headers["Authorization"] = "Bearer " + upstream_key
            req = Request(
                base.rstrip("/") + "/chat/completions",
                data=json.dumps(payload).encode(),
                headers=headers,
            )
            try:
                with urlopen(req, timeout=105 if project else 50) as r:
                    reply = json.load(r)
                choice = reply["choices"][0]
                msg = choice["message"]
                delta = {"role": "assistant"}
                if msg.get("content") and not msg.get("tool_calls"):
                    delta["content"] = re.sub(
                        r"<\|channel>.*?<channel\|>", "", msg["content"], flags=re.S
                    ).strip()
                if msg.get("tool_calls"):
                    delta["tool_calls"] = [
                        dict(call, index=i) for i, call in enumerate(msg["tool_calls"])
                    ]
                if debug:
                    print(delta, flush=True)
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                for d, why in ((delta, None), ({}, choice["finish_reason"])):
                    chunk = {k: reply[k] for k in ["id", "created", "model"]}
                    chunk.update(
                        object="chat.completion.chunk",
                        choices=[dict(index=0, delta=d, finish_reason=why)],
                    )
                    if why:
                        chunk["usage"] = reply.get("usage")
                    self.wfile.write(("data: " + json.dumps(chunk) + "\n\n").encode())
                self.wfile.write(b"data: [DONE]\n\n")
            except HTTPError as ex:
                if debug:
                    print(ex.read()[:400])
                self.send_error(400, "Model endpoint HTTP " + str(ex.code))
            except Exception as ex:
                self.send_error(400, type(ex).__name__)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Bridge)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/v1", secret
    finally:
        server.shutdown()
        server.server_close()
