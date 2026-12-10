"""Tests for Stage 3 training session guards and experiment-only output routing."""

from __future__ import annotations

import inspect
import sys
import unittest
from pathlib import Path

import pandas as pd

ML_DIR = Path(__file__).resolve().parents[1]
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

import train_static  # noqa: E402


def _make_own_df(session_ids: list[str]) -> pd.DataFrame:
    rows = []
    for sid in session_ids:
        rows.append({"label": "A", "session_id": sid, "n_hands": 2})
    return pd.DataFrame(rows)


class TestStage3Guard(unittest.TestCase):
    def test_no_contiguous_demo_split_in_train_static(self) -> None:
        source = inspect.getsource(train_static)
        self.assertNotIn("split_own_contiguous_demo", source)
        self.assertNotIn("demo-contiguous-split", source)

    def test_blocks_when_only_train_session_exists(self) -> None:
        df = _make_own_df(["train_s1"])
        res = train_static.validate_session_availability(df)
        self.assertFalse(res["can_promote"])
        self.assertEqual(res["train_sessions"], ["train_s1"])
        self.assertIsNone(res["val_session"])
        self.assertEqual(res["test_sessions"], [])
        missing_text = " ".join(res["missing"])
        self.assertIn("val", missing_text)
        self.assertIn("test", missing_text)

    def test_blocks_when_test_session_is_missing(self) -> None:
        df = _make_own_df(["train_s1", "val_s1"])
        res = train_static.validate_session_availability(df)
        self.assertFalse(res["can_promote"])
        self.assertEqual(res["val_session"], "val_s1")
        self.assertEqual(res["test_sessions"], [])
        self.assertEqual(len(res["missing"]), 1)
        self.assertIn("test", res["missing"][0])

    def test_blocks_when_val_session_is_missing(self) -> None:
        df = _make_own_df(["train_s1", "test_s1"])
        res = train_static.validate_session_availability(df)
        self.assertFalse(res["can_promote"])
        self.assertIsNone(res["val_session"])
        self.assertEqual(res["test_sessions"], ["test_s1"])
        self.assertEqual(len(res["missing"]), 1)
        self.assertIn("val", res["missing"][0])

    def test_blocks_when_train_session_is_missing(self) -> None:
        df = _make_own_df(["val_s1", "test_s1"])
        res = train_static.validate_session_availability(df)
        self.assertFalse(res["can_promote"])
        self.assertEqual(res["train_sessions"], [])
        self.assertEqual(len(res["missing"]), 1)
        self.assertIn("training session", res["missing"][0])

    def test_rejects_non_val_prefix_override(self) -> None:
        df = _make_own_df(["train_s1", "val_s1", "test_s1"])
        res = train_static.validate_session_availability(df, val_session="train_s1")
        self.assertFalse(res["can_promote"])
        self.assertIsNone(res["val_session"])

    def test_allows_promotion_only_when_train_val_and_test_exist(self) -> None:
        df = _make_own_df(["train_s1", "train_s2", "val_s1", "test_s1"])
        res = train_static.validate_session_availability(df)
        self.assertTrue(res["can_promote"])
        self.assertEqual(res["missing"], [])
        self.assertEqual(res["train_sessions"], ["train_s1", "train_s2"])
        self.assertEqual(res["val_session"], "val_s1")
        self.assertEqual(res["test_sessions"], ["test_s1"])

    def test_blocked_run_targets_experiments_dir_and_invalid_mode(self) -> None:
        targets = train_static.resolve_output_targets(False, run_timestamp="20261209_220000")
        self.assertFalse(targets["allow_replace_frontend_model"])
        self.assertFalse(targets["copy_to_frontend_reports"])
        self.assertEqual(targets["evaluation_mode"], "same_session_split_not_valid")
        self.assertEqual(
            targets["metrics_path"],
            train_static.EXPERIMENTS_DIR / "20261209_220000" / "metrics.json",
        )

    def test_valid_run_targets_production_paths(self) -> None:
        targets = train_static.resolve_output_targets(True, run_timestamp="20261209_220000")
        self.assertTrue(targets["allow_replace_frontend_model"])
        self.assertTrue(targets["copy_to_frontend_reports"])
        self.assertEqual(targets["evaluation_mode"], "held_out_sessions")
        self.assertEqual(targets["metrics_path"], train_static.REPORTS_DIR / "metrics.json")


if __name__ == "__main__":
    unittest.main()
