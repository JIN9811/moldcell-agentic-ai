"""Exercise sorting connections and native tool forwarding with a loopback provider."""

import asyncio
import io
import json
import os
import secrets
import sys
import threading
from contextlib import asynccontextmanager, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import AsyncMock, patch
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lab"))

import workcell
import qwen_cell as q
from bridge import local_stream, validate_endpoint
from team import sorting_target


@asynccontextmanager
async def simulator():
    yield AsyncMock(return_value={"phase": "READY"})


async def order(**settings):
    request = AsyncMock(side_effect=[{"local": True, "clients": 1}, {"id": "job"}])
    with (
        patch.object(workcell, "start_server", AsyncMock()),
        patch.object(workcell, "tools", simulator),
        patch.object(workcell, "request", request),
        redirect_stdout(io.StringIO()) as log,
    ):
        cell = workcell.Cell()
        await cell.connect(**settings)
        assert await cell.chat("Read the jigs.", wait=False) == "job"
        payload = request.await_args.args[1]
        if settings.get("api_key"):
            assert settings["api_key"] not in log.getvalue()
        return payload


class Provider(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.received = (self.path, self.headers.get("Authorization"), data)
        response = dict(
            id="check",
            created=1,
            model=data["model"],
            choices=[dict(message=dict(content="Done"), finish_reason="stop")],
        )
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(response).encode())


async def check():
    key = secrets.token_hex()
    with ThreadingHTTPServer(("127.0.0.1", 0), Provider) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        root = f"http://127.0.0.1:{server.server_port}/v1"
        try:
            for token in (key, None):
                data = await order(base_url=root + "/", model="sample", api_key=token)
                base, model = sorting_target(data["mode"], data)
                assert (base, model) == (root, "sample")
                with local_stream(
                    base, model, upstream_key=data["key"], vllm=False
                ) as (api, secret):
                    assert secret != key
                    req = Request(
                        api + "/chat/completions",
                        headers={"Authorization": "Bearer " + secret},
                        data=json.dumps(
                            {
                                "messages": [{"role": "user", "content": "Test"}],
                                "tools": [
                                    {"type": "function", "function": {"name": "read"}}
                                ],
                            }
                        ).encode(),
                    )
                    with urlopen(req, timeout=5) as events:
                        assert b"[DONE]" in events.read()
                path, auth, body = server.received
                assert path == "/v1/chat/completions"
                assert auth == ("Bearer " + token if token else None)
                assert body["model"] == "sample" and "chat_template_kwargs" not in body
                assert body["tools"][0]["function"]["name"] == "read"
                assert key not in json.dumps(body)
        finally:
            server.shutdown()
    with patch.dict(os.environ, MOLDCELL_LOCAL_API=root, MOLDCELL_MODEL="original"):
        default = await order()
        assert sorting_target(default["mode"], default) == (root, "original")
        assert sorting_target("external", {"key": key}) == (q.API, q.MODEL)
        changed = await order(base_url=root, model="override")
        assert sorting_target(changed["mode"], changed) == (root, "override")
        assert sorting_target("local", {}) == (root, "original")
    with patch.dict(os.environ, MOLDCELL_LOCAL_API=""):
        server_only = await order(base_url="", model="original")
        assert server_only["mode"] == "local" and "base_url" not in server_only
    for invalid in (
        root + "/chat/completions",
        root + "?key=" + key,
        "http://user:" + key + "@localhost",
        "",
    ):
        try:
            validate_endpoint(invalid, "test")
        except ValueError as error:
            assert key not in str(error)
        else:
            raise AssertionError("Invalid endpoint accepted")
    print("PASS custom endpoint, model, bearer, keyless, default and legacy routing")


if __name__ == "__main__":
    asyncio.run(check())
