"""Serve the lab and the virtual cell on loopback."""

import os, sys, time, atexit, subprocess, webbrowser, json
from pathlib import Path
from urllib.request import urlopen
from jupyterlab.labapp import LabApp
from jupyter_server.base.handlers import JupyterHandler
from tornado import web

HERE = Path(__file__).resolve().parent
os.chdir(HERE)
os.environ["PATH"] = os.path.dirname(sys.executable) + os.pathsep + os.environ["PATH"]
port = int(os.environ.setdefault("MOLDCELL_PORT", "8778"))
jport = int(os.getenv("MOLDCELL_LAB_PORT", "8899"))
cell = f"http://127.0.0.1:{port}"


def healthy():
    try:
        with urlopen(cell + "/health", timeout=0.65) as resp:
            if json.load(resp).get("workbench"):
                return True
            raise RuntimeError("Set MOLDCELL_PORT to an unused port.")
    except OSError:
        return False


if not healthy():
    child = subprocess.Popen(
        [sys.executable, str(HERE / "lab" / "server.py")],
        env={k: v for k, v in os.environ.items() if not k.endswith("_API_KEY")},
    )
    atexit.register(child.terminate)
    for _ in range(160):
        if healthy():
            break
        if child.poll() is not None:
            raise RuntimeError("Could not start the MCP server.")
        time.sleep(0.1)
    else:
        raise TimeoutError("MCP server timeout")


class Pair(JupyterHandler):
    @web.authenticated
    def get(self):
        if self.get_argument("token", None):
            self.redirect("/moldcell")
            return
        self.set_header("Cache-Control", "no-store")
        self.set_header("Content-Type", "text/html; charset=utf-8")
        self.finish(
            (HERE / "web" / "workbench.html")
            .read_text(encoding="utf-8")
            .replace("__CELL__", cell)

        )


server = LabApp.initialize_server(
    argv=[
        "--no-browser",
        "--ip=127.0.0.1",
        f"--port={jport}",
        "--ServerApp.port_retries=0",
        "--ServerApp.root_dir=" + str(HERE),
    ]
)
server.default_url = "/moldcell"
server.web_app.add_handlers(r".*$", [(r"/moldcell/?", Pair)])
if "--no-browser" not in sys.argv:
    server.open_browser = True
print(f"Workstation   http://127.0.0.1:{jport}/moldcell", flush=True)
server.start()
