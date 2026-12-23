"""Qwen Code ↔ OpenRouter Gemma 4 ↔ MoldCell MCP. Import run_mas from a local Jupyter kernel."""

import json
import os
import shutil
import subprocess
import tempfile
from urllib.request import urlopen

MODEL = "google/gemma-4-31b-it:free"
API = "https://openrouter.ai/api/v1"
URL = "http://127.0.0.1:" + os.getenv("MOLDCELL_PORT", "8765")
ROLES = {
    "Inspection": ["launch_simulator", "start_injection", "inspect_product"],
    "Routing": ["pick_product", "place_product"],
    "Process": ["get_process_params", "get_defect_rules"],
}


def agent(role, task, key, *, names=None, instructions=None, api=None, model=None):
    custom = names is not None
    names = names or ROLES[role]
    config = {
        "mcpServers": {
            "cell": {"httpUrl": URL + "/mcp", "trust": True, "includeTools": names}
        }
    }
    instructions = instructions or (
        f"You handle {role} in the simulated MoldCell. Use the specified native tools exactly once in order, "
        "waiting for each result. Stop on error. Summarize the evidence in English."
    )
    cmd = [
        "qwen",
        "--bare",
        "--auth-type",
        "openai",
        "--openai-base-url",
        api or API,
        "--model",
        model or MODEL,
        "--mcp-config",
        json.dumps(config),
        "--core-tools=none",
        "--exclude-tools=read_file,edit,notebook_edit,run_shell_command,get_goal,update_goal",
        "--chat-recording=false",
        "--telemetry=false",
        "--output-format",
        "json",
        "--max-session-turns",
        "9",
        "--max-tool-calls",
        "8",
        "--system-prompt",
        instructions,
    ]
    with tempfile.TemporaryDirectory() as home:
        env = {
            k: v
            for k, v in os.environ.items()
            if k in ("PATH", "LANG", "SYSTEMROOT", "TEMP", "TMP", "SSL_CERT_FILE")
        }
        env.update(
            HOME=home, USERPROFILE=home, OPENAI_API_KEY=key, NO_COLOR="1", CI="true"
        )
        proc = subprocess.run(
            cmd,
            cwd=home,
            input=task,
            capture_output=True,
            env=env,
            text=True,
            encoding="utf-8",
            timeout=170,
        )
    if proc.returncode:
        raise RuntimeError((proc.stderr or proc.stdout).replace(key, "[key]")[-850:])
    messages = json.loads(proc.stdout)
    calls, replies = [], {}
    for entry in messages:
        for block in entry.get("message", {}).get("content", []):
            if not isinstance(block, dict):
                continue
            if block.get("type") == "tool_use":
                calls.append(
                    (block["id"], block["name"].split("__")[-1], block["input"])
                )
            if block.get("type") == "tool_result":
                if block.get("is_error"):
                    raise RuntimeError(str(block["content"])[:400])
                replies[block["tool_use_id"]] = block["content"]
    if (
        (not custom and [c[1] for c in calls] != names)
        or not calls
        or any(c[0] not in replies or c[1] not in names for c in calls)
    ):
        raise RuntimeError(
            f"Incomplete calls for {role}. Received {[c[1] for c in calls]}."
        )
    result = next((x.get("result", "") for x in messages if x["type"] == "result"), "")
    if not custom:
        print(f"{role}  {' → '.join(names)}\n{result}", flush=True)
    return result, calls, replies


def read_state():
    # Independent read-back checks real browser state after the model has used its tools.
    import asyncio
    from mcp import ClientSession
    from mcp.client.streamable_http import streamablehttp_client
    from concurrent.futures import ThreadPoolExecutor

    async def check():
        async with streamablehttp_client(URL + "/mcp") as channels:
            async with ClientSession(*channels[:2]) as session:
                await session.initialize()
                r = await session.call_tool("get_cell_state", {})
                if r.isError:
                    raise RuntimeError(r.content[0].text)
                return r.structuredContent or json.loads(r.content[0].text)

    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(asyncio.run, check()).result()


def run_mas(api_key=None, *, on_checked=None):
    """Execute one real multi-agent cycle, using the current on-screen parameters."""
    key = api_key or os.getenv("OPENROUTER_API_KEY")
    if not key:
        raise ValueError(
            "Provide an OpenRouter key or set OPENROUTER_API_KEY."
        )
    if not shutil.which("qwen"):
        raise RuntimeError("Qwen Code is missing from PATH.")
    with urlopen(URL + "/health", timeout=3) as res:
        if not json.load(res)["moldcell"]:
            raise RuntimeError("Start the MoldCell server first.")
    report = {}
    report["Inspection"] = agent(
        "Inspection",
        "Call launch_simulator, start_injection and inspect_product in order and report the inspection result.",
        key,
    )[0]
    checked = read_state()
    if checked["phase"] != "CHECKED":
        raise RuntimeError(checked["phase"])
    review = checked["review"]
    if on_checked:
        on_checked(review)
    report["Routing"] = agent(
        "Routing",
        f"Inspection {review}. Call pick_product then place_product once with bin={review['bin']}. Report the final counts.",
        key,
    )[0]
    state = read_state()
    counts = list(checked["counts"])
    counts[["OK", "NG", "HOLD"].index(review["bin"])] += 1
    if (
        state["phase"] != "SORTED"
        or state["counts"] != counts
        or state["shots"] != checked["shots"]
    ):
        raise RuntimeError("Routing did not match the inspection.")
    if review["bin"] != "OK":
        report["Process"] = agent(
            "Process",
            f"Findings {review}. Read get_process_params and get_defect_rules. Recommend a single change without applying it.",
            key,
        )[0]
    return {"review": review, "counts": counts, "report": report}


if __name__ == "__main__":
    run_mas()
