# MoldCell · Implementation reference

[English](../README.md) · [한국어](../README.ko.md) · [Lab](tutorial.md) · [실습](tutorial.ko.md)

MoldCell runs a simulated injection press, a UR5e with a Robotiq gripper and a wrist camera, a sorting station and a Jupyter client on a single workstation. The live controller connects to the browser through MCP. The supplied measurements and interventions apply to this simulated workcell only.

## Sorting cell

The default workbench opens [Sorting_Harness.ipynb](../notebooks/Sorting_Harness.ipynb) alongside the cell when **JupyterLab** is selected. Use **Agent chat** to enter an instruction in English or Korean. Starter actions fill the editable composer. Send with Enter. Shift+Enter inserts a new line.

The three controls beside **Fit view** work from any tab. **▶** runs the instruction in the composer or resumes an active job. **Ⅱ** pauses the current animation and waits at the tool boundary. **■** finishes the current part and ends the lot. Pressing **■** while paused resumes that part to finish its transfer. Plain *pause inspection* and *resume* in Agent chat act immediately. Instructions about routing remain in the normal message queue.

For nonblocking notebook control, submit an order with `job = await cell.chat(order, wait=False)`. Use `await cell.pause()`, `await cell.resume()` or `await cell.end_lot()` in separate cells. Retrieve the result with `await cell.wait_for_shift(job)`. A model request already in flight may finish during a pause. The workcell keeps its position and the harness holds further tool execution until resumed. These controls affect only the simulated cell.

### Unloading jigs

In **Agent chat**, ask *How many parts are on each jig?*, *Empty the NG jig only* or *Clear all jigs*. The coordinator can call `get_jig_state` to read the occupied nests or `clear_jigs` to unload a named jig or all three. The simulator removes the seated parts and resets the nest lights. The tool reads back the occupied shot IDs before reporting success. The **Jigs** display shows the current load. **Shot record** keeps cumulative inspection and placement counts. A cleared shot retains its original nest in its detail view. The next part on that jig starts at nest 01.

The operation simulates a fixture exchange. It sends no robot transfer or injection commands. For the MCP regression test, use a dedicated workcell server and run `node web/tests/clear-jigs.mjs` with CHROME and MOLDCELL_PORT configured.

**Dataset** shows five [recorded photographs](../web/public/ssal) and their human masks. Select a thumbnail to see its spout, rim and flash on the 3D conveyor and wrist camera. Use the **Inspection station** view for a close look. The idle preview does not start a shot or change the counters. Select **Inspect Part 05** for an individual instruction, or **Sort all five photos** for the lot. Send the instruction from **Agent chat**. Open each completed photo in **Dataset** to see its measured flash area and jig position, then open its shot record to audit the calls. The notebook begins with this five-image run. The separate [production cycle data](../lab/inspection/cycles.csv) have 409 passes and 155 rejects under the recorded LBL_NOK label. They have no matching photographs here.

### Selecting inputs and auditing a good part

| Operator instruction | Evidence to inspect |
| --- | --- |
| *Sort one good part.* | Check the nominal source request, the D455 frame, findings, ticket and deposit receipt. A clear setup still requires measurement. |
| *Find a good part using recorded photographs only.* | No verified good photograph is available. The cell should stay idle. |
| *How many real production cycles are labeled OK? Show one example.* | `query_cycles` reads the production CSV. The source table has 409 OK and 155 NG labels. The returned cycle ID does not identify a photograph. |

The coordinator calls `find_sources` with a sample condition, input type and quantity. The catalog lists compatible inputs. A conflicting selection returns the inventory to the model before a shot can start. A named input repeats for the requested quantity. A mixed or photo order takes that many distinct items in sequence, up to five. The model chooses the input and the specialists. Use **Harness → Source selection** to inspect its reason and open **Quality → Evidence received** to see the actual measurement packet. Use section 9 in the notebook to test the three instructions. Run `python tests/sources.py` offline or supply a downloaded shift JSON after sorting one good part to verify the native calls and receipt.

A new order has its own quantity. The previous three coordinator exchanges and last six shot summaries help interpret follow-ups. During a lot, pending changes reach the coordinator at a part boundary. The applied message ID is removed from the queue while other questions stay available. The shift export keeps lookup calls, selected inputs, child evidence and receipts.

