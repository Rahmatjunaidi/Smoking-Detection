from __future__ import annotations

import io
import time
import base64
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from ultralytics import YOLO
from ultralytics.utils.plotting import Annotator, colors

MODEL_PATH = Path(__file__).parent / "models" / "best.pt"
EXPECTED_NAMES = {0: "cigarette", 1: "person", 2: "smoke"}
DISPLAY_NAMES = {0: "Cigarette", 1: "Person", 2: "Smoke"}
CONFIDENCE_THRESHOLDS = {"person": 0.25, "cigarette": 0.10, "smoke": 0.15}
MIN_CONFIDENCE = min(CONFIDENCE_THRESHOLDS.values())
MAX_IMAGE_BYTES = 12 * 1024 * 1024

app = FastAPI(title="Smoking Detection API", description="API analisis indikasi aktivitas merokok di dalam ruangan berdasarkan deteksi manusia dan asap.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

model: YOLO | None = None
latest_stream_frame: dict | None = None


def load_model() -> YOLO:
    if not MODEL_PATH.is_file():
        raise RuntimeError(f"Model tidak ditemukan: {MODEL_PATH}")
    loaded = YOLO(str(MODEL_PATH))
    names = loaded.names
    normalized = {int(key): value for key, value in names.items()}
    if normalized != EXPECTED_NAMES:
        raise RuntimeError(f"Pemetaan kelas model tidak sesuai: {normalized!r}")
    return loaded


@app.on_event("startup")
def startup() -> None:
    global model
    model = load_model()
    model.predict(np.zeros((320, 320, 3), dtype=np.uint8), imgsz=320, conf=MIN_CONFIDENCE,
                  agnostic_nms=False, verbose=False)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok" if model is not None else "memuat",
        "classes": {str(key): value for key, value in EXPECTED_NAMES.items()},
        "display_classes": {str(key): value for key, value in DISPLAY_NAMES.items()},
    }


@app.get("/api/stream/latest")
def stream_latest() -> dict:
    return latest_stream_frame or {"status": "waiting"}


@app.post("/api/stream/frame")
@app.post("/api/detect")
async def detect(file: UploadFile = File(...)) -> dict:
    global latest_stream_frame
    global model
    if model is None:
        try:
            model = load_model()
        except Exception as exc:
            raise HTTPException(status_code=503, detail="Model belum dapat dimuat.") from exc
    if file.content_type not in {"image/jpeg", "image/png"}:
        raise HTTPException(status_code=415, detail="Format file tidak didukung. Gunakan JPG, JPEG, atau PNG.")
    contents = await file.read(MAX_IMAGE_BYTES + 1)
    if len(contents) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran gambar maksimal 12 MB.")
    try:
        image = Image.open(io.BytesIO(contents)).convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="Gagal membaca gambar. Silakan pilih gambar lain.") from exc

    started = time.perf_counter()
    try:
        # Ultralytics performs class-aware NMS (agnostic_nms=False), so boxes
        # from different classes cannot suppress each other. Use the lowest
        # threshold for candidate generation, then apply each class threshold.
        result = model.predict(image, imgsz=320, conf=MIN_CONFIDENCE, agnostic_nms=False, verbose=False)[0]
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Terjadi kesalahan saat melakukan deteksi.") from exc
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    detections = []
    counts = {"person": 0, "smoke": 0, "cigarette": 0}
    annotated = cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2BGR)
    annotator = Annotator(annotated)
    if result.boxes is not None:
        for box in result.boxes:
            class_id = int(box.cls.item())
            class_name = EXPECTED_NAMES.get(class_id)
            confidence = float(box.conf.item())
            if class_name is None or confidence < CONFIDENCE_THRESHOLDS[class_name]:
                continue
            counts[class_name] += 1
            x1, y1, x2, y2 = (round(float(value), 2) for value in box.xyxy[0].tolist())
            annotator.box_label((x1, y1, x2, y2), f"{DISPLAY_NAMES[class_id]} {confidence:.2f}", color=colors(class_id, True))
            detections.append({
                "class_id": class_id,
                "class_name": class_name,
                "display_name": DISPLAY_NAMES[class_id],
                "confidence": round(confidence, 4),
                "bounding_box": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
            })
    encoded_image = base64.b64encode(cv2.imencode(".jpg", annotator.result())[1]).decode("ascii")
    display_counts = {
        "Cigarette": counts["cigarette"],
        "Person": counts["person"],
        "Smoke": counts["smoke"],
    }
    response = {"filename": file.filename, "image": {"width": image.width, "height": image.height},
            "counts": counts, "display_counts": display_counts, "detections": detections, "confidence_thresholds": CONFIDENCE_THRESHOLDS, "processing_time_ms": elapsed_ms,
            "annotated_image": encoded_image}
    if file.filename == "stream-frame.jpg":
        latest_stream_frame = {"status": "live", **response, "updated_at": time.time()}
    return response
