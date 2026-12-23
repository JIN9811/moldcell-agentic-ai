# MoldCell | Inspection validation

This folder tests inspection on real part data independently of the virtual press. Open **Inspection_validation.ipynb** in JupyterLab and run all cells. The saved outputs are available offline. On a fresh machine use Python 3.12 or 3.13, install the dependencies with `python -m pip install -r requirements.txt`, then launch `python -m jupyter lab Inspection_validation.ipynb`.

## Connecting measurements

Start the optional MCP server over stdio with `python inspection_mcp.py`. Use that Python executable and an absolute server script path in the MCP client. This server provides inspection tools only. The simulator retains its own camera and rules.

- **localize_flash** accepts frame IDs 70, 95 or 60, or `current`. For current, set the server environment variable `MOLDCELL_FRAME` to a JPEG or PNG supplied by the camera process. Each call reads the file, computes its digest and locates candidate regions in a 384 by 288 grid. Boxes are x, y, width and height from the upper left, in grid pixels. For in-memory acquisition, pass an 8-bit OpenCV BGR frame to `flash.locate(frame)`. Maintain the calibrated crop, aspect ratio and orientation. The result includes no pass decision.
- **inspect_shell** reads the external file configured as `MOLDCELL_SNAPSHOT`. Supply JSON with a `cycle` identifier and a `measurements` object containing the twelve numeric fields listed in `quality.CHANNELS`. The scale measures grams, the six CV dimensions are in mm, and the five first-frame thermal measurements are in degrees Celsius. The fitted forests cover the ProBayes shell geometry only. A tree vote fraction above 0.5 raises a flag. The scores are uncalibrated. Do not use the full fit on the training rows to measure quality.
- **replay_shell** accepts a published machine cycle ID, such as 18596, and returns its stored out-of-group scores. It does not read a live machine.
- **flash_call.json** records the tool name, arguments and actual reply from local Gemma 4 31B via Qwen Code. The notebook independently repeats that MCP call and verifies the complete reply. The language model selected the tool. OpenCV produced the segmentation.

The host must capture complete frames and synchronize measurements to the same part. The file interfaces assume an external acquisition driver publishes complete files atomically. They do not check freshness, camera pose, material or part identity. No physical camera, PLC, press or robot was connected. Evaluating measurement repeatability on the target fixture, testing independent good and defective production lots, and validating a reject threshold remain open.

## Provenance and audit

**Flash.** Zian Yu, Yiming Zhang, Shuyou Zhang, Guodong Yi and Lemiao Qiu (2024), [SSAL](https://github.com/ZianYuCode/SSAL/tree/6141bdcf2c962b902c5edc33b23e9558918bfaf6), *The International Journal of Advanced Manufacturing Technology*, 131, 5243–5264. The repository carries [CC0 1.0](https://github.com/ZianYuCode/SSAL/blob/main/LICENSE). The package contains three unmodified test photographs and masks, a derived pixel inventory, a fitted forest and evaluation results. ID multiples of five form the test set. All 201 decoded images have distinct pixel hashes and a corresponding nonempty mask. Nonzero annotation values were treated as foreground, including a value of two in 88_3648_2736. Results are for held-out photographs. Identical physical objects in different poses cannot be ruled out. The 384 by 288 reference mask uses at least 50 percent foreground area per cell. Components under eight predicted grid pixels are removed. See the saved examples for boundary errors.

**Process quality.** Jonathan Lambers, Jakob Schüder and Jonas Krauß (2022), [Injection-Molding Production Data with Quality Labels](https://b2share.eudat.eu/records/k0v7s-jf859), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes consist of a column subset from dataset_V2.parquet, derived recipe groups, an evaluation table and two fitted models. The original manual labels remain unchanged. A group combines material and all ten recorded SET variables, treating missing values consistently. The 47 nominal experimental points yield 45 distinct combinations for evaluation. MachineCycleID is unique. Filenames have repeats, so image filenames do not serve as join keys. Omitted dimensions include zero readings and incomplete channels. Each test group is excluded from its own training data. These predictions use inspection features acquired after molding. They do not identify causal process changes.

## Rebuild

The packaged models used OpenCV 4.12.0.88 with NumPy 2.2.6. The notebook was also checked with OpenCV 4.14.0.94. Use the original versions when comparing exact tree outputs. Install pyarrow to rebuild from Parquet. Run the following commands from this folder. The full external downloads are optional for the notebook.

```bash
git clone https://github.com/ZianYuCode/SSAL.git
git -C SSAL checkout 6141bdcf2c962b902c5edc33b23e9558918bfaf6
python audit_images.py SSAL
python train_flash.py SSAL
curl --fail --location 'https://b2share.eudat.eu/api/records/k0v7s-jf859/files/dataset_V2.parquet/content' -o dataset_V2.parquet
python train_quality.py dataset_V2.parquet
```

To repeat the grouped analysis on the included data run `python train_quality.py` in a copy of this folder. Rebuilding overwrites model artifacts and CSV outputs. Version differences can change the exact score and the ranking of the three illustrative frames.
