import unittest
from unittest.mock import patch

from tools.video_streamer import stream_video


class VideoStreamerTests(unittest.TestCase):
    @patch("tools.video_streamer.cv2.VideoCapture")
    def test_fails_clearly_when_video_cannot_be_opened(self, capture_factory):
        capture_factory.return_value.isOpened.return_value = False
        with self.assertRaisesRegex(RuntimeError, "Tidak dapat membuka video"):
            stream_video("missing.mp4", "http://127.0.0.1:8000", 5, False)


if __name__ == "__main__":
    unittest.main()
