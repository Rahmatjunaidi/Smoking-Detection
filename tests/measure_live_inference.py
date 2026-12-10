import io
import time

from fastapi.testclient import TestClient
from PIL import Image

from backend.app import app


def main():
    image = io.BytesIO()
    Image.new("RGB", (640, 480), "white").save(image, format="JPEG")
    payload = image.getvalue()
    with TestClient(app) as client:
        measurements = []
        for _ in range(3):
            started = time.perf_counter()
            response = client.post(
                "/api/detect",
                files={"file": ("frame.jpg", payload, "image/jpeg")},
            )
            measurements.append((round(time.perf_counter() - started, 3), response.status_code,
                                 response.json().get("processing_time_ms")))
    print("(request seconds, status, inference milliseconds):", measurements)


if __name__ == "__main__":
    main()
