import io

import numpy as np
import torch
import unittest
from fastapi.testclient import TestClient
from PIL import Image
from ultralytics.engine.results import Boxes, Results

from backend import app as detection_app


class FakeModel:
    names = detection_app.EXPECTED_NAMES

    def __init__(self):
        self.predict_kwargs = None

    def predict(self, image, **kwargs):
        self.predict_kwargs = kwargs
        predictions = torch.tensor([
            [1, 1, 10, 10, 0.24, 1],  # person below its threshold
            [2, 2, 11, 11, 0.25, 1],  # person at its threshold
            [12, 2, 20, 10, 0.10, 0],  # cigarette at its threshold
            [22, 2, 30, 10, 0.14, 2],  # smoke below its threshold
            [32, 2, 40, 10, 0.15, 2],  # smoke at its threshold
        ])
        result = Results(np.zeros((48, 48, 3), dtype=np.uint8), "test.jpg", self.names)
        result.boxes = Boxes(predictions, (48, 48))
        return [result]


class DetectionThresholdTests(unittest.TestCase):
    def test_stream_frame_endpoint_uses_the_existing_detection_pipeline(self):
        fake_model = FakeModel()
        image_bytes = io.BytesIO()
        Image.new("RGB", (48, 48)).save(image_bytes, format="JPEG")

        original_model = detection_app.model
        try:
            with TestClient(detection_app.app) as client:
                detection_app.model = fake_model
                response = client.post(
                    "/api/stream/frame",
                    files={"file": ("stream-frame.jpg", image_bytes.getvalue(), "image/jpeg")},
                )
        finally:
            detection_app.model = original_model

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["counts"], {"person": 1, "smoke": 1, "cigarette": 1})
        self.assertEqual(response.json()["filename"], "stream-frame.jpg")

    def test_detect_applies_class_thresholds_before_returning_results(self):
        fake_model = FakeModel()
        image_bytes = io.BytesIO()
        Image.new("RGB", (48, 48)).save(image_bytes, format="JPEG")

        original_model = detection_app.model
        try:
            with TestClient(detection_app.app) as client:
                detection_app.model = fake_model
                response = client.post(
                    "/api/detect",
                    files={"file": ("test.jpg", image_bytes.getvalue(), "image/jpeg")},
                )
        finally:
            detection_app.model = original_model

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual([(item["class_name"], item["confidence"]) for item in body["detections"]], [
            ("person", 0.25),
            ("cigarette", 0.1),
            ("smoke", 0.15),
        ])
        self.assertEqual(body["counts"], {"person": 1, "smoke": 1, "cigarette": 1})
        self.assertEqual(body["display_counts"], {"Cigarette": 1, "Person": 1, "Smoke": 1})
        self.assertEqual(fake_model.predict_kwargs["conf"], 0.1)
        self.assertEqual(fake_model.predict_kwargs["imgsz"], 640)
        self.assertFalse(fake_model.predict_kwargs["agnostic_nms"])
        self.assertTrue(body["annotated_image"])


if __name__ == "__main__":
    unittest.main()
