import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from normalize import TOTAL_FEATURE_SIZE, normalize_landmarks


@dataclass
class Landmark:
    x: float
    y: float
    z: float


def make_hand(wrist_x: float, wrist_y: float, wrist_z: float, scale: float, seed: int) -> list[dict]:
    rng = np.random.default_rng(seed)
    pts = [{"x": wrist_x, "y": wrist_y, "z": wrist_z}]
    for i in range(1, 21):
        angle = i * 0.28
        dx = float(np.cos(angle) * scale * (0.3 + 0.03 * i) + rng.normal(0, 0.005))
        dy = float(np.sin(angle) * scale * (0.3 + 0.03 * i) + rng.normal(0, 0.005))
        dz = float(rng.normal(0, 0.02 * scale))
        pts.append({"x": wrist_x + dx, "y": wrist_y + dy, "z": wrist_z + dz})
    return pts


def to_landmarks(hand: list[dict]) -> list[Landmark]:
    return [Landmark(p["x"], p["y"], p["z"]) for p in hand]


def main() -> None:
    hand_left = make_hand(0.24, 0.65, -0.02, scale=0.18, seed=10)
    hand_right = make_hand(0.73, 0.58, 0.03, scale=0.22, seed=20)

    cases = [
        {"name": "zero_hands", "landmarks": []},
        {"name": "one_hand", "landmarks": [hand_left]},
        {"name": "two_hands_left_first", "landmarks": [hand_left, hand_right]},
        {"name": "two_hands_right_first_swapped", "landmarks": [hand_right, hand_left]},
        {
            "name": "degenerate_zero_scale",
            "landmarks": [[{"x": 0.4, "y": 0.5, "z": 0.0} for _ in range(21)]],
        },
    ]

    exported = []
    vectors = {}
    for case in cases:
        lm_objs = [to_landmarks(h) for h in case["landmarks"]]
        vec = normalize_landmarks(lm_objs)
        assert vec.shape == (TOTAL_FEATURE_SIZE,), f"Unexpected shape: {vec.shape}"
        assert not np.isnan(vec).any(), f"NaN in case {case['name']}"
        vectors[case["name"]] = vec
        exported.append(
            {
                "name": case["name"],
                "landmarks": case["landmarks"],
                "expected": [float(v) for v in vec],
            }
        )

    assert np.allclose(
        vectors["two_hands_left_first"],
        vectors["two_hands_right_first_swapped"],
        atol=1e-7,
    ), "Hand order invariance failed!"
    assert np.allclose(vectors["zero_hands"], 0.0), "Zero hands should be all zeros!"
    assert np.allclose(vectors["one_hand"][63:], 0.0), "One hand second slot + inter-hand should be zero!"
    assert vectors["two_hands_left_first"][130] == 1.0, "has_two_hands flag must be 1.0!"

    out_path = Path(__file__).resolve().parent / "tests" / "normalize_parity.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(exported, indent=2), encoding="utf-8")

    print(f"Exported {len(exported)} parity test vectors (dim={TOTAL_FEATURE_SIZE}) to {out_path}")
    for c in exported:
        arr = np.array(c["expected"], dtype=np.float32)
        print(
            f"  PASS {c['name']}: len={len(arr)}, "
            f"inter_hand={[round(float(v), 5) for v in arr[126:131]]}"
        )


if __name__ == "__main__":
    main()
