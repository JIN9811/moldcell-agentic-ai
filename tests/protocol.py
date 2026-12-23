import sys, json, threading, pathlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "lab"))
import qwen_cell as qc


class Mock(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.headers.get("Authorization") == "Bearer offline-test-000"
        names = [t["function"]["name"] for t in body["tools"]]
        order = next(
            v
            for v in qc.ROLES.values()
            if sorted("mcp__cell__" + i for i in v) == sorted(names)
        )
        n = len([m for m in body["messages"] if m["role"] == "tool"])
        print("native tools", names, "completed", n, flush=True)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        if n < len(order):
            name = order[n]
            delta = {
                "role": "assistant",
                "tool_calls": [
                    {
                        "index": 0,
                        "id": "call_" + str(n),
                        "type": "function",
                        "function": {
                            "name": "mcp__cell__" + name,
                            "arguments": '{"bin":"HOLD"}'
                            if name == "place_product"
                            else "{}",
                        },
                    }
                ],
            }
            reason = "tool_calls"
        else:
            delta = {"role": "assistant", "content": "local protocol test"}
            reason = "stop"
        for part, why in [(delta, None), ({}, reason)]:
            data = {
                "id": "chatcmpl-tutorial",
                "model": body["model"],
                "object": "chat.completion.chunk",
                "created": 1770000000,
                "choices": [{"index": 0, "delta": part, "finish_reason": why}],
            }
            self.wfile.write(("data: " + json.dumps(data) + "\n\n").encode())
        self.wfile.write(b"data: [DONE]\n\n")


server = ThreadingHTTPServer(("127.0.0.1", 0), Mock)
threading.Thread(target=server.serve_forever, daemon=True).start()
qc.API = f"http://127.0.0.1:{server.server_port}/api/v1"
try:
    state = qc.read_state()
    assert (
        state["params"] == dict(pressure=90, pack=36, speed=80, temp=240)
        and state["phase"] == "SORTED"
    ), "Run tests/native.py first"
    result = qc.run_mas("offline-test-000")
    assert result["review"]["bin"] == "HOLD" and list(result["report"]) == [
        "Inspection",
        "Routing",
        "Process",
    ]
    print("PASS", result["counts"])
finally:
    server.shutdown()
