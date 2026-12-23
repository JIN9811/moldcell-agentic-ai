# When should the coordinator request a second inspection?

[한국어](tutorial.ko.md) · [Setup](../README.md) · [Offline notebook](../Trace_Audit.ipynb) · [Live notebook](../Sorting_Harness.ipynb) · [Verification](reproduce.md)

**Research question.** With the images and detector held fixed, does an operator's review instruction change the coordinator's choice of specialist, the evidence supplied to Quality and the destination the robot visits?

**Before running anything**, write down your predicted destination for Part 20 at review bands of 250 and 100 pixels. Assume the first reading is 2,180, the second is 1,981 and the cutoff is 2,000. State what observation would disprove your prediction. A bin count alone cannot tell you who requested a recheck.

## 1 · Separate the decisions

| Stage | What the software supplies | What to inspect in the trace |
|---|---|---|
| Input | A catalog of compatible samples and quantities | Did the coordinator choose a photo, a virtual part or a cycle lookup? |
| Inspection | Pixel features and a vote area, or wrist metrics | Which sensor did the Inspection session request and what did it report? |
| Review | Signed margin and a Boolean `within_band` | Did the coordinator delegate to Verifier before issuing a ticket? |
| Quality | Report, policy, optional verification and shot ID | Which destination and reason did Quality pass to `issue_ticket`? |
| Robot | Simulated motion and state readback | Do the commanded bin, shot and increment agree with the ticket? |

[Coordinator instructions](../agents/coordinator.md) explicitly direct the model to use the review flag. [Python computes the flag](../team.py). The model chooses and parameterizes native calls inside that contract. The [adapter](../native_qwen.py) restricts tools and supplies role-specific evidence. Different prompts, contexts and permissions define the specialists. They share a model. This is a hierarchical, serial delegation experiment. It provides no evidence of independent training or parallel execution.

## 2 · Start from pixels

Run sections 1–3 of [Trace Audit](../Trace_Audit.ipynb). Cover the human annotation when predicting the outcome.

| Detector input | Human mask, evaluation only |
|---|---|
| ![Part 20 photograph](../public/ssal/SSAL20.png) | ![Part 20 annotated flash](../public/ssal/SSAL20_ref.png) |

Each tree casts a binary vote $h_t(x)$ at pixel $x$. The operator $C_8$ removes 8-connected components with fewer than eight pixels on the 384 × 288 grid. Let $P_k$ be the retained mask.

$$
P_k=C_8\left(\left\{x:\sum_{t=1}^{40} h_t(x)\ge k\right\}\right),\quad A_k=|P_k|,\quad m=A_{21}-\tau,\quad B_b=\mathbf{1}\{|m|\le b\}.
$$

The primary reading uses 21 votes, the sensitivity check 25. The policy assigns NG when the initial reading reaches the cutoff and a requested recheck also reaches it. All other photo outcomes go to HOLD. There is no OK outcome for this exercise.

$$
\mathbf{1}\{D_b=\mathrm{NG}\}=\mathbf{1}\{A_{21}\ge\tau\}\left[1-B_b+B_b\mathbf{1}\{A_{25}\ge\tau\}\right].
$$

Use $\tau=2000$. The offline notebook computes $A_{25}$ for every image to expose the counterfactual. In the two actual traces only one shot requested the second reading.

| Part | First area | Margin | Strict area, calculated offline | 250 px | 100 px |
|---|---:|---:|---:|---|---|
| 05 | 1,695 | −305 | 1,587 | HOLD | HOLD |
| 10 | 2,815 | +815 | 2,527 | NG | NG |
| 15 | 1,540 | −460 | 1,406 | HOLD | HOLD |
| **20** | **2,180** | **+180** | **1,981** | **HOLD** | **NG** |
| 25 | 954 | −1,046 | 775 | HOLD | HOLD |

**Boundary test.** At $b=179$, Part 20 skips review. At $b=180$, equality triggers it. At $b=305$, Part 05 also receives review, yet its destination stays HOLD. This is a useful counterexample to the idea that an unchanged output implies an unchanged agent path. These three widths are calculations for the exercise.

## 3 · Trace a live decision