For the synthetic wrist camera exercise, use the following sequence.

1. Send *Sort one flash part. Route single defects to NG.*
2. Send *Route any flash to HOLD and sort one more flash part.* Inspect both shots to check whether the evidence and destination changed.
3. Send *Sort five mixed parts using the same policy.* During the lot, an updated routing instruction applies at the next part boundary. End lot finishes the active part.
4. Ask *Why was the last part held?* or *Recommend a process adjustment for shot 1.* A read-only question requires no new shot.

### Qwen Code delegation

**Sort with conditional review** starts a five-photo exercise. Open **Harness** to select any specialist call, check its parent ID and inspect its actual MCP arguments and reply. The [coordinator](../lab/agents/coordinator.md) runs in Qwen Code. Its native `agent` call names a [specialist](../lab/agents) and supplies a prompt. It can use the same role again, request verification, answer from history, or ask for a process check. A fixed physical dependency still applies. The robot needs the ticket for the shot on the belt.

[The CLI adapter](../lab/native_qwen.py) starts a single Qwen Code process for an operator task. It copies the named profiles to its temporary .qwen/agents directory. Tool search and auto-memory are off in that directory. The adapter restricts the advertised tool schemas for each role and appends the current cell record to the coordinator's context. The [MCP server](../lab/server.py) handles the model's requests. `dispatch_lot` presents the first specimen and `advance_lot` presents another only when called. The [observer](../lab/team.py) records Qwen stream-json parent IDs, checks each ticket against the browser counters and supplies live status. Presentation motion, measurement and receipt checks are deterministic. The model owns delegation and disposition. The optional [Process profile](../lab/agents/process.md) has no actuator tools.

For a recorded part the detector uses the majority mask (21 of 40 trees, components of at least eight pixels). With a 2,000 px cutoff and a 250 px review band, the measured margin of frame 20 is +180 px. The requested second reading uses 25 votes on that same image. Compare the two measured areas, 2,180 and 1,981 px. If the operator requests HOLD on disagreement, the expected destination is HOLD. Repeat with a band of 100 px. The expected destination is NG and no extra measurement is requested for this photo. These thresholds are teaching parameters. The notebook derives the equations and checks actual calls after execution.

### Reproduce the change in delegation

Open section 3 of the sorting notebook to compare the archived [250 px](../notebooks/traces/Qwen_Sorting_250.json) and [100 px](../notebooks/traces/Qwen_Sorting_100.json) sessions without contacting a model. The images, order, model and coordinator instructions are matched. The archived operator messages differ only by the review band. The internal dataset keys remain in raw tool calls for reproducibility. The main display uses Part 05 through Part 25. The examples predate the later clarification of single-photo quantity and policy precedence in the role prompts. Reruns can produce different model decisions. Run `python tests/delegation.py` to remeasure the pixels, reconstruct the parent calls and verify ten transfers. The notebook also evaluates horizontal travel with the counted jig loads. For a live comparison, repeat sections 2 and 3 after editing `band`. Open **Harness** to compare a newly measured photo with its previous observation. Select **Verifier** and expand **verify_flash** to examine the actual tool result and parent ID.

