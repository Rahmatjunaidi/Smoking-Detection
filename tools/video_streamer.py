"""Stream frames from a prepared local video file to the detection API."""

import argparse
import time
from pathlib import Path

import cv2
import requests


def stream_video(video_path: Path, api_url: str, fps: float, loop: bool, max_width: int = 1920) -> None:
    interval = 1 / fps
    while True:
        capture = cv2.VideoCapture(str(video_path))
        if not capture.isOpened():
            raise RuntimeError(f"Tidak dapat membuka video: {video_path}")

        try:
            while True:
                started = time.monotonic()
                ok, frame = capture.read()
                if not ok:
                    break

                scale = min(1, max_width / max(frame.shape[1], frame.shape[0]))
                if scale < 1:
                    frame = cv2.resize(frame, (round(frame.shape[1] * scale), round(frame.shape[0] * scale)))
                encoded, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                if not encoded:
                    continue

                try:
                    response = requests.post(
                        f"{api_url.rstrip('/')}/api/stream/frame",
                        files={"file": ("stream-frame.jpg", jpeg.tobytes(), "image/jpeg")},
                        timeout=30,
                    )
                    response.raise_for_status()
                    print(response.json(), flush=True)
                except requests.RequestException as exc:
                    print(f"Gagal mengirim frame: {exc}", flush=True)

                time.sleep(max(0, interval - (time.monotonic() - started)))
        finally:
            capture.release()

        if not loop:
            break
        print("Video selesai; mulai ulang dari awal.", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Kirim frame video lokal ke backend deteksi.")
    parser.add_argument("video", type=Path, help="Path video lokal yang sudah disiapkan")
    parser.add_argument("--api", default="http://127.0.0.1:8000", help="URL backend API")
    parser.add_argument("--fps", type=float, default=5, help="Frame per detik yang dikirim (default: 5)")
    parser.add_argument("--width", type=int, default=1920, help="Batas resolusi sisi terpanjang (default: 1920)")
    parser.add_argument("--loop", action="store_true", help="Ulangi video setelah selesai")
    args = parser.parse_args()
    if not args.video.is_file():
        parser.error(f"File video tidak ditemukan: {args.video}")
    if args.fps <= 0 or args.fps > 30:
        parser.error("--fps harus lebih besar dari 0 dan maksimal 30")
    if args.width < 640 or args.width > 3840:
        parser.error("--width harus antara 640 dan 3840")
    stream_video(args.video, args.api, args.fps, args.loop, args.width)


if __name__ == "__main__":
    main()
