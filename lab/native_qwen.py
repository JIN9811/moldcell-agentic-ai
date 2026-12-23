"""A single Qwen Code CLI owns the agent loop. Observe its stream-json protocol."""

import asyncio
import json
import os
from pathlib import Path
import shutil
import tempfile

import qwen_cell as q

DIR = Path(__file__).resolve().parent / "agents"
ROOT = (DIR / "coordinator.md").read_text().strip()
PROFILES = {}
ACCESS = {
    "Coordinator": [
        "agent",
        "find_sources",
        "query_cycles",
        "get_jig_state",
        "clear_jigs",
        "dispatch_lot",
        "advance_lot",
        "update_sort_policy",
        "answer_operator",
    ]
}
for path in sorted(DIR.glob("*.md")):
    if path.stem == "coordinator":
        continue
    _, meta, prompt = path.read_text().split("---", 2)
    props = dict(s.split(": ", 1) for s in meta.splitlines() if ": " in s)
    role = props["name"].capitalize()
    PROFILES[role] = prompt.strip()
    ACCESS[role] = [s.removeprefix("mcp__cell__") for s in json.loads(props["tools"])]
PREFIX = "mcp__cell__"


def project(body, ledger, delegate_context=None):
    """Restrict the application's own model context. Neither pick a role nor synthesize calls."""
    messages = body["messages"]
    system = messages[0]["content"]
    role = next((r for r, p in PROFILES.items() if system.startswith(p)), None)
    if system.startswith(ROOT):
        role = "Coordinator"
    if not role:
        raise ValueError("Unknown Qwen session")
    allowed = ACCESS[role]
    exposed = []
    for tool in body.get("tools", []):
        f = tool["function"]
        name = f["name"].removeprefix(PREFIX)
        if name not in allowed:
            continue
        if name == "agent":
            # Advertise only the named foreground delegates in this project.
            f["description"] = "Assign work to one specialist. Wait for its response."
            f["parameters"] = dict(
                type="object",
                properties={
                    "subagent_type": dict(
                        type="string", enum=[r.lower() for r in PROFILES]
                    ),
                    "description": dict(
                        type="string", description="Brief reason for delegation"
                    ),
                    "prompt": dict(
                        type="string",
                        description="Specific assignment with necessary evidence",
                    ),
                },
                required=["subagent_type", "description", "prompt"],
                additionalProperties=False,
            )
        exposed.append(tool)
    body["tools"] = exposed
    if not exposed:
        raise ValueError("No authorized tools in the Qwen session")
    # Do not send the ephemeral CLI folder listing, bundled skill descriptions, or local paths.
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, list):
            msg["content"] = "\n".join(
                x.get("text", "")
                for x in content
                if not x.get("text", "").startswith("<system-reminder>")
            )
    messages[0]["content"] = system.split("--- Context from: .qwen/output-language.md")[
        0
    ].strip()
    if role == "Coordinator":
        record = ledger()
        messages[-1]["content"] = (
            (messages[-1].get("content") or "")
            + "\nLive cell record (current, overrides earlier status): "
            + json.dumps(record, ensure_ascii=False, separators=(",", ":"))
        )
        if (
            record.get("pending_instructions")
            and record.get("phase") == "SORTED"
            and record["sorted"] < record["requested"]
        ):
            # Deliver a real mid-lot operator message as user input, outside the tool result.
            messages.append(
                dict(
                    role="user",
                    content=(
                        "New operator messages at this part boundary. If a message revises routing, "
                        "use update_sort_policy with that pending_id before advancing. Leave questions "
                        "and separate jobs queued. Continue the existing lot.\n"
                        + json.dumps(record["pending_instructions"], ensure_ascii=False)
                    ),
                )
            )
    elif delegate_context and (evidence := delegate_context(role)):
        # Keep the measured values stable across all calls of this child session.
        messages[0]["content"] += (
            "\nCell handoff for this assignment. Use these recorded values if a summary differs.\n"
            + json.dumps(evidence, ensure_ascii=False, separators=(",", ":"))
        )
    return body


async def execute(team, text, base, key):
    with tempfile.TemporaryDirectory(prefix="moldcell-") as home:
        folder = Path(home) / ".qwen"
        (folder / "agents").mkdir(parents=True)
        for role in PROFILES:
            shutil.copy2(DIR / (role.lower() + ".md"), folder / "agents")
        (folder / "settings.json").write_text(
            json.dumps(
                {
                    "tools": {"toolSearch": {"enabled": False}},
                    "agents": {"defaultBackground": False},
                    "memory": {
                        "enableManagedAutoMemory": False,
                        "enableManagedAutoDream": False,
                    },
                }
            )
        )
        cfg = {
            "mcpServers": {
                "cell": {
                    "httpUrl": q.URL + "/mcp",
                    "trust": True,
                    "timeout": 3600000,
                    "headers": {"X-MoldCell-Run": team.run_id},
                    "includeTools": sorted(
                        {t for group in ACCESS.values() for t in group if t != "agent"}
                    ),
                }
            }
        }
        cmd = [
            "qwen",
            "--approval-mode",
            "default",
            "--allowed-tools=agent",
            "--auth-type",
            "openai",
            "--openai-base-url",
            base,
            "--model",
            team.model,
            "--mcp-config",
            json.dumps(cfg),
            "--core-tools=agent",
            "--exclude-tools=skill,send_message,enter_worktree,exit_worktree,task_stop,list_agents,record_artifact,report_findings,read_file,edit,notebook_edit,run_shell_command,get_goal,update_goal",
            "--chat-recording=false",
            "--telemetry=false",
            "--output-format",
            "stream-json",
            "--max-session-turns",
            "55",
            "--max-tool-calls",
            "100",
            "--max-subagent-depth",
            "1",
            "--system-prompt",
            ROOT,
        ]
        env = {
            k: v
            for k, v in os.environ.items()
            if k in ("PATH", "LANG", "SYSTEMROOT", "TEMP", "TMP", "SSL_CERT_FILE")
        }
        env.update(
            HOME=home, USERPROFILE=home, OPENAI_API_KEY=key, CI="true", NO_COLOR="1"
        )
        with tempfile.TemporaryFile() as err:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                cwd=home,
                env=env,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=err,
                limit=2**21,
            )
            try:
                proc.stdin.write(text.encode())
                await proc.stdin.drain()
                proc.stdin.close()
                result = None
                team.native_budget = team.active_time() + 900
                async with asyncio.timeout(
                    900 if team.play.is_set() else None
                ) as deadline:
                    team.native_deadline = deadline
                    async for line in proc.stdout:
                        await team.play.wait()
                        data = json.loads(line)
                        if data.get("type") == "result":
                            result = data
                        else:
                            team.observe(data)
                    await proc.wait()
                if proc.returncode or not result or result.get("is_error"):
                    err.seek(0)
                    detail = err.read().decode(errors="replace")[-500:] or str(
                        (result or {}).get("result", "Qwen session ended early")
                    )
                    raise RuntimeError(
                        detail.replace(key, "[key]").replace(team.run_id, "[run]")
                    )
                return result.get("result", "")
            finally:
                team.native_deadline = None
                if proc.returncode is None:
                    proc.kill()
                    await proc.wait()
