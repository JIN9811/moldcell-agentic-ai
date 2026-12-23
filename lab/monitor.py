"""Loopback orchestration. The UI and the notebook submit jobs to the same experiment."""

import asyncio, json, secrets, time, re, unicodedata
from pathlib import Path
from starlette.responses import JSONResponse, FileResponse
from starlette.routing import Route

HERE = Path(__file__).resolve().parents[1]


def transport_command(text):
    """Reserve only standalone operator controls. Leave sorting and questions to Qwen."""
    if not isinstance(text, str):
        return None
    phrase = unicodedata.normalize("NFKC", text).lower().strip().strip("!.").strip()
    phrase = re.sub(r"\s+", " ", phrase)
    if re.fullmatch(
        r"(?:please )?(?:pause|halt|stop)(?: (?:the )?(?:inspection|robot|cell|sorting|run|line|lot|process))?(?: now| please)?",
        phrase,
    ):
        return "pause"
    if re.fullmatch(
        r"(?:please )?(?:resume|continue|unpause)(?: (?:the )?(?:inspection|robot|cell|sorting|run|line|lot|process))?(?: now| please)?",
        phrase,
    ):
        return "resume"
    if phrase in {"end lot", "end the lot", "finish this part and stop"}:
        return "end"
    phrase = phrase.replace(" ", "")
    prefix = r"(?:\uc9c0\uae08|\uc989\uc2dc|\uc77c\ub2e8|\uc7a0\uc2dc|\uc7a0\uae50|\ubc14\ub85c|\uc880|\uac80\uc0ac|\uac80\uc0ac\ub97c|\ub85c\ubd07|\ub85c\ubd07\uc744|\ubd84\ub958|\uc18c\ud305|\uc791\uc5c5|\uacf5\uc815|\uc2e4\ud589|\ub77c\uc778|\uc9c4\ud589|\uc0dd\uc0b0|\uc0ac\ucd9c|\ub2e4|\uc804\uccb4|\ubaa8\ub450)*"
    suffix = r"(?:\ud574|\ud574\uc918|\ud574\uc8fc\ub77c|\ud574\uc8fc\uc138\uc694|\ud574\ubd10|\uc918|\uc8fc\uc138\uc694|\ub77c|\uc2dc\ucf1c|\uc2dc\ucf1c\uc918|\ud574\ub77c|\uc694|\ubd10)?"
    if re.fullmatch(
        prefix
        + r"(?:\uba48\ucdb0|\uba48\ucd94\uae30|\uba48\ucd94\uc790|\uba48\ucdb0\uc918|\uc815\uc9c0|\uc911\uc9c0|\uc911\ub2e8|\uc77c\uc2dc\uc911\uc9c0|\uc77c\uc2dc\uc815\uc9c0|\uc77c\uc2dc\uc911\ub2e8|\uc2a4\ud1b1|\uc2a4\ud0d1|\uadf8\ub9cc)"
        + suffix,
        phrase,
    ):
        return "pause"
    if re.fullmatch(
        prefix
        + r"(?:\uc7ac\uac1c|\uacc4\uc18d|\uacc4\uc18d\uc9c4\ud589|\ub2e4\uc2dc\uc9c4\ud589|\uc774\uc5b4\uc11c\uc9c4\ud589|\ub2e4\uc2dc\uc2dc\uc791|\ub2e4\uc2dc\uc2e4\ud589|\uc7ac\uc2dc\uc791|\uc77c\uc2dc\uc815\uc9c0\ud574\uc81c|\ub2e4\uc2dc\uac00|\uc774\uc5b4\uc11c|\ub2e4\uc2dc\uac80\uc0ac)"
        + suffix,
        phrase,
    ):
        return "resume"
    if phrase in {
        "\ud604\uc7ac\ubd80\ud488\uae4c\uc9c0\ub9cc",
        "\uc774\ubc88\ubd80\ud488\uae4c\uc9c0\ub9cc",
        "\ud604\uc7ac\ubd80\ud488\uae4c\uc9c0\ub9cc\ud558\uace0\uba48\ucdb0",
        "\ub85c\ud2b8\uc885\ub8cc",
        "\uc791\uc5c5\uc885\ub8cc",
    }:
        return "end"
    return None


