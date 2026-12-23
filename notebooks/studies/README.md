# Supplementary studies · 보조 실험

For the main workshop, open the [lab guide](../../docs/tutorial.md) and [live notebook](../Sorting_Harness.ipynb). The files below document earlier runs and separate experiments.

본 실습은 [실습 안내서](../../docs/tutorial.ko.md)와 [실시간 노트북](../Sorting_Harness.ko.ipynb)에서 시작한다. 이 폴더에는 이전 실행 기록과 별도 실험 자료를 모았다.

| Question / 실험 질문 | Notebook or records / 노트북과 기록 |
|---|---|
| What did a previous sorting run produce? / 이전 소팅 실행 결과는 어땠나? | [Sorting_Harness_Executed.ipynb](Sorting_Harness_Executed.ipynb) |
| How do the five photographs route? / 사진 다섯 장은 어디로 분류되나? | [SSAL_Workcell.ipynb](SSAL_Workcell.ipynb) |
| What changes when an agent message is withheld? / 에이전트 간 메시지를 차단하면 무엇이 달라지나? | [Agentic_AI.ipynb](Agentic_AI.ipynb) · [study.json](study.json) · [collect_study.py](collect_study.py) |
| How do the controllers compare under matched conditions? / 같은 조건에서 제어 방식별 결과는 어떻게 다른가? | [protocol.json](protocol.json) · [matched.json](matched.json) · [observations.csv](observations.csv) · [evaluate.py](evaluate.py) |

Run the archived trial check from the repository root. It reads the saved data locally.

저장소 최상위 폴더에서 다음 명령으로 저장된 실험 기록을 검증한다.

```bash
python tests/records.py
```

[Implementation details](../../docs/reference.md) · [Reproduction notes / 재현 절차](../../docs/reproduce.md)
