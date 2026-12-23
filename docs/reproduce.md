# Reproduction notes · 재현 절차

[English setup](../README.md) · [한국어 설치](../README.ko.md) · [Sources](sources.md)

## 1 · Environment / 환경

The reference workstation used Linux, Python 3.13, Node.js 22.22.2, Qwen Code 0.29.9 and an OpenAI-compatible endpoint serving `gemma4:31b`. The endpoint itself is separate. The static application in `dist/` is ready to serve. Python dependencies are in [lab-requirements.txt](../lab-requirements.txt). For an exact record of the clean test environment see [Python package versions](python-environment.txt). The version list is descriptive. Binary wheels can vary across platforms.

기준 환경은 Linux, Python 3.13, Node.js 22.22.2, Qwen Code 0.29.9다. 모델 서버는 별도로 준비한다. 브라우저 빌드와 장비 파일은 포함되어 있다. 저장소 최상위 디렉터리에서 설치와 검증을 실행한다. 설치 후 아래 검증에는 모델 서버가 필요 없다.

```bash
python tests/release.py
python tests/ssal.py
python tests/delegation.py
python tests/sources.py
python tests/sorting_endpoint.py
python tests/records.py
python -m jupyter nbconvert --to notebook --execute --output-dir=review notebooks/Trace_Audit.ipynb notebooks/Trace_Audit.ko.ipynb
```

| Check / 검증 | Expected result / 기준 |
|---|---|
| release | Identical code across languages, matching GLBs, five roles including Coordinator in the Part 20 example, [39 evidence digests](evidence.json) |
| ssal | Five independent pixel recomputations against the evaluation table / 평가표와 5개 면적 대조 |
| delegation | Two archived sessions, ten transfers / 세션 2개, 적재 10건 |
| sources | Sample compatibility, quantity, role boundaries / 입력 적합성, 수량, 역할 구분 |
| sorting_endpoint | Loopback provider, test credentials only / 로컬 테스트 키만 사용 |
| records | Separate older intervention study, eight trials / 별도 공정변수 실험 8회 |

The public reference commit includes executed analysis notebooks. The live sorting notebooks start without outputs. [Sorting_Harness_Executed.ipynb](../notebooks/studies/Sorting_Harness_Executed.ipynb) is a historical snapshot. To change the model, use section 1 of the current live notebook. Old prompts and simulated wrist captures may differ.

오프라인 분석 노트북에는 실행 결과가 저장되어 있다. 실시간 소팅 노트북은 출력 없이 배포한다. [Sorting_Harness_Executed.ipynb](../notebooks/studies/Sorting_Harness_Executed.ipynb)는 이전 시점의 예시다. 모델 변경은 최신 실습 노트북의 1절에서 한다.

## 2 · Browser and motion / 웹 화면과 동작

```bash
npm --prefix web ci
npm --prefix web run build
python web/portable.py
node web/tests/layout.mjs
node web/tests/jig.mjs
export CHROME=/path/to/chromium
npm --prefix web test
node web/tests/fixtures.mjs
```

The 18-nest check evaluates 14,544 sampled inverse kinematics solutions. Horizontal load-distance for the specified five-part mix decreases from 35.74 m to 15.47 m. This proxy omits vertical travel, return paths and elapsed time. No plant throughput or collision guarantee follows.

18개 지그 위치로 가는 경로에서 역기구학 해 14,544개를 검사한다. 지정된 5개 부품 구성에서 수평 가중 이동 거리는 35.74 m에서 15.47 m로 감소한다. 수직 이동과 복귀 경로, 소요 시간은 제외했다. 실제 처리량이나 무충돌 여부를 보장하지 않는다.

To test unloading on a separate port, start the first command in one terminal and the second in another with the same Python environment. Do not point these tests at an active class session. / 지그 검증에는 별도 포트를 사용한다. 두 터미널에서 각각 한 줄씩 실행한다. 수업 중인 서버와 분리한다.

```bash
MOLDCELL_PORT=8887 python lab/server.py
MOLDCELL_PORT=8887 CHROME=/path/to/chromium node web/tests/clear-jigs.mjs
```

## 3 · Rebuild the geometry / 형상 재생성

Optional. Work in a clean checkout. The first command below creates an isolated environment for mesh conversion. The source manifest pins upstream revisions and input hashes. The robot builder downloads the original visual meshes, constructs rest-space USD and keeps a local cache. The browser exporter groups meshes and reduces triangles. Rebuilding can change binary serialization across tool versions. Keep the shipped evidence manifest when auditing the reference release.

선택 실습이다. 별도 복제본에서 변환 전용 환경을 만들고 실행한다. 원본 경로와 해시는 [목록](../web/usd/inputs.json)에 고정했다. 원본 메시로 로봇 USD를 생성한 뒤 브라우저용 GLB로 변환한다. 변환 도구 버전에 따라 직렬화한 파일의 해시가 바뀔 수 있다. 기준 배포본 검증 시에는 원래 해시 목록을 보존한다.

```bash
python3.13 -m venv .venv-usd
source .venv-usd/bin/activate
python -m pip install -r web/usd/requirements.txt
(cd web/usd && python robots.py && python prepare.py)
npm --prefix web ci
npm --prefix web run build
python web/portable.py
```

## 4 · Troubleshooting / 문제 확인

| Symptom / 현상 | Check / 확인 |
|---|---|
| No connected cell | Open the workbench first. Keep one simulator tab. / 작업대를 먼저 열고 시뮬레이터 탭을 하나만 둔다. |
| Authentication prompt in Jupyter | Use the URL printed by the local Jupyter server. / 서버 터미널에 표시된 접속 URL을 사용한다. |
| Model unavailable | Check `qwen --version`, model ID and the service's `/models` response. The local default expects vLLM. / Qwen 버전과 서버의 모델 목록, 모델 ID를 확인한다. |
| Key or provider error | Enter the credential with `getpass`. Verify that the selected route supports native calls. Remote model availability may vary. / 키를 별도 입력하고 제공자의 도구 호출 지원 여부를 확인한다. |
| Live output differs | Save the complete shift, find the first divergent parent call and preserve the failure. / 전체 기록을 저장하고 최초로 달라진 위임 호출을 찾는다. |

Keep live exports local until you have reviewed operator input, images and tool results for confidential information. / 작업 기록에는 지시문과 영상이 포함된다. 외부 공유 전 기밀 정보가 있는지 확인한다.