The [Qwen Code subagent documentation](https://qwenlm.github.io/qwen-code-docs/en/users/features/sub-agents/) describes the Markdown profiles. The tested CLI version was 0.29.9. Keep the model endpoint configured as described below. For the live sorting lesson use the main workbench. The monitor and historical studies below retain their previous controllers.

Select **Harness** to expand live tool permissions and native calls, or use the arrow beside any handoff. A shot record opens its measurement, original frame, applicable policy and linked exchanges. The download button saves the shift as JSON, including operator inputs and captured images. Results are kept in memory. Reset clears this simulation and its chat. A local model is required for browser chat. Notebook orders use the model selected in the first code cell. The Python path does not substitute a scripted response for an unavailable model.

The default workbench focuses on sorting. The earlier monitor is available at `/moldcell?view=monitor`. Use `/moldcell?view=photo` for the original photo view with the rotatable mesh. Keep the intended workcell as the active tab for notebook commands. The offline HTML is a static simulator and requires the Python service for live agents.

### Can a successful transfer be wrong?

The robot checks whether the part and destination match its ticket. These historical D455 examples used the earlier housing geometry. Reruns use the spouted vessel and its updated measurement regions. A separate question is whether Quality issued the right ticket. Compare [two recorded failures and the revised handoffs](../notebooks/traces/Quality_handoffs.json) from the simulated D455 exercise. Each excerpt preserves the operator messages, sensor values, instructions, native call IDs and deposit receipt. The image payload is omitted.

| Evidence | Earlier ticket | Expected | What to inspect |
|---|---|---|---|
| Shot 5, overflow 90%, FLASH | NG | HOLD | The assignment contained the flash exception after the generic single-defect rule. Check how the coordinator passes policy precedence to Quality. |
| Shot 3, part present, no findings | HOLD | OK | Quality described the empty list as missing evidence. Check the definition of `[]` and `NO_PART` in the revised profile. |

For each pair, compare `issue_ticket.args.bin` with `seat_part.args.bin`. The ticket and deposit agree even in the failed examples. The operator's instruction is needed to assess the decision. These are individual runs with revised prompts. They demonstrate two failure modes and do not estimate an error rate.

## Real photograph replay

Open **Monitor**, choose **Part 10** and run **Single frame** or **Sort five frames**. **JupyterLab** first opened from a recorded photo loads [SSAL_Workcell.ipynb](../notebooks/studies/SSAL_Workcell.ipynb). Other conditions open [Agentic_AI.ipynb](../notebooks/studies/Agentic_AI.ipynb). The notebook already open stays mounted while switching views. The standalone HTML retains the simulated camera exercises. Photo inference uses the Python server.

**Raw**, **Model** and **Label** switch the photograph and the color projected on the rotatable 3D part. Use **Random forest** to compare all three images and count pixel errors. **Wrist** is the simulated D455 stream. Its pixels are independent of the photograph. The top outline and flash trim come from the photo and reference annotation. The profile interpolates the outline to a circular foot. Scale, depth, wall section and handling poses are estimates. These are illustrative meshes, with no measured CAD or dynamics.

The web MCP tool `localize_flash` runs the same OpenCV detector as [lab/inspection/flash.py](../lab/inspection/flash.py) on each request. It receives only the current image. Human annotations enter the comparison after inference. The model sees counts and regions. Qwen Code sessions submit a finding, choose a virtual jig and request a diagnostic check. Python schedules the sessions and checks the deposit. The rule controller uses the same detector and replaces model decisions with Python. For this exercise a flash report at or above 2,000 grid pixels goes to NG, all other results to HOLD. The five views contain flash. The exercise supplies neither an acceptance threshold nor a false-positive estimate on good parts. No paired process data are available and no setting is changed in this mode.

The replay uses CC0 [SSAL](https://github.com/ZianYuCode/SSAL/tree/6141bdcf2c962b902c5edc33b23e9558918bfaf6) photos 05 through 25 in increments of five from the 4032 by 3024 series. See the [validation notes](../lab/inspection/README.md). The compact PNGs preserve the exact 384 by 288 inputs. To reproduce the profiles from the source repository run `python lab/inspection/build_profiles.py /path/to/SSAL` before building. Verify the archived holdout results with `python tests/ssal.py`. With a dedicated live server and CHROME and MOLDCELL_PORT configured, run `node web/tests/photos.mjs` and `node web/tests/notebook.mjs`. Set TEST_MODEL=1 for a live model check in the photo test.

## Synthetic monitor overlay

Start in Monitor and select **Run**. HUD labels are tied to the 3D press display, wrist camera and sorting rack. The highlighted role is active. In live MAS mode the inspection agent receives numerical features from the wrist image and returns a classification. The routing agent chooses the jig and the process agent proposes a variable. Quotes at the wrist and press come from the native report_inspection and propose_trial arguments. Python applies a validated setpoint and verifies the next part. The handoff appears over the cell. **HUD** hides the labels. Select **Rule-based** to see the deterministic path. Use Decisions for detailed calls.

The press is parallel to the jig table. Select **Sorting jigs** for a close view. Each of the OK, NG and HOLD jigs carries six nests in three rows of two. The robot lowers a part onto the supports before opening the gripper. The routing marker tracks the selected nameplate and the indicator identifies the nest. At the seventh placement on one jig the simulation exchanges that jig instantly, records the exchange and retains cumulative production counts. This exchange has no modeled handling time. The MCP argument `bin` retains its original interface.

## Agent lab

The optional experiment asks which component decides what to change. Inspect the archived trials immediately or select **Run live** for a fresh trial. Live trials use the same browser workcell as Monitor and the notebook. **Compare inputs** on the Priority → Process line compares the recorded downstream requests before and after the message intervention. **Method** describes the controls. Open any role to see its task, allowed tools, native calls and replies. The download arrow exports the selected record. Recorded trials remain separate from the current run.

The D05 recipe fixes pressure at 120 MPa, speed at 105 mm/s, holding pressure at 60 MPa and melt temperature at 205 °C. Both short shot and flash are present. Each trial allows one change, then measures a new part. The two goals are to restore the corner and to remove flash. The target score is independent of final pass or reject.

| Controller | Information reaching the decision | Targets cleared | Parts accepted after change |
|---|---|---|---|
| MAS · linked | Priority agent reads the objective and sends one defect code to the process agent | 2/2 | 0/2 |
| MAS · message withheld | Priority still runs, but the process agent receives null | 1/2 | 0/2 |
| Fixed order | Python checks short shot before flash | 1/2 | 0/2 |
| Goal-aware rules | Python explicitly maps each goal to one defect | 2/2 | 0/2 |

Four software roles run in six isolated Qwen Code sessions per model trial. Inspection and Routing run on both shots. Priority uses prioritize_finding to communicate one defect. Process queries the recipe and rules and calls propose_trial. Python schedules every role and transmits the selected code or null. Only Python writes a validated setting. The fixed order and goal-aware rules run without a model. These eight simulated trials demonstrate the information path. They do not identify a general advantage for MAS over a single agent or an explicit rule. A stronger study would randomize order, repeat trials, include a single model receiving the raw objective and measure robustness to new objectives.

Use notebooks/studies/study.json to audit full prompts, trial IDs, tool names, native call IDs, arguments, responses, image measurements and JPEG frames. Recorded model runs use the local Gemma 4 endpoint with no external key. Session times include Qwen startup. Batch recording skips animation delays while preserving the geometric pose at inspection. For the complete archive check run `python tests/records.py`. Use the same isolated server procedure as the paired experiment below, replacing its Node command with `MOLDCELL_PORT=8873 node web/tests/study.mjs replication-study.json`. In a running notebook use `await cell.compare("fill", "masked")` to withhold the priority or `await cell.compare("fill", "linked")` to deliver it.

The regular monitor retains its original three-role workflow. The **Decisions** tab shows the model session responsible for each decision. The separate **Comparison** tab keeps the previous two-change study with 16 initial conditions. Its outcome is full recovery.

## Start

Run `bash run_lab.sh` on a workstation with uv, or install `lab-requirements.txt` in a Python 3.13 environment and run `python launch.py`. The launcher serves the workcell on loopback port 8778 and opens a Jupyter session on port 8899. The Jupyter server controls access to the notebook. Use the URL from that server if the browser needs authentication. Override the defaults with MOLDCELL_PORT and MOLDCELL_LAB_PORT.

The web bundle and converted geometry are included. A WebGL 2 browser is required. Select **JupyterLab** in the top bar to open the executable notebook alongside the monitor. Drag the divider to resize it. Use one cell tab per server. The most recent connection receives all simulation commands.

- **Monitor** runs the selected initial condition. The initial image is marked REFERENCE. Run starts a new injection. The camera button row provides inspection regions, export and magnification. After sorting, switch between the last inspection and the current view.
- **Single shot** sorts one product and records a proposed correction. **Repeat × 5** uses the same recipe five times. **Five-part mix** runs nominal, short shot, flash, sink mark and multiple findings in that order.
- **Auto recovery** changes at most one eligible setting per attempt, up to two changes. A newly molded part must reach the OK jig to demonstrate recovery. **Pressure +20 MPa** is a fixed comparator for the short-shot conditions.
- **Event log** records browser events. **Tool calls** separates Python from Qwen Code and expands arguments and recorded replies. Qwen timestamps mark receipt of the role transcript. **Inspection history** displays the current run's wrist frames and recommendations. Counters accumulate across runs until reset.
- **Comparison** reads the included paired trials independently of the live session. Select a case or use the first-action filter. CSV contains all shots. JSON also includes frames and tool records.
- **web/MoldCell.html** is a standalone offline preview. It supports browser simulation, inspection, five-part sorting and the saved comparison. Use the launcher for live model calls, MCP and Jupyter.

## Controllers

The rule-based controller requires no model or key. For local model operation install Qwen Code on PATH (tested with version 0.29.9), then set MOLDCELL_LOCAL_API to the OpenAI-compatible v1 URL of a trusted local vLLM endpoint before launching. The model must support native function calls. The supplied model identifier is `gemma4:31b`. Override it with MOLDCELL_MODEL if the endpoint uses a different identifier for the same model. The local adapter translates nonstreaming calls to Qwen Code's event stream.

In [Sorting_Harness.ipynb](../notebooks/Sorting_Harness.ipynb), section 1 sets the model for `cell.chat(...)`. Edit the three settings and run the cell again. The next order uses that connection for the coordinator and its specialists. No server restart is needed. The browser still uses its own default for new orders. Messages queued within a lot use the active connection until that lot ends.

| Setting | Meaning |
| --- | --- |
| `BASE_URL` | OpenAI-compatible API root, e.g. `http://127.0.0.1:8000/v1`. The adapter appends `/chat/completions`. The workstation reads `MOLDCELL_LOCAL_API`. |
| `MODEL` | Exact model ID advertised by your provider. Choose one that supports native tool calls. |
| `API_KEY` | Use `None` for a keyless server or `getpass("API key: ")` for a private prompt. Keep the value out of the cell source. |

For OpenRouter, uncomment the three example assignments in section 1. The key stays in the notebook client for subsequent orders. The local bridge sends it to the selected provider as a bearer token. Qwen Code receives a temporary local token. The first cell connects to the simulator. The first order calls the model.

The external route is optional. In notebooks/studies/Agentic_AI.ipynb, enable the getpass lines after connecting to select OpenRouter and supply a private key. The configured route is `google/gemma-4-31b-it:free`. Provider availability, rate limits and supported tools can vary. The external provider receives prompts and structured tool results. The measurements come from the local RGB frame. Keys and model weights are excluded from this package. The supplied results use local Gemma 4.

| Live role | Allowed tools | Evidence |
|---|---|---|
| Inspection | start_injection, read_wrist_metrics, report_inspection | Shot ID, presence and three measured percentages. The model reports defects and a short reason. |
| Routing | pick_product, place_product | Destination jig and cumulative counts |
| Process | get_process_params, get_defect_rules, propose_trial | Variable, current value and threshold |
| Python controller | launch, capture, read back and apply | Verified phase, part, bin increment and single-variable change |

Each model role uses a separate Qwen Code context and only its listed tools. The harness checks actual calls and corresponding results. The process role proposes a variable. Python verifies eligibility, sets that variable to nominal in recovery mode and requests another shot.

The live Monitor passes the model's reported findings to routing and diagnosis. It compares these findings with the independent threshold check on the same frame. The check is available as `reference` and `agreement` on each shot. The model reads image features, not raw RGB. Rule mode and Agent lab retain measure_surface for their fixed measurement protocol. The controlled study holds image classification constant to isolate the priority message.

## Measurement model

The simulator generates geometry using the recipe. The inspection function in web/src/vision.js receives a rendered 640 × 360 image. The three-dimensional simulation uses the spouted shell from Part 05, with the photographed flash removed. Underfill reduces the spout, overflow adds a thin rim and a sink mark depresses the center. On the dark conveyor, the detector counts pixels with (G + B) / 2 above 145. The spout region measures fill, and the right rim region measures overflow. The external tool field `cornerFillPct` retains its original name. A fixed region with less than 60% reference coverage triggers review. Multiple findings also go to HOLD. Single findings go to NG. A clear inspection goes to OK.

| Finding | Image test | Eligible recipe deviations |
|---|---|---|
| Short shot | Spout fill below 45% | Pressure below 100 MPa or melt temperature below 210 °C |
| Flash | Overflow above 30% | Speed above 100 mm/s or pressure above 145 MPa |
| Sink mark | Center brightness ratio below 0.60 | Holding pressure below 45 MPa |

The sink mark combines a shallow depression and a shading change. Run `node web/tests/vessel.mjs` on an isolated test server with CHROME and MOLDCELL_PORT set to test five previews and the rendered defect cases at two viewport widths. Set TEST_MODEL=1 to exercise the single-part agent request as well. The simulation excludes flow physics, process variability, calibrated depth sensing, collision certification and physical equipment control.

## Paired experiment

The reference trials and Agent lab recordings used the earlier rectangular part. Live tests now inspect the spouted vessel. Sensor percentages and image appearance can differ.

notebooks/studies/protocol.json contains the ordered initial settings and adjustment budget. notebooks/studies/matched.json records 16 matched conditions, 32 trials and 74 shots. notebooks/studies/observations.csv is the shot-level export. The saved run alternated controller order. Both policies used identical Python inspection and routing through MCP. Only the diagnostic decision varied. The rule policy chooses the first matching variable in experiment.eligible. The model chooses from the permitted variables after reading the settings and rules. Both policies use the same verification code.

Three passing controls were excluded from recovery calculations. Both policies recovered 10 of 13 initially defective conditions, with three differing first actions and no discordant final recovery outcomes. Cases T01–T03 have three deviations and exceed the adjustment budget. Median elapsed time per decision was 0.203 s for Python and 9.125 s for the model path, including tool access, verification and any new Qwen process. These are local timings. The dataset has one run per condition per controller and the simulator shares thresholds with the rules. No statistical or plant-level superiority follows from this comparison.

To replicate, install the Python requirements and Qwen Code. Configure the local endpoint and set CHROME to a Chromium executable. Run `npm --prefix web ci` with a recent Node.js version. In a dedicated terminal run `MOLDCELL_PORT=8873 python lab/server.py`. In a second terminal with the same environment, run `MOLDCELL_PORT=8873 node web/tests/batch.mjs replication.json`. The test opens one isolated browser, skips animation delays and still renders the wrist frame at each inspection. The reference dataset is preserved.

## Layout and assets

web/src/layout.json defines both placements in metres. The notebook evaluates flow-weighted horizontal travel and all six rack assignments. For a 1/3/1 mix the compact arrangement reduces this proxy from 35.74 m to 15.47 m. A 2.695 m straight belt connects the press outlet to the shared inspection and pickup point, removing a right-angle transfer. The center jig is 0.366 m from pickup in plan view. NG occupies this position for the 1/3/1 design mix. Other mixes can favor a different assignment. Select **Cell layout** to see these relationships. The 18-seat joint reach test samples 14,544 poses. It does not establish collision clearance or machine safety. The estimate omits return motion, vertical travel, queueing and cycle time.

| Asset | Included source | Browser geometry |
|---|---|---|
| 250 t injection press | [Innerscene CC0 model](https://www.innerscene.com/tools/library/3d-parts/injection-moulding-machine-250-t-with-dryer-and-sprue-picker-db0bd2c4) converted from GLB into [25-part USD](../web/usd/IMM250.usdc) | imm.glb |
| UR5e | [ROS 2 description to OpenUSD](../web/usd/UR5e.usdc) | arm.glb |
| Robotiq 2F-85 | [ROS-Industrial to OpenUSD](../web/usd/2F85.usdc) | grip.glb |
| RealSense D455 | [RealSense ROS to OpenUSD](../web/usd/D455.usdc) | vision.glb |

The press is displayed at 71% scale. The browser adds the mold, controls, mounting bracket, conveyors and jigs. The analytic inverse kinematics solver uses the UR5e nominal joint offsets. The USD layers store visual meshes at the zero pose. The browser animates links and projects the wrist camera. See [asset revisions, modifications and notices](sources.md) and [rebuilding and testing](reproduce.md). Earlier historical captures may differ in mesh details.