def resume_shift(path):
    """Consume an explicit, local status export for an idle service restart."""
    if not path.is_file():
        return None
    try:
        saved = json.loads(path.read_text())
    except (ValueError, OSError):
        return None
    if (
        not isinstance(saved, dict)
        or saved.get("running")
        or saved.get("case") != "TEAM"
        or not saved.get("rows")
        or (saved.get("sorting") or {}).get("phase") != "SORTED"
    ):
        return None
    path.unlink()
    return saved


def endpoints(url, rpc, clients):
    state = {
        "version": 0,
        "running": False,
        "id": "",
        "events": [],
        "rows": [],
        "role": "",
        "message": "",
    }
    job = None
    team = None
    checkpoint = resume_shift(HERE / ".shift-restart.json")
    if checkpoint:
        from team import ACCESS

        state.update(checkpoint)
        state["sorting"]["access"] = ACCESS
        state["version"] += 1

    def publish(**updates):
        state.update(**updates)
        state["version"] += 1

    def render(e):
        publish(
            sorting=e.snapshot() if hasattr(e, "snapshot") else None,
            sessions=e.sessions,
            dispatch=e.dispatch,
            role=e.role,
            message=e.message,
            events=e.events,
            rows=e.rows,
            elapsed=round(time.monotonic() - e.started, 2) if e.started else 0,
        )

    async def run(case, policy, mode, key, study, goal):
        from experiment import Experiment, cause

        e = Experiment(mode, key, update=render)
        try:
            await e.trial(case, policy, study=study, goal=goal)
            publish(result=e.final)
        except Exception as exc:
            text = cause(exc)
            if key:
                text = text.replace(key, "[redacted]")
            publish(error=text[:320], message="Run interrupted")
        finally:
            publish(running=False)

    async def run_team(e):
        from experiment import cause

        key = e.key
        try:
            await e.run_turn()
            publish(result=e.final)
        except Exception as exc:
            msg = cause(exc)
            if key:
                msg = msg.replace(key, "[redacted]")
            publish(error=msg[:320], message="Run interrupted")
        finally:
            e.key = None
            publish(running=False)

    async def info(req):
        from experiment import local_available, CASES, GOALS
        from team import ACCESS

        return JSONResponse(
            {
                "goals": GOALS,
                "access": ACCESS,
                "local": await asyncio.to_thread(local_available),
                "cases": CASES,
                "clients": len(clients),
            }
        )

    async def status(req):
        if req.query_params.get("v") == str(state["version"]):
            return JSONResponse({"version": state["version"]})
        return JSONResponse(
            {**state, "restore_shift": checkpoint is not None},
            headers={"Cache-Control": "no-store"},
        )

    async def command(req):
        nonlocal job, team, checkpoint
        from experiment import CASES

        if (
            req.headers.get("origin", url) != url
            or req.headers.get("x-moldcell") != "1"
        ):
            return JSONResponse(
                {"error": "Expected a local control request."}, status_code=403
            )
        data = await req.json()
        chat = data.get("chat")
        action = (
            "pause"
            if data.get("pause")
            else "resume"
            if data.get("resume")
            else "end"
            if data.get("stop")
            else transport_command(chat)
        )
        if job and not job.done() and state.get("sorting") and team is not None:
            if action:
                if isinstance(chat, str) and chat.strip():
                    team.post("Operator", chat.strip())
                try:
                    if action == "end":
                        team.stopping = True
                        team.post(
                            "Harness", "Finishing the current part before stopping."
                        )
                    await team.pause_control(rpc, action == "pause")
                except RuntimeError as exc:
                    return JSONResponse({"error": str(exc)}, status_code=409)
                return JSONResponse(
                    {
                        "id": state["id"],
                        "paused": not team.play.is_set(),
                        "control": action,
                    }
                )
            if isinstance(data.get("chat"), str) and data["chat"].strip():
                if "base_url" in data or "model" in data:
                    from team import sorting_target

                    try:
                        target = sorting_target(data.get("mode", "local"), data)
                    except ValueError as exc:
                        return JSONResponse({"error": str(exc)}, status_code=400)
                    if (
                        target != (team.base_url, team.model)
                        or data.get("key") != team.key
                    ):
                        return JSONResponse(
                            {
                                "error": "The current lot uses a different model connection. Submit the new order when it finishes."
                            },
                            status_code=409,
                        )
                team.enqueue(data["chat"].strip())
                return JSONResponse({"id": state["id"]})
        if job and not job.done():
            return JSONResponse({"error": "A run is in progress."}, status_code=409)
        if action:
            return JSONResponse({"error": "No active lot to control."}, status_code=409)
        if not clients:
            return JSONResponse({"error": "No connected cell."}, status_code=409)
        if data.get("owner") and (data.get("chat") or data.get("reset")):
            for socket in list(clients):
                if socket.query_params.get("owner") == data["owner"]:
                    clients[socket] = clients.pop(socket)
                    break
        if isinstance(data.get("chat"), str) and data["chat"].strip():
            from team import Team, sorting_target

            mode = data.get("mode", "local")
            try:
                base, model = sorting_target(mode, data)
            except ValueError as exc:
                return JSONResponse({"error": str(exc)}, status_code=400)
            owner = next(reversed(clients)).query_params.get("owner")
            if (
                not team
                or team.mode != mode
                or not state.get("sorting")
                or owner != getattr(team, "owner", None)
            ):
                team = Team(mode, data.get("key"), render)
                team.owner = owner
                if checkpoint and checkpoint["mode"] == mode:
                    team.resume(checkpoint, await rpc("get_cell_state"))
                checkpoint = None
            team.stopping = False
            team.base_url, team.model = base, model
            team.key = data.get("key")
            rid = secrets.token_hex(4)
            publish(
                id=rid,
                case="TEAM",
                study=None,
                goal=None,
                mode=mode,
                policy="agent",
                running=True,
                started=time.time(),
                error="",
                result="",
            )
            team.enqueue(data["chat"].strip())
            job = asyncio.create_task(run_team(team))
            return JSONResponse({"id": rid})
        if data.get("reset"):
            checkpoint = team = None
            publish(sorting=None, case=None)
            await rpc("reset_cell")
            publish(
                study=None,
                goal=None,
                sessions=[],
                dispatch=None,
                running=False,
                id="",
                role="",
                message="",
                events=[],
                rows=[],
                error="",
                result="",
                elapsed=0,
            )
            return JSONResponse(state)
        case, policy, mode = (data.get(k) for k in ["case", "policy", "mode"])
        if (
            case not in [*CASES, "CURRENT", "FIVE"]
            or policy not in ["single", "repeat", "fixed", "agent"]
            or mode not in ["local", "rules", "external"]
        ):
            return JSONResponse(
                {"error": "Invalid run specification."}, status_code=400
            )
        from experiment import STUDIES, GOALS

        study, goal = data.get("study"), data.get("goal")
        if study and (
            study not in STUDIES
            or goal not in GOALS
            or case != "D05"
            or policy != "agent"
            or ((study in ("linked", "masked")) != (mode != "rules"))
        ):
            return JSONResponse(
                {"error": "Invalid decision experiment."}, status_code=400
            )
        checkpoint = team = None
        publish(sorting=None)
        rid = secrets.token_hex(4)
        publish(
            study=study,
            goal=goal,
            sessions=[],
            dispatch=None,
            id=rid,
            running=True,
            case=case,
            policy=policy,
            mode=mode,
            started=time.time(),
            elapsed=0,
            role="Setup",
            message="Connecting",
            events=[],
            rows=[],
            error="",
            result="",
        )
        job = asyncio.create_task(run(case, policy, mode, data.get("key"), study, goal))
        return JSONResponse({"id": rid})

    async def results(req):
        name = {"pairs": "matched.json", "protocol": "protocol.json"}.get(
            req.path_params["name"]
        )
        archive = HERE / "notebooks" / "studies"
        if not name or not (archive / name).exists():
            return JSONResponse({"error": "No saved evaluation."}, status_code=404)
        return FileResponse(archive / name, media_type="application/json")

    return [
        Route("/api/config", info),
        Route("/api/run", command, methods=["POST"]),
        Route("/api/status", status),
        Route("/api/data/{name}", results),
    ]
