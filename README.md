# SkyCount — Experimental Aerial Model

This is a **separate** build. It compares the full-image COCO YOLOX-S baseline with an aerial-trained RT-DETRv4-S pass. It does not replace the original release. **The >90% automatic count target has not been met.**

## Run on Windows

1. Extract this archive. Confirm `weights/skycount-rtdetrv4s-960.onnx` is present.
2. Run in PowerShell, from the folder containing `app.py`:

~~~powershell
python -m venv .venv
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install -r requirements.txt
& $python scripts/fetch_model.py
& $python -m uvicorn app:app --host 127.0.0.1 --port 8767
~~~

3. Open http://127.0.0.1:8767/. Upload `static/sample.jpg` for a live in-scope example. Choose **Cars only**, switch to **Compare**, and check/edit the candidates. The bundled India photo is a difficult street-angle stress test, not a top-down benchmark.

Alternatively open `SkyCount-Aerial-Offline.html` for the cached, labeled demo; it does not run inference on new images. JPEG, PNG and WebP are accepted in the live app.

## What actually improved

- 16 previous-test VisDrone frames (distinct from our calibration images, but possible source overlap with the checkpoint's development): the aerial detector reached **79.5% mean per-frame count agreement**, **85.4% precision** and **80.3% recall** at IoU 0.5. Released YOLOX-S tiled reached **56.3%**, **66.6%**, and **43.1%** respectively.
- Four separate UAVDT bird-view test sequences: **85.4% mean count agreement**. It matched three totals, but the crowded fourth scene was 130 predictions versus 82 labeled track cars. Overall box precision was **42.9%**, so exact totals are not sufficient evidence.
- The exact Bengaluru demo JPEG: **57** predictions versus 49 definite marks and 12 unresolved from one visual review. **37** definite centers matched, compared with **17** matched by 26 released tiled predictions. This is point matching, not IoU. Predictions overlapping unresolved objects are not automatically confirmed.

Count agreement = max(0, 1 − |prediction count − reference count| / reference count); averages weight images equally. Do not combine counts across frames to claim accuracy.

## Credits

[Checkpoint](https://huggingface.co/dronefreak/visdrone-rtdetrv4-s), publisher declares Apache 2.0. [Upstream implementation](https://github.com/AIMIA-PKU/RT-DETRv4), pinned at be440e87ca85927404e739c2dee17c502cd09939. The checkpoint repository revision is 31dbb7cf70fd92525502d1ce688c4f3be5749a89. Model checkpoint SHA-256: 591a06cc2aaab4287d9affc0fabdca4f9ce675954de7ff23a93e76553a127161. The ONNX SHA-256 is 541c094d6dc44eed951f6aaf7b340adf9d98ce0ac4759e89f64bd33c0d030408. Original checkpoint author: dronefreak. ONNX export fixes one RGB image at 960×960 and uses the original model's preprocessing and labels. No Meta DINOv3 weights are included; DINOv3 is acknowledged as the training-only teacher. No VisDrone/UAVDT images are distributed in the benchmark files. See `CREDITS.md` for the bundled demo-image licenses.

The earlier benchmark and engineering brief apply to the original YOLOX-S build; do not use them as metrics for this experimental build.

## Straight-down mode (same downloadable app)

Set **Upload mode → Straight-down (experimental)** before choosing a true top-down photograph. This counts passenger cars only, comparing the original full-image baseline with the same 960 px overlapping crops, rotated second pass and deduplication used in the benchmark. It preserves source dimensions up to a 3,072 px long edge and uses a frozen 0.42 confidence threshold. Use the regular aerial model for images taken at an angle. Straight-down mode takes longer, and the offline preview cannot run it on new images.

Four Potsdam frames were used to choose the settings. Two other labeled Potsdam frames, not used in calibration, then measured **94.5% mean count agreement** (172 predicted / 173 labeled and 146 predicted / 163 labeled); point-matching precision was **89.9%** and recall **85.1%**. This is a small top-down result, not a claim of 90%+ on all images or Indian traffic. See the accompanying accuracy report for other datasets.
