# Sources, attribution and scope · 출처와 이용 범위

[English](../README.md) · [한국어](../README.ko.md)

## Evidence and methods · 데이터와 연구 방법

1. **Photographs and annotations.** Zian Yu, Yiming Zhang, Shuyou Zhang, Guodong Yi and Lemiao Qiu (2024). *Semi-supervised auxiliary learning for surface defect detection and segmentation of injection-molded products from small image datasets*. The International Journal of Advanced Manufacturing Technology, 131, 5243–5264. [DOI 10.1007/s00170-024-13275-7](https://doi.org/10.1007/s00170-024-13275-7) · [Data and citation at revision 6141bdc](https://github.com/ZianYuCode/SSAL/tree/6141bdcf2c962b902c5edc33b23e9558918bfaf6) · [CC0 1.0](../lab/inspection/SSAL-LICENSE.txt). Includes selected photographs, masks, resized views, silhouettes, an inventory of 201 images, evaluation tables and a fitted OpenCV forest. The lab's detector is a separate implementation. The 39 evaluation images are selected by image number divisible by five. Different views of the same physical object may occur across the split.

   사진과 주석에서 표본, 축소 영상, 외곽선, 이미지 목록과 평가표를 만들었다. 이 실습의 OpenCV 분류기는 별도로 학습했다. 사진 번호가 5의 배수인 39장을 평가용으로 분리했다. 동일한 실물의 다른 촬영 각도가 두 집합에 포함되었을 가능성이 있다.

2. **Production measurements.** Jonathan Lambers, Jakob Schüder and Jonas Krauß (2022). [Injection-Molding Production Data with Quality Labels, v2](https://doi.org/10.23728/b2share.4c5692b886db419180f716acf895bf06). SKZ and Fraunhofer IPA, ProBayes project, distributed via [B2SHARE](https://b2share.eudat.eu/records/k0v7s-jf859) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The lab selects columns of `dataset_V2.parquet`, adds recipe groups, derives evaluation tables and fits defect models. It retains the original labels. [Transformation](../lab/inspection/train_quality.py) · [Cycle extract](../lab/inspection/cycles.csv).

   생산 이력의 열을 선별하고 레시피 그룹을 추가했다. 평가표와 결함 모델을 생성했으며 원본 판정은 유지했다. 사진과 생산 이력은 서로 다른 제품에 관한 자료다. 부품 ID나 행 순서로 결합하지 않는다.

3. **Execution traces.** [250 px](../notebooks/traces/Qwen_Sorting_250.json) and [100 px](../notebooks/traces/Qwen_Sorting_100.json) use the same five photographs. [Part 20](../notebooks/traces/Part20.json) is a separate single-part demonstration from the ROS-based build pictured on the front page. [Policy handoffs](../notebooks/traces/Quality_handoffs.json) are historical failure and correction examples from a previous synthetic wrist scene. The studies in `notebooks/studies/study.json` and `notebooks/studies/matched.json` have different protocols. Their counts must stay separate. The archives are simulated executions, including the robot motion and process settings.

   재검사 범위 비교, 단일 부품 시연, 과거의 판정 오류, 공정변수 조절 실험은 각각 수집 조건이 다르다. 표본 수를 합산하지 않는다. 로봇 동작과 공정변수는 모두 가상 환경에서 실행했다.

## Equipment · 설비 형상

| Component | Source, revision and terms | Modifications |
|---|---|---|
| Press | [Innerscene 250 t injection moulding machine](https://www.innerscene.com/tools/library/3d-parts/injection-moulding-machine-250-t-with-dryer-and-sprue-picker-db0bd2c4) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Original GLB in `web/usd/imm.glb`. Separate guard and platen groups, display colors, Y-up USD and GLB. Scene scale 0.71. |
| UR5e | [Universal Robots ROS 2 description](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description/tree/d2d53bb3dd80ff343852c01464474fd2aee18453/meshes/ur5e) · [applicable scope](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description/blob/d2d53bb3dd80ff343852c01464474fd2aee18453/README.md#license) · [BSD-3-Clause](licenses/ur5e.txt) | Seven visual meshes, nominal offsets and rest transforms, grouped materials and simplified rendering. |
| 2F-85 | [ROS-Industrial Robotiq visualization](https://github.com/ros-industrial-attic/robotiq/tree/45196f6558fe8ba9d89bc8a105396c68c3e7e892/robotiq_2f_85_gripper_visualization) · [BSD](licenses/robotiq.txt) | Right and left finger frames, material grouping, millimetres to metres, USD and decimated GLB. |
| D455 | [RealSense ROS description](https://github.com/realsenseai/realsense-ros/tree/960306819f45006ca3f903aa046bed32c509679a/realsense2_description) · [Apache-2.0](licenses/realsense.txt) | Changed STL orientation and units. Added an optical face, lens detail, virtual viewing geometry and mount. |

The visual layers `UR5e.usdc`, `2F85.usdc` and `D455.usdc`, their corresponding GLBs and the embedded copies in the browser bundle have been modified as described above. [Input URLs and SHA-256 values](../web/usd/inputs.json) · [Conversion](../web/usd/robots.py) · [Browser export](../web/usd/prepare.py). No manufacturer endorsement or calibration is implied. The model names identify equipment types.

공개판과 강의판은 위 원본에서 변환한 동일 장비 파일을 사용한다. USD는 시각화용 형상이다. 로봇 관절과 가상 카메라의 동작은 브라우저에서 계산한다. 실제 카메라의 노이즈나 깊이 측정, 동역학, 충돌 안전성을 검증한 모델은 아니다.

## Software and citation · 소프트웨어와 인용

[Qwen Code subagents](https://qwenlm.github.io/qwen-code-docs/en/users/features/sub-agents/) · [Native agent tool](https://qwenlm.github.io/qwen-code-docs/en/developers/tools/task/) · [Model Context Protocol](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) · [OpenUSD](https://openusd.org/release/index.html)

Browser dependencies and fonts retain their [notices](licenses). Qwen Code and model weights are installed separately. The reference model name is a serving identifier, with no archived weights or model digest. For a replication, record the exact weights or hosted revision if available. The citation metadata identifies the repository maintainer by GitHub handle. The individual data and asset terms above apply to their respective components. No blanket software license is declared for original project files.

브라우저 라이브러리와 글꼴의 고지는 [licenses](licenses)에 있다. Qwen Code와 모델 가중치는 별도 설치한다. 기록된 모델 이름은 서버의 식별자이며 가중치 해시는 보관하지 않았다. 연구에서 재현할 때 가능한 경우 모델 리비전과 가중치 해시를 기록한다. [CITATION.cff](../CITATION.cff)는 GitHub 계정으로 저장소를 식별한다. 데이터와 에셋의 이용 조건은 각 항목별로 적용된다. 프로젝트 자체 코드의 일괄 라이선스는 지정하지 않았다.