Launch the [workbench](../README.md#run-the-live-cell). Start a dedicated session for the experiment. Reset clears the current simulated shift, so first export any shift you need to retain. Run only the connection cell of the live notebook. Insert a new cell and run the following.

```python
import json
from pathlib import Path
example = json.loads(Path("traces/Part20.json").read_text())
run = await cell.chat(example["sessions"][0]["instruction"])
calls = [e for e in run["events"] if e["via"] == "Qwen Code"]
part = run["rows"][-1]
parents = {e["call_id"]: e for e in calls if e["tool"] == "agent"}
for e in calls:
    if e.get("session") in part["sessions"]:
        parent = parents[e["parent_tool_use_id"]]
        print(parent["args"]["subagent_type"], e["tool"], e["status"])
```

In **Harness**, inspect `verify_flash` and expand the measurement. Trace its parent to a coordinator `agent` event. In the [recorded example](../traces/Part20.json) the sequence is Inspection → Verifier → Quality → Robot. Check that the second area appears before the ticket. Verify the receipt belongs to the same shot. A question about the last shot should leave cumulative counts unchanged.

For paired trials, use sections 2–3 of the live notebook. Run one width per fresh shift for a clean export. Save the JSON for each width through **Export shift JSON**. Keep live files apart from the supplied archives. Older prompts and tool scopes may differ from the current version. A failed assertion deserves an inspection of the first divergent call.

```bash
python tests/delegation.py
# Optional strict replication check, wider condition first
python tests/delegation.py run250.json run100.json
```

This check requires complete five-photo sessions and the same coordinator text apart from the band. It imposes an exact reference path. A new but valid alternative interaction can fail the test. Report such deviations explicitly.

## 4 · Score three distinct outcomes

For requested reviews $R$, observed reviews $V$, and $n=5$, calculate $q=1-|R\triangle V|/n$. Compute policy adherence independently by comparing the issued ticket $T_i$ with the comparator $D_i$. For each transfer compare cumulative count vectors $c$ ordered as OK, NG, HOLD.

$$
q_T=\frac{1}{n}\sum_i\mathbf{1}\{T_i=D_i\},\qquad q_C=\frac{1}{n}\sum_i\mathbf{1}\{c_i-c_{i-1}=e_{T_i}\}.
$$

The paired records give $q=q_T=q_C=1$ in both conditions. At 100 pixels, $R=V=\varnothing$. Sensitivity to a required review is undefined in that arm. At 250, only one part requires verification. Tool count changes from 45 to 47 because one additional delegation and one measurement are recorded. This is a call count, with no inference about token cost or latency.

<a id="failure-cases"></a>
## 5 · Test a plausible failure

Read [two historical handoffs](../traces/Quality_handoffs.json) or run section 5 of Trace Audit. In one case, the operator's flash exception required HOLD. Quality issued NG and the robot placed the part in NG. In the other, a present part with an empty list of defects required OK but received HOLD. Compare the earlier and revised specialist instructions before reading the reply.

**Discussion.** Which failure would a check of destination alone miss? Both transfers satisfied their tickets. The distinction between `[]` on a present part and `NO_PART` is essential. The paired excerpts are diagnostic examples, with no estimate of population failure rate.

## 6 · Introduce a good part without inventing a photograph

Run `await source_trial()` in section 9 of the live notebook under the default policy. Inspect these three requests separately.

| Request | Evidence to demand | Change in deposits |
|---|---|---:|
| Sort one good part | Nominal virtual source, actual wrist metrics, present part, empty findings, OK ticket | +1 |
| Find a good part using recorded photographs only | Inventory explains that all annotated photographs contain flash | 0 |
| How many production cycles are labeled OK? | `query_cycles` reports 409 of 564 from the separate table | 0 |

The 39 held-out photographs give a mean per-image IoU of 0.6265 and pooled IoU of 0.6511. Larger unions carry more weight in the pooled statistic. All 201 photographs have positive masks, so a false-positive rate on good parts cannot be estimated. The virtual wrist image is a rendered RGB observation. Pixel area is uncalibrated in physical units.

In live sections 4–8, repeat a flash shot after giving the specific instruction *Send any flash to HOLD*. Compare the measurement packet and policy text, then sort the mixed lot. Ask for a process recommendation. For a photograph without associated settings, require a suggested measurement to check. For a virtual shot, inspect the proposed variable against the simulated rule. The Process role changes no setting here.

## 7 · Design a defensible follow-up study

1. **Pre-register the contrast.** Compare a deterministic rule, one model with the same measurement and action tools, and role-based delegation. Only the rule comparator and the delegated traces are provided here. The single-model arm is a proposed follow-up.
2. **Control the information.** Supply identical images, policy, tool descriptions, context budget and model revision to comparable arms. Randomize order within independent lots. Reset memory between trials. Stratify outcomes by distance from the cutoff.
3. **Measure failures.** Define the primary endpoint as a complete order with every required review and correct ticket. Count incomplete runs as failures. Record unwarranted movement, missed rechecks, time, calls and token usage separately.
4. **Respect dependence.** Five repeated photos form five pairs, not ten independent specimens. Treat repeated model calls on one photo as technical repeats. Estimate uncertainty over independent lots, using a paired lot-level bootstrap only once enough lots exist. Do not infer superiority from the single archive pair.

**Submission.** Provide two shift exports, a table of requested and observed reviews, the first differing parent call, ticket and receipt, and a brief argument for a simpler comparator. Identify one additional observation needed to evaluate real production quality. [Sources and limitations](../SOURCES.md)
