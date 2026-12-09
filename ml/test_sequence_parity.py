import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from sequence_features import (
    FRAME_FEATURE_SIZE,
    SEQUENCE_LENGTH,
    build_sequence,
    extract_frame_features,
)


@dataclass
class Landmark:
    x: float
    y: float
    z: float


def make_hand(wrist_x: float, wrist_y: float, wrist_z: float, scale: float, seed: int) -> list[dict]:
    rng = np.random.default_rng(seed)
    pts = [{"x": wrist_x, "y": wrist_y, "z": wrist_z}]
    for i in range(1, 21):
        angle = i * 0.25
        dx = float(np.cos(angle) * scale * (0.3 + 0.03 * i) + rng.normal(0, 0.004))
        dy = float(np.sin(angle) * scale * (0.3 + 0.03 * i) + rng.normal(0, 0.004))
        dz = float(rng.normal(0, 0.015 * scale))
        pts.append({"x": wrist_x + dx, "y": wrist_y + dy, "z": wrist_z + dz})
    return pts


def to_landmarks(hand: list[dict]) -> list[Landmark]:
    return [Landmark(p["x"], p["y"], p["z"]) for p in hand]


def make_sequence(n_frames: int, mode: str) -> list[list[list[dict]]]:
    seq: list[list[list[dict]]] = []
    for t in range(n_frames):
        if mode == "mixed" and t % 4 == 0:
            seq.append([])
        elif mode == "mixed" and t % 2 == 1:
            h1 = make_hand(0.28 + 0.005 * t, 0.62 - 0.003 * t, -0.01, 0.17, seed=100 + t)
            seq.append([h1])
        else:
            h_left = make_hand(0.22 + 0.004 * t, 0.65 - 0.002 * t, -0.02, 0.16, seed=200 + t)
            h_right = make_hand(0.74 - 0.003 * t, 0.58 + 0.002 * t, 0.02, 0.19, seed=300 + t)
            if t % 2 == 0:
                seq.append([h_left, h_right])
            else:
                seq.append([h_right, h_left])
    return seq


def main() -> None:
    specs = [
        ("short_padded_5_frames", 5, "two"),
        ("exact_30_frames_mixed", 30, "mixed"),
        ("long_trimmed_36_frames", 36, "two"),
    ]

    exported = []
    for name, n_frames, mode in specs:
        raw_seq = make_sequence(n_frames, mode)
        frame_vecs = [
            extract_frame_features([to_landmarks(h) for h in frame_hands])
            for frame_hands in raw_seq
        ]
        seq_arr, mask_arr = build_sequence(frame_vecs, SEQUENCE_LENGTH)
        assert seq_arr.shape == (SEQUENCE_LENGTH, FRAME_FEATURE_SIZE)
        assert mask_arr.shape == (SEQUENCE_LENGTH,)

        if n_frames < SEQUENCE_LENGTH:
            assert int(mask_arr.sum()) == n_frames
            assert np.allclose(seq_arr[n_frames:], 0.0)
        else:
            assert int(mask_arr.sum()) == SEQUENCE_LENGTH

        exported.append(
            {
                "name": name,
                "raw_frames": raw_seq,
                "expected_sequence": [float(v) for v in seq_arr.reshape(-1)],
                "expected_mask": [int(m) for m in mask_arr],
            }
        )
        print(
            f"  PASS {name}: raw={n_frames}, shape={seq_arr.shape}, "
            f"valid_mask={int(mask_arr.sum())}, traj_t0={[round(float(v), 4) for v in seq_arr[0, 131:135]]}"
        )

    out_path = Path(__file__).resolve().parent / "tests" / "sequence_parity.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(exported), encoding="utf-8")
    print(f"Exported {len(exported)} sequence parity cases to {out_path}")


if __name__ == "__main__":
    main()
