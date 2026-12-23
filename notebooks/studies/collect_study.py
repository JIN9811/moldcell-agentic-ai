"""Record one matched experiment per goal and controller. Start with an isolated cell."""

import asyncio, json, sys
from pathlib import Path

if __name__ == "__main__" and not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "lab"))

from workcell import Cell
from experiment import GOALS
from moldcell_lab import health


async def main(path):
    if health()["tabs"] != 1:
        raise RuntimeError("Connect one dedicated tab to the batch server.")
    cell = Cell()
    await cell.connect()
    records = []
    for i, study in enumerate(("linked", "fixed", "masked", "informed")):
        for goal in list(GOALS) if i % 2 else list(reversed(GOALS)):
            await cell.reset()
            result = await cell.compare(goal, study)
            print(study, goal, result["result"], result.get("dispatch"), flush=True)
            assert len(result["rows"]) == 2 and result["rows"][0]["findings"] == [
                "SHORT",
                "FLASH",
            ]
            records.append(result)
            path.with_suffix(".part").write_text(
                json.dumps(records, ensure_ascii=False)
            )
    path.with_suffix(".part").replace(path)


if __name__ == "__main__":
    asyncio.run(
        main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("replication-study.json"))
    )
