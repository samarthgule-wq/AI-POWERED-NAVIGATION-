import base64
import unittest

import cv2
import numpy as np

from vision_engine import (
    analyze_camera_visibility,
    analyze_frame_quality,
    classify_hand_landmarks_py,
    decode_base64_bgr,
    detect_opencv_ground_hazards,
)


def make_base64_png(width: int = 320, height: int = 240, brightness: int = 128) -> str:
    img = np.full((height, width, 3), brightness, dtype=np.uint8)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def make_hand():
    return [{"x": 0.5, "y": 0.5, "z": 0.0} for _ in range(21)]


class PythonVisionEngineTests(unittest.TestCase):
    def test_decode_and_quality_analysis(self):
        b64 = make_base64_png(320, 240, 120)
        bgr = decode_base64_bgr(b64)
        self.assertEqual(bgr.shape, (240, 320, 3))
        bright, sharp, warn = analyze_frame_quality(bgr)
        self.assertAlmostEqual(bright, 120.0, delta=1.0)
        self.assertIsNotNone(warn)  # solid uniform image has zero sharpness

        # Textured sharp frame has high sharpness and no low-light warning
        noisy = np.random.default_rng(42).integers(40, 220, (240, 320, 3), dtype=np.uint8)
        b2, s2, w2 = analyze_frame_quality(noisy)
        self.assertGreater(b2, 50.0)
        self.assertGreater(s2, 100.0)
        self.assertIsNone(w2)

    def test_opencv_hazard_detection_ignores_plain_flat_surface(self):
        flat = np.full((240, 320, 3), 160, dtype=np.uint8)
        self.assertEqual(detect_opencv_ground_hazards(flat), [])

    def test_gesture_classifier_py(self):
        palm = make_hand()
        palm[0] = {"x": 0.5, "y": 0.85, "z": 0.0}
        palm[2] = {"x": 0.42, "y": 0.72, "z": 0.0}
        palm[3] = {"x": 0.35, "y": 0.65, "z": 0.0}
        palm[4] = {"x": 0.25, "y": 0.58, "z": 0.0}
        palm[5] = {"x": 0.44, "y": 0.60, "z": 0.0}
        palm[6] = {"x": 0.44, "y": 0.48, "z": 0.0}
        palm[7] = {"x": 0.44, "y": 0.39, "z": 0.0}
        palm[8] = {"x": 0.44, "y": 0.30, "z": 0.0}
        palm[9] = {"x": 0.50, "y": 0.58, "z": 0.0}
        palm[10] = {"x": 0.50, "y": 0.45, "z": 0.0}
        palm[11] = {"x": 0.50, "y": 0.35, "z": 0.0}
        palm[12] = {"x": 0.50, "y": 0.25, "z": 0.0}
        palm[13] = {"x": 0.56, "y": 0.60, "z": 0.0}
        palm[14] = {"x": 0.56, "y": 0.48, "z": 0.0}
        palm[15] = {"x": 0.56, "y": 0.39, "z": 0.0}
        palm[16] = {"x": 0.56, "y": 0.30, "z": 0.0}
        palm[17] = {"x": 0.62, "y": 0.64, "z": 0.0}
        palm[18] = {"x": 0.62, "y": 0.52, "z": 0.0}
        palm[19] = {"x": 0.62, "y": 0.44, "z": 0.0}
        palm[20] = {"x": 0.62, "y": 0.36, "z": 0.0}

        stop_res = classify_hand_landmarks_py(palm, motion_span_x=0.0)
        self.assertEqual(stop_res["gesture"], "Stop")
        self.assertFalse(stop_res["uncertain"])

        hello_res = classify_hand_landmarks_py(palm, motion_span_x=0.06)
        self.assertEqual(hello_res["gesture"], "Hello")

        empty = classify_hand_landmarks_py([])
        self.assertFalse(empty["handDetected"])

    def test_engine_detect_and_fastapi_handlers(self):
        import app
        from vision_engine import (
            HANDPOSE_MODEL_PATH,
            PALM_MODEL_PATH,
            PythonVisionEngine,
            YOLOX_MODEL_PATH,
        )

        img = np.full((360, 640, 3), 180, dtype=np.uint8)
        cv2.rectangle(img, (180, 60), (320, 320), (40, 60, 180), -1)
        ok, buf = cv2.imencode(".jpg", img)
        self.assertTrue(ok)
        b64 = base64.b64encode(buf.tobytes()).decode("ascii")

        offline_engine = PythonVisionEngine(lazy_download=False)
        obs = offline_engine.detect_obstacles(b64, specialized_scan=True)
        self.assertEqual(obs["width"], 640)
        self.assertEqual(obs["height"], 360)
        self.assertEqual(obs["engine"], "python-opencv-mediapipe")
        self.assertIsInstance(obs["detections"], list)

        hands = offline_engine.detect_hands(b64, motion_span_x=0.0)
        self.assertFalse(hands["handDetected"])
        self.assertEqual(hands["landmarks"], [])
        self.assertEqual(hands["engine"], "python-opencv-mediapipe")

        if YOLOX_MODEL_PATH.exists() and PALM_MODEL_PATH.exists() and HANDPOSE_MODEL_PATH.exists():
            app.engine.initialize_models()
            health = app.health()
            self.assertEqual(health["status"], "ok")
            self.assertTrue(health["models"]["objectDetectorReady"])
            self.assertTrue(health["models"]["handLandmarkerReady"])

            obs_res = app.detect_obstacles(app.ObstacleFrameRequest(image_base64=b64, specialized_scan=True))
            self.assertEqual(obs_res["width"], 640)
            self.assertIn("cameraGuidance", obs_res)
            hand_res = app.detect_hands(app.HandFrameRequest(image_base64=b64, motion_span_x=0.1))
            self.assertIn("handDetected", hand_res)

    def test_camera_visibility_and_angle_guidance(self):
        # Covered dark pocket or blocked lens
        dark = np.full((240, 320, 3), 8, dtype=np.uint8)
        vis_dark = analyze_camera_visibility(dark)
        self.assertEqual(vis_dark["status"], "BLOCKED")
        self.assertFalse(vis_dark["isUsable"])

        # Uniform warm skin finger pressing directly against lens
        finger = np.full((240, 320, 3), (110, 145, 195), dtype=np.uint8)
        vis_finger = analyze_camera_visibility(finger)
        self.assertEqual(vis_finger["status"], "BLOCKED")
        self.assertFalse(vis_finger["isUsable"])

        # Camera pointed upward toward bright featureless white ceiling
        ceiling = np.full((240, 320, 3), 235, dtype=np.uint8)
        ceiling[150:, :] = 190
        cv2.line(ceiling, (0, 175), (320, 175), (165, 165, 165), 1)
        vis_up = analyze_camera_visibility(ceiling)
        self.assertEqual(vis_up["status"], "POINTING_UP")
        self.assertFalse(vis_up["isUsable"])

        # Textured outdoor/indoor scene with obstacles visible -> OK
        scene = np.full((240, 320, 3), 150, dtype=np.uint8)
        cv2.rectangle(scene, (40, 30), (140, 210), (35, 70, 120), 3)
        cv2.rectangle(scene, (180, 20), (290, 200), (60, 130, 80), 3)
        cv2.line(scene, (0, 120), (320, 120), (25, 25, 25), 2)
        vis_ok = analyze_camera_visibility(scene, has_object_detections=True)
        self.assertEqual(vis_ok["status"], "OK")
        self.assertTrue(vis_ok["isUsable"])


if __name__ == "__main__":
    unittest.main()
