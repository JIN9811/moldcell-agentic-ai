# MoldCell · 다중 에이전트 하네스 기반 사출품 분류

[English](README.md) · **한국어** · [실습 안내서](docs/tutorial.ko.md) · [검증 절차](docs/reproduce.md) · [데이터와 장비 출처](docs/sources.md)

**에이전트는 언제 재검사를 요청해야 할까?** Part 20의 플래시 후보 면적은 2,180픽셀이다. 판정 기준은 2,000픽셀이다. 재검사 범위를 기준의 양쪽 250픽셀로 정하면 코디네이터가 검증 에이전트를 호출한다. 투표 기준을 높이면 측정값이 1,981픽셀로 내려간다. 두 결과가 기준의 양쪽에 놓여 품질 에이전트는 **HOLD**를 발행한다. 재검사 범위를 100픽셀로 좁힌 실행에서는 같은 사진이 **NG**로 분류됐다.

[![공개판 실행 화면. 오른쪽 Harness에 재검사 위임과 두 측정값이 표시되고 왼쪽 HOLD 지그에 부품이 놓여 있다.](docs/assets/workcell.png)](notebooks/traces/Part20.json)

*공개판에서 사진 한 장을 실제로 처리한 화면이다. 이미지를 누르면 [해당 실행의 원시 기록](notebooks/traces/Part20.json)이 열린다. 아래 다섯 장씩 비교한 기록은 별도 세션이다.*

## 실습 선택

