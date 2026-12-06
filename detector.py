"""Local CPU vehicle detection using the official YOLOX-S ONNX export."""
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from time import perf_counter
import math
import threading

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
WEIGHTS = ROOT / "weights" / "yolox_s.onnx"
INPUT = 640
TILE = 512
OVERLAP = 128
CONFIDENCE = 0.30
NMS_IOU = 0.45
MATCH_IOU = 0.35
CAR_CLASSES = {2: "car", 5: "bus", 7: "truck"}
MODEL = "YOLOX-S · COCO"
_LOCK = threading.Lock()


@dataclass(frozen=True)
class Detection:
    box: tuple[float, float, float, float]
    confidence: float
    label: str


def tile_starts(length, size=TILE, overlap=OVERLAP):
    if length <= size:
        return [0]
    intervals = math.ceil((length - size) / (size - overlap))
    return [round(i * (length - size) / intervals) for i in range(intervals + 1)]


def remap_box(box, left, top, width, height):
    """Translate crop pixels and normalize against the displayed full image."""
    x1, y1, x2, y2 = box
    return tuple(max(0.0, min(1.0, value)) for value in (
        (x1 + left) / width, (y1 + top) / height,
        (x2 + left) / width, (y2 + top) / height,
    ))


def iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    intersection = max(0, x2 - x1) * max(0, y2 - y1)
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    union = area_a + area_b - intersection
    return intersection / union if union else 0.0


def deduplicate(detections, threshold=NMS_IOU):
    """Class-agnostic NMS because this is one combined vehicle count."""
    kept = []
    for candidate in sorted(detections, key=lambda d: -d.confidence):
        if all(iou(candidate.box, winner.box) <= threshold for winner in kept):
            kept.append(candidate)
    return kept


def compare(baseline, improved):
    """Assign one-to-one correspondences greedily by decreasing IoU."""
    candidates = []
    for i, first in enumerate(baseline):
        for j, second in enumerate(improved):
            overlap = iou(first.box, second.box)
            if overlap >= MATCH_IOU:
                candidates.append((-overlap, i, j))
    paired_baseline, paired_improved = {}, {}
    for _, i, j in sorted(candidates):
        if i not in paired_baseline and j not in paired_improved:
            paired_baseline[i], paired_improved[j] = j, i

    def serialize(detections, prefix, pairs, other, unmatched):
        return [
            {
                "id": f"{prefix}{i}",
                "box": [round(value, 6) for value in d.box],
                "confidence": round(d.confidence, 4),
                "label": d.label,
                "status": "shared" if i in pairs else unmatched,
                "pair": f"{other}{pairs[i]}" if i in pairs else None,
            }
            for i, d in enumerate(detections)
        ]

    return (
        serialize(baseline, "b", paired_baseline, "i", "baseline-only"),
        serialize(improved, "i", paired_improved, "b", "tile-only"),
    )


@lru_cache(maxsize=1)
def session():
    import onnxruntime as ort

    if not WEIGHTS.is_file():
        raise FileNotFoundError("Model weights are missing. Run python scripts/fetch_model.py.")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    return ort.InferenceSession(str(WEIGHTS), options, providers=["CPUExecutionProvider"])


def make_grid():
    grid, strides = [], []
    for stride in (8, 16, 32):
        y, x = np.mgrid[:INPUT // stride, :INPUT // stride]
        grid.append(np.stack((x, y), axis=-1).reshape(-1, 2))
        strides.append(np.full((x.size, 1), stride))
    return np.concatenate(grid), np.concatenate(strides)


GRID, STRIDES = make_grid()
CLASS_IDS = np.array(list(CAR_CLASSES))


def proposals(image, *, confidence=CONFIDENCE, classes=CAR_CLASSES):
    width, height = image.size
    ratio = min(INPUT / width, INPUT / height)
    resized_width, resized_height = max(1, int(width * ratio)), max(1, int(height * ratio))
    resized = image.resize((resized_width, resized_height), Image.Resampling.BILINEAR)
    canvas = np.full((INPUT, INPUT, 3), 114, dtype=np.float32)
    canvas[:resized_height, :resized_width] = np.asarray(resized)[:, :, ::-1]
    tensor = np.ascontiguousarray(canvas.transpose(2, 0, 1)[None])
    model = session()
    output = model.run(None, {model.get_inputs()[0].name: tensor})[0][0]

    class_ids = CLASS_IDS if classes is CAR_CLASSES else np.array(list(classes))
    vehicle_scores = output[:, class_ids + 5] * output[:, 4, None]
    best_classes = vehicle_scores.argmax(axis=1)
    best_scores = vehicle_scores[np.arange(len(output)), best_classes]
    indices = np.flatnonzero(best_scores >= confidence)
    centers = (output[indices, :2] + GRID[indices]) * STRIDES[indices]
    half = np.exp(output[indices, 2:4]) * STRIDES[indices] / 2
    corners = np.hstack((centers - half, centers + half))
    corners /= [resized_width / width, resized_height / height] * 2
    corners = np.clip(corners, 0, [width, height, width, height])

    return [
        Detection(tuple(box), float(best_scores[index]), classes[class_ids[best_classes[index]]])
        for index, box in zip(indices, corners) if box[2] > box[0] and box[3] > box[1]
    ]


def predict(image):
    return deduplicate(proposals(image))


def analyze(image, profile="aerial"):
    width, height = image.size
    # A single session is shared. One scene at a time bounds CPU and RAM.
    with _LOCK:
        started = perf_counter()
        baseline = [
            Detection(remap_box(d.box, 0, 0, width, height), d.confidence, d.label)
            for d in predict(image)
        ]
        baseline_ms = round((perf_counter() - started) * 1000)
        from aerial_detector import cars_and_vehicles, top_down_cars
        started = perf_counter()
        if profile == "nadir":
            improved, tiles = top_down_cars(image)
            baseline = [d for d in baseline if d.label == "car"]
        else:
            improved, tiles = cars_and_vehicles(image), 1
        tile_ms = round((perf_counter() - started) * 1000)
    before, after = compare(baseline, improved)
    return {
        "width": width, "height": height, "model": ("YOLOX-S / RT-DETRv4-S Top-down (experimental)" if profile == "nadir" else "YOLOX-S baseline / RT-DETRv4-S aerial (experimental)"), "profile": profile,
        "baseline": {"count": len(before), "detections": before, "ms": baseline_ms},
        "improved": {"count": len(after), "detections": after, "ms": tile_ms, "tiles": tiles},
    }
