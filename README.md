# MoldCell · Agentic sorting of injection-molded parts

**English** · [한국어](README.ko.md) · [Laboratory guide](docs/tutorial.md) · [실습 안내서](docs/tutorial.ko.md) · [Sources and attribution](docs/sources.md)

**When should an inspection agent ask for a second measurement?** Part 20 has 2,180 candidate flash pixels. An operator sets a cutoff of 2,000. With a review band of 250 pixels, the coordinator asks a verifier to remeasure the photograph. A stricter vote yields 1,981 pixels. Quality sends the part to **HOLD**. Narrow the band to 100 and the same photograph goes to **NG** in the paired archive.

[![Part 20 in the actual web workcell. The Harness panel shows the verifier, both measurements and the HOLD deposit.](docs/assets/workcell.png)](notebooks/traces/Part20.json)

*One live run of the public build. Select the image for its [native call record](notebooks/traces/Part20.json). The five-part experiments below are separate sessions.*

## Choose an experiment

| Question | Start here | Requirements |
|---|---|---|
| Can I reproduce the measurement and identify the parent of every tool call? | [Trace audit](notebooks/Trace_Audit.ipynb) · [한국어](notebooks/Trace_Audit.ko.ipynb) | Read saved results on GitHub or run locally without a model |
| Does the coordinator respond to a change in policy? | [Live sorting](notebooks/Sorting_Harness.ipynb) · [한국어](notebooks/Sorting_Harness.ko.ipynb) | Qwen Code, a tool-capable model, a WebGL 2 browser |
| Could a correct deposit hide a wrong decision? | [Two observed failures](docs/tutorial.md#failure-cases) | Archived instructions and receipts |
| What was measured on real parts? | [Inspection study](lab/inspection/README.md) · [Data provenance](docs/sources.md) | Separate image and production datasets |

## Reproduce the archived result

Use Python 3.13. The repository includes the detector, selected held-out frames, two complete sorting traces and a prebuilt browser application. No GPU, model weights or access token is needed for this check.

```bash
git clone https://github.com/JIN9811/moldcell-agentic-ai.git
cd moldcell-agentic-ai
python3.13 -m venv .venv
source .venv/bin/activate
python -m pip install -r lab-requirements.txt
python tests/delegation.py
python -m jupyter lab notebooks/Trace_Audit.ipynb
```

The test recomputes the image measurements, validates parent call IDs and allowed tools, and checks all ten simulated transfers. It fails if the reference traces have changed incompatibly. The notebook also evaluates a deterministic comparator and a 179 versus 180 pixel boundary case.

## Run the live cell

From the same environment, install Qwen Code with Node.js 22 and npm. Set the address and model ID to those of your own OpenAI-compatible service. The example assumes a local server that is already running.

```bash
npm install -g @qwen-code/qwen-code@0.29.9
export MOLDCELL_LOCAL_API="http://127.0.0.1:8000/v1"
export MOLDCELL_MODEL="gemma4:31b"
python launch.py
```

Open the [workbench](http://127.0.0.1:8899/moldcell?view=sorting) in the authenticated Jupyter session. Keep one simulator tab. Choose **JupyterLab** to see the notebook beside the cell. For a hosted model, skip both exports, set `BASE_URL`, `MODEL` and `API_KEY` in the first code cell and run it. Use `getpass` for a key. The next notebook order uses those settings. Browser chat starts new orders on the server's local model. External services receive prompts and tool results.

Try this first in the notebook after connecting. The command uses the same instruction as the screenshot.

```python
import json
order = json.loads((project / "notebooks/traces/Part20.json").read_text())["sessions"][0]["instruction"]
run = await cell.chat(order)
print(run["rows"][-1]["verification"], run["rows"][-1]["bin"])
```

Open **Harness → Verifier → verify_flash**. Compare the parent call and shot ID with **Quality → issue_ticket** and **Robot → seat_part**. The [guide](docs/tutorial.md) covers a five-part lot, a good-part control, policy changes and failure analysis. GitHub hosts the code and recorded results. Live inference and MCP run on the workstation.

## What makes the execution multi-agent?

A [Qwen Code coordinator](lab/agents/coordinator.md) chooses a native `agent` call, its role and assignment. Each delegated session sees a role-specific prompt, evidence and allowed tools. The roles share one underlying model. [Python](lab/team.py) supplies state, computes the review flag and checks deposit receipts. [OpenCV](lab/inspection/flash.py) measures the photograph. [MCP](lab/server.py) connects these operations to the browser.

| Evidence in the archive | 250 px band | 100 px band |
|---|---:|---:|
| Distinct input photographs per run | 5 | 5 |
| Parts sent to Verifier | 20 | None |
| Specialist delegations | 16 | 15 |
| Native calls including delegation | 47 | 45 |
| Deposits in OK / NG / HOLD | 0 / 1 / 4 | 0 / 2 / 3 |

[Wider band](notebooks/traces/Qwen_Sorting_250.json) · [Narrower band](notebooks/traces/Qwen_Sorting_100.json) · [Trace checks](tests/delegation.py)

**Interpretation.** One paired destination changes. A simple rule reproduces the ten tickets. The evidence supports a claim about conditional delegation and instruction following. It cannot establish a multi-agent accuracy advantage. The 201 annotated photographs all contain flash. The 409 passing production cycles concern another component. No physical press, camera or robot was connected.

## Repository map

| Folder | Start here |
|---|---|
| [notebooks](notebooks) | [Trace audit](notebooks/Trace_Audit.ipynb), [live sorting](notebooks/Sorting_Harness.ipynb), [recorded runs](notebooks/traces) and [supplementary studies](notebooks/studies) |
| [docs](docs) | [Lab guide](docs/tutorial.md), [reproduction steps](docs/reproduce.md), [sources](docs/sources.md) and [licenses](docs/licenses) |
| [lab](lab) | [Agent roles](lab/agents), [delegation](lab/team.py), [inspection](lab/inspection) and the [MCP server](lab/server.py) |
| [web](web) | [Simulator](web/src), [OpenUSD models](web/usd), [prebuilt app](web/dist) and [browser tests](web/tests) |
| [tests](tests) | Python checks for image measurements, agent handoffs and archived results |

## Reuse and verify

- [Methods and exercises](docs/tutorial.md) · [Full implementation reference](docs/reference.md) · [Role definitions](lab/agents)
- [Reproduction checks](docs/reproduce.md) · [Data, assets and notices](docs/sources.md) · [Citation metadata](CITATION.cff)
- [Press](web/usd/IMM250.usdc) · [UR5e](web/usd/UR5e.usdc) · [2F-85](web/usd/2F85.usdc) · [D455](web/usd/D455.usdc) · [Conversion scripts](web/usd)

For a report, cite the commit, model ID, tool version, exact instructions, archived or live run IDs, and the original datasets. Classroom thresholds and virtual process settings have no validated acceptance or control authority on production equipment.
