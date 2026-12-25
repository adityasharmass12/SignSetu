import hashlib
import math
import urllib.request
from pathlib import Path

import numpy as np

LANDMARKS_PER_HAND = 21
COORDS_PER_LANDMARK = 3
HAND_FEATURE_SIZE = LANDMARKS_PER_HAND * COORDS_PER_LANDMARK
INTER_HAND_FEATURE_SIZE = 5
TOTAL_FEATURE_SIZE = HAND_FEATURE_SIZE * 2 + INTER_HAND_FEATURE_SIZE

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
)
MODEL_SHA256 = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"
DEFAULT_MODEL_PATH = Path(__file__).resolve().parent / "models" / "hand_landmarker.task"


def _verify_sha256(file_path: Path, expected_hex: str) -> None:
    digest = hashlib.sha256(file_path.read_bytes()).hexdigest()
    if digest != expected_hex:
        raise ValueError(
            f"SHA-256 mismatch for {file_path}: expected {expected_hex}, got {digest}"
        )


def ensure_hand_landmarker_model(model_path: Path = DEFAULT_MODEL_PATH) -> Path:
    if model_path.exists():
        _verify_sha256(model_path, MODEL_SHA256)
        return model_path
    model_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = model_path.with_suffix(".task.tmp")
    try:
        urllib.request.urlretrieve(MODEL_URL, tmp_path)
        _verify_sha256(tmp_path, MODEL_SHA256)
        tmp_path.replace(model_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
    return model_path


def _hand_scale(hand) -> float:
    wrist = hand[0]
    max_dist = 0.0
    for i in range(LANDMARKS_PER_HAND):
        dx = hand[i].x - wrist.x
        dy = hand[i].y - wrist.y
        dz = hand[i].z - wrist.z
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if dist > max_dist:
            max_dist = dist
    return max_dist if max_dist > 1e-6 else 1.0


def _write_normalized_hand(hand, scale: float, out: np.ndarray, offset: int) -> None:
    wrist = hand[0]
    for i in range(LANDMARKS_PER_HAND):
        base = offset + i * COORDS_PER_LANDMARK
        out[base] = (hand[i].x - wrist.x) / scale
        out[base + 1] = (hand[i].y - wrist.y) / scale
        out[base + 2] = (hand[i].z - wrist.z) / scale


def normalize_landmarks(hand_landmarks, handedness=None) -> np.ndarray:
    del handedness  # Ordering strictly uses raw wrist x, not handedness label.
    features = np.zeros(TOTAL_FEATURE_SIZE, dtype=np.float32)
    valid_hands = [h for h in hand_landmarks if len(h) >= LANDMARKS_PER_HAND]
    if not valid_hands:
        return features

    sorted_hands = sorted(valid_hands, key=lambda h: h[0].x)
    n_hands = min(len(sorted_hands), 2)
    scales: list[float] = []

    for i in range(n_hands):
        hand = sorted_hands[i]
        scale = _hand_scale(hand)
        scales.append(scale)
        _write_normalized_hand(hand, scale, features, i * HAND_FEATURE_SIZE)

    if n_hands == 2:
        wrist1 = sorted_hands[0][0]
        wrist2 = sorted_hands[1][0]
        avg_scale = (scales[0] + scales[1]) / 2.0

        dx = wrist2.x - wrist1.x
        dy = wrist2.y - wrist1.y
        dz = wrist2.z - wrist1.z

        features[126] = dx / avg_scale
        features[127] = dy / avg_scale
        features[128] = dz / avg_scale
        features[129] = math.sqrt(dx * dx + dy * dy + dz * dz) / avg_scale
        features[130] = 1.0

    return features
