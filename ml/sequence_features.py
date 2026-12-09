import json
from pathlib import Path

import numpy as np

from normalize import (
    HAND_FEATURE_SIZE,
    LANDMARKS_PER_HAND,
    TOTAL_FEATURE_SIZE,
    normalize_landmarks,
)

ML_DIR = Path(__file__).resolve().parent
WORDS_CONFIG_PATH = ML_DIR / "config" / "words.json"


def load_words_config() -> dict:
    return json.loads(WORDS_CONFIG_PATH.read_text(encoding="utf-8"))


_CFG = load_words_config()
WRIST_TRAJECTORY_SIZE = 4
FRAME_FEATURE_SIZE = TOTAL_FEATURE_SIZE + WRIST_TRAJECTORY_SIZE
SEQUENCE_LENGTH = int(_CFG["sequence_length"])
SEQUENCE_FPS = int(_CFG["sample_fps"])
IDLE_WORD_LABEL = str(_CFG["idle_label"])
WORD_LABELS: list[str] = list(_CFG["words"])


def extract_frame_features(hand_landmarks, handedness=None) -> np.ndarray:
    out = np.zeros(FRAME_FEATURE_SIZE, dtype=np.float32)
    base = normalize_landmarks(hand_landmarks, handedness)
    out[:TOTAL_FEATURE_SIZE] = base

    valid_hands = [h for h in hand_landmarks if len(h) >= LANDMARKS_PER_HAND]
    if not valid_hands:
        return out

    sorted_hands = sorted(valid_hands, key=lambda h: h[0].x)
    count = min(len(sorted_hands), 2)
    for i in range(count):
        wrist = sorted_hands[i][0]
        out[TOTAL_FEATURE_SIZE + i * 2] = wrist.x
        out[TOTAL_FEATURE_SIZE + i * 2 + 1] = wrist.y

    return out


def frame_has_hand(frame: np.ndarray) -> bool:
    hand_slice = frame[: HAND_FEATURE_SIZE * 2]
    return float(np.dot(hand_slice, hand_slice)) > 1e-8


def build_sequence(
    frames: list[np.ndarray] | np.ndarray,
    target_length: int = SEQUENCE_LENGTH,
) -> tuple[np.ndarray, np.ndarray]:
    frame_list = list(frames)
    if len(frame_list) > target_length:
        frame_list = frame_list[-target_length:]

    data = np.zeros((target_length, FRAME_FEATURE_SIZE), dtype=np.float32)
    mask = np.zeros(target_length, dtype=np.int32)

    for t, frame in enumerate(frame_list):
        arr = np.asarray(frame, dtype=np.float32)
        n = min(len(arr), FRAME_FEATURE_SIZE)
        data[t, :n] = arr[:n]
        mask[t] = 1

    return data, mask
