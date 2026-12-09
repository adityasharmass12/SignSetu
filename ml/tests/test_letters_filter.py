import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import pandas as pd

ML_DIR = Path(__file__).resolve().parents[1]
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from letters_config import (  # noqa: E402
    filter_by_expected_hands,
    is_hand_count_accepted,
    load_letters_config,
    report_none_sample_count,
)
from merge_own import FEATURE_COLS, merge_own_csvs  # noqa: E402


class TestLettersFilter(unittest.TestCase):
    def setUp(self) -> None:
        self.cfg = load_letters_config()

    def test_config_groups_match_spec(self) -> None:
        for lbl in ["A", "D", "E", "K", "M", "T", "X", "Z"]:
            self.assertEqual(self.cfg[lbl], [2], lbl)
        for lbl in ["B", "F", "G", "H", "J", "N", "P", "Q", "R", "S", "W", "Y"]:
            self.assertEqual(self.cfg[lbl], [1, 2], lbl)
        for lbl in ["C", "I", "L", "O", "U", "V"]:
            self.assertEqual(self.cfg[lbl], [1], lbl)
        self.assertEqual(self.cfg["NONE"], "any")

    def test_is_hand_count_accepted(self) -> None:
        self.assertFalse(is_hand_count_accepted("A", 1, self.cfg))
        self.assertTrue(is_hand_count_accepted("A", 2, self.cfg))
        self.assertTrue(is_hand_count_accepted("B", 1, self.cfg))
        self.assertTrue(is_hand_count_accepted("B", 2, self.cfg))
        self.assertTrue(is_hand_count_accepted("C", 1, self.cfg))
        self.assertFalse(is_hand_count_accepted("C", 2, self.cfg))
        self.assertTrue(is_hand_count_accepted("NONE", 1, self.cfg))
        self.assertTrue(is_hand_count_accepted("NONE", 2, self.cfg))
        self.assertFalse(is_hand_count_accepted("NONE", 0, self.cfg))

    def test_filter_drops_only_outside_accepted_list(self) -> None:
        df = pd.DataFrame(
            [
                {"label": "A", "n_hands": 0},
                {"label": "A", "n_hands": 1},
                {"label": "A", "n_hands": 2},
                {"label": "B", "n_hands": 0},
                {"label": "B", "n_hands": 1},
                {"label": "B", "n_hands": 2},
                {"label": "C", "n_hands": 0},
                {"label": "C", "n_hands": 1},
                {"label": "C", "n_hands": 2},
                {"label": "NONE", "n_hands": 0},
                {"label": "NONE", "n_hands": 1},
                {"label": "NONE", "n_hands": 2},
            ]
        )
        buf = io.StringIO()
        with redirect_stdout(buf):
            filtered, dropped = filter_by_expected_hands(
                df, self.cfg, "unit_test", allow_empty_class=False
            )

        self.assertEqual(dropped["A"], 2)
        self.assertEqual(dropped["B"], 1)
        self.assertEqual(dropped["C"], 2)
        self.assertEqual(dropped["NONE"], 0)
        self.assertEqual(
            filtered[["label", "n_hands"]].to_dict("records"),
            [
                {"label": "A", "n_hands": 2},
                {"label": "B", "n_hands": 1},
                {"label": "B", "n_hands": 2},
                {"label": "C", "n_hands": 1},
                {"label": "NONE", "n_hands": 0},
                {"label": "NONE", "n_hands": 1},
                {"label": "NONE", "n_hands": 2},
            ],
        )

    def test_filter_refuses_silent_whole_class_drop(self) -> None:
        df = pd.DataFrame(
            [
                {"label": "A", "n_hands": 1},
                {"label": "C", "n_hands": 1},
            ]
        )
        with self.assertRaises(ValueError):
            with redirect_stdout(io.StringIO()):
                filter_by_expected_hands(df, self.cfg, "wipe_test", allow_empty_class=False)

    def test_merge_own_and_none_warning(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            raw_dir = tdp / "own_raw"
            raw_dir.mkdir()
            out_csv = tdp / "own_samples.csv"
            cols = ["label", "session_id", "n_hands", *FEATURE_COLS]
            zeros = [0.0] * len(FEATURE_COLS)
            rows = [
                ["A", "s1", 1, *zeros],
                ["A", "s1", 2, *zeros],
                ["B", "s1", 1, *zeros],
                ["B", "s1", 2, *zeros],
                ["C", "s1", 2, *zeros],
                ["C", "s1", 1, *zeros],
                ["NONE", "s1", 1, *zeros],
                ["NONE", "s1", 2, *([0.1] * len(FEATURE_COLS))],
            ]
            pd.DataFrame(rows, columns=cols).to_csv(raw_dir / "batch.csv", index=False)

            buf = io.StringIO()
            with redirect_stdout(buf):
                merged = merge_own_csvs(raw_dir, out_csv)

            out_text = buf.getvalue()
            self.assertEqual(len(merged), 6)
            self.assertEqual(int((merged["label"] == "NONE").sum()), 2)
            self.assertIn("WARNING [merge_own.py]: NONE has fewer than 150", out_text)

        enough_none = pd.DataFrame([{"label": "NONE"} for _ in range(150)])
        buf_ok = io.StringIO()
        with redirect_stdout(buf_ok):
            count = report_none_sample_count(enough_none, "enough_test")
        self.assertEqual(count, 150)
        self.assertNotIn("WARNING", buf_ok.getvalue())


if __name__ == "__main__":
    unittest.main(verbosity=2)