| 연구 질문 | 시작 자료 | 준비물 |
|---|---|---|
| 측정값을 재현하고 개별 호출의 위임자를 추적할 수 있는가? | [오프라인 분석 노트북](notebooks/Trace_Audit.ko.ipynb) · [English](notebooks/Trace_Audit.ipynb) | GitHub에서 결과 열람 또는 모델 없이 로컬 실행 |
| 지시를 바꾸면 코디네이터가 호출하는 역할도 달라지는가? | [실시간 분류 노트북](notebooks/Sorting_Harness.ko.ipynb) · [English](notebooks/Sorting_Harness.ipynb) | Qwen Code, 도구 호출 지원 모델, WebGL 2 브라우저 |
| 적재에 성공해도 판정이 틀릴 수 있는가? | [두 가지 실패 사례](docs/tutorial.ko.md#failure-cases) | 지시문, 판정표, 적재 결과 |
| 실제 사출품에서 무엇을 측정했는가? | [검사 실험](lab/inspection/README.md) · [데이터 출처](docs/sources.md) | 서로 다른 사진 자료와 생산 이력 |

## 먼저 기록된 실험 재현하기

Python 3.13을 기준으로 한다. 검출기, 평가용 사진, 두 소팅 세션의 호출 기록, 빌드된 웹 애플리케이션이 포함되어 있다. 이 단계는 GPU, 모델 가중치, API 키 없이 실행할 수 있다.

```bash
git clone https://github.com/JIN9811/moldcell-agentic-ai.git
cd moldcell-agentic-ai
python3.13 -m venv .venv
source .venv/bin/activate
python -m pip install -r lab-requirements.txt
python tests/delegation.py
python -m jupyter lab notebooks/Trace_Audit.ko.ipynb
```

검증 코드는 사진에서 면적을 다시 계산하고, 위임자 ID와 역할별 허용 도구를 대조한 뒤 열 번의 가상 적재를 확인한다. 노트북에서는 같은 규칙을 직접 구현하고 179픽셀과 180픽셀의 경계 조건까지 시험한다.

## 실시간 실습 시작하기

같은 가상환경에서 Node.js 22와 npm으로 Qwen Code를 설치한다. 다음 명령은 예시 주소에 이미 실행 중인 OpenAI 호환 모델 서버가 있다고 가정한다. 실제 주소와 모델 ID로 바꿔 사용한다.

```bash
npm install -g @qwen-code/qwen-code@0.29.9
export MOLDCELL_LOCAL_API="http://127.0.0.1:8000/v1"
export MOLDCELL_MODEL="gemma4:31b"
python launch.py
```

인증된 Jupyter 세션에서 [작업대](http://127.0.0.1:8899/moldcell?view=sorting)를 연다. 시뮬레이터 탭은 하나만 유지한다. **JupyterLab**을 누르면 오른쪽에 영어 노트북이 열린다. 한국어판은 같은 서버의 [한국어 실습 노트북](http://127.0.0.1:8899/doc/tree/Sorting_Harness.ko.ipynb)을 열거나 Jupyter 파일 목록에서 선택한다. 시뮬레이터의 메뉴와 메시지는 영어로 유지된다.

외부 모델이라면 두 `export` 명령을 생략한다. 첫 코드 셀에서 `BASE_URL`, `MODEL`, `API_KEY`를 설정하고 실행한다. 키는 `getpass`로 입력한다. 다음 노트북 작업부터 적용된다. 웹 채팅에서 직접 시작하는 작업은 서버의 로컬 모델을 사용한다. 외부 서비스에는 프롬프트와 도구 결과가 전달된다.

첫 셀 실행 후 새 코드 셀에서 아래 문장을 실행하면 위 화면과 동일한 지시문으로 시작한다.

```python
import json
order = json.loads((project / "notebooks/traces/Part20.json").read_text())["sessions"][0]["instruction"]
run = await cell.chat(order)
print(run["rows"][-1]["verification"], run["rows"][-1]["bin"])
```

**Harness → Verifier → verify_flash**에서 부모 호출과 부품 ID를 확인한다. **Quality → issue_ticket**, **Robot → seat_part**와 대조한다. [실습 안내서](docs/tutorial.ko.md)에서 다섯 개 분류, 정상 대조군, 정책 변경, 실패 분석을 이어갈 수 있다. 실시간 추론과 MCP 통신은 실습용 컴퓨터에서 실행한다.

## 어디까지가 에이전트의 판단인가

[코디네이터](lab/agents/coordinator.md)는 Qwen Code의 네이티브 `agent` 도구로 역할과 과업을 지정한다. 각 하위 세션은 역할별 지시문, 증거, 허용 도구를 받는다. 기반 언어 모델은 같다. [Python 하네스](lab/team.py)는 상태 제공, 재검사 범위 계산, 적재 수량 대조를 담당한다. 사진의 면적은 [OpenCV](lab/inspection/flash.py)가 계산하고 [MCP](lab/server.py)가 브라우저와 도구를 연결한다.

| 보관 기록에서 검증한 항목 | 범위 250픽셀 | 범위 100픽셀 |
|---|---:|---:|
| 회차별 서로 다른 사진 | 5장 | 5장 |
| 재검사 요청 부품 | 20번 | 없음 |
| 전문 역할 위임 | 16회 | 15회 |
| 위임을 포함한 네이티브 도구 호출 | 47회 | 45회 |
| OK / NG / HOLD 적재 | 0 / 1 / 4 | 0 / 2 / 3 |

[250픽셀 기록](notebooks/traces/Qwen_Sorting_250.json) · [100픽셀 기록](notebooks/traces/Qwen_Sorting_100.json) · [검증 코드](tests/delegation.py)

**해석 범위.** 동일한 사진 다섯 장 중 한 장의 목적지가 달라졌다. 단순 규칙도 열 건의 판정을 재현한다. 이 자료로 조건부 위임과 지시 준수 여부를 검토할 수 있지만, 다중 에이전트의 정확도가 더 높다고 결론 내릴 수는 없다. 사진 201장 모두에 플래시가 표시돼 있다. 실제 합격 이력 409건은 다른 제품의 생산 자료다. 실물 사출기, 카메라, 로봇은 연결하지 않았다.

## 폴더 안내

| 폴더 | 주요 내용 |
|---|---|
| [notebooks](notebooks) | [오프라인 분석](notebooks/Trace_Audit.ko.ipynb), [실시간 소팅](notebooks/Sorting_Harness.ko.ipynb), [실행 기록](notebooks/traces), [보조 실험](notebooks/studies) |
| [docs](docs) | [실습 안내서](docs/tutorial.ko.md), [재현 절차](docs/reproduce.md), [원자료 출처](docs/sources.md), [라이선스](docs/licenses) |
| [lab](lab) | [에이전트 역할](lab/agents), [작업 위임](lab/team.py), [영상 검사](lab/inspection), [MCP 서버](lab/server.py) |
| [web](web) | [시뮬레이터](web/src), [OpenUSD 설비 모델](web/usd), [실행용 빌드](web/dist), [브라우저 테스트](web/tests) |
| [tests](tests) | 영상 측정값과 에이전트 위임 관계, 실행 기록을 검증하는 Python 코드 |

## 실험 자료와 인용

- [실험 설계 및 실습](docs/tutorial.ko.md) · [구현 상세](docs/reference.md) · [역할별 지시문](lab/agents)
- [재현성 검증](docs/reproduce.md) · [원자료와 라이선스](docs/sources.md) · [인용 정보](CITATION.cff)
- [사출기](web/usd/IMM250.usdc) · [UR5e](web/usd/UR5e.usdc) · [2F-85](web/usd/2F85.usdc) · [D455](web/usd/D455.usdc) · [변환 코드](web/usd)

연구 보고서에는 커밋, 모델 ID, 도구 버전, 지시문, 실행 ID와 원자료 출처를 기록한다. 교육용 임계값과 가상 공정 설정을 실제 설비의 합격 판정이나 제어에 적용하려면 별도 타당성 검증이 필요하다.
