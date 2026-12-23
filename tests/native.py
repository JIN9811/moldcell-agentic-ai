import asyncio, json, base64, os, time
from pathlib import Path
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client


async def test():
    async with streamablehttp_client(
        "http://127.0.0.1:" + os.getenv("MOLDCELL_PORT", "8765") + "/mcp"
    ) as channels:
        async with ClientSession(*channels[:2]) as session:
            await session.initialize()
            print([x.name for x in (await session.list_tools()).tools])

            async def run(name, **kwargs):
                t = time.time()
                r = await session.call_tool(name, kwargs)
                assert not r.isError, r.content
                if name == "capture_image":
                    raw = base64.b64decode(r.content[0].data)
                    assert raw[:2] == b"\xff\xd8"
                    print("image", len(raw), r.content[0].mimeType)
                    Path("test-wrist.jpg").write_bytes(raw)
                    return
                v = r.structuredContent or json.loads(r.content[0].text)
                print(name, round(time.time() - t, 2), v, flush=True)
                return v

            await run("launch_simulator")
            await run("reset_cell")
            await run("get_process_params")
            await run("get_defect_rules")
            for pressure, pack, bin, counts in [
                (88, 60, "NG", [0, 1, 0]),
                (120, 60, "OK", [1, 1, 0]),
                (90, 36, "HOLD", [1, 1, 1]),
            ]:
                await run("set_process_params", pressure=pressure, pack=pack)
                assert (await run("start_injection"))["phase"] == "ON_BELT"
                if bin == "NG":
                    await run("capture_image")
                assert (await run("inspect_product"))["review"]["bin"] == bin
                assert (await run("pick_product"))["phase"] == "HELD"
                assert (await run("place_product", bin=bin))["counts"] == counts
                assert (await run("get_cell_state"))["phase"] == "SORTED"
            print("PASS")


asyncio.run(test())
