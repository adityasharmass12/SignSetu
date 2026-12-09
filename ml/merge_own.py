"""Merge raw collected letter CSV files into ml/data/own_samples.csv, filtering by letters.json."""

from __future__ import annotations

import argparse
from pathlib import Path

import pandas as pd

from letters_config import (
    LETTERS_CONFIG_PATH,
    filter_by_expected_hands,
    load_letters_config,
    report_none_sample_count,
)
from normalize import TOTAL_FEATURE_SIZE

ML_DIR = Path(__file__).resolve().parent
RAW_OWN_DIR = ML_DIR / "data" / "own_raw"
OUTPUT_CSV = ML_DIR / "data" / "own_samples.csv"
FEATURE_COLS = [f"f{i}" for i in range(TOTAL_FEATURE_SIZE)]


def merge_own_csvs(
    raw_dir: Path = RAW_OWN_DIR,
    output_csv: Path = OUTPUT_CSV,
    config_path: Path = LETTERS_CONFIG_PATH,
) -> pd.DataFrame:
    """Merge CSVs in ml/data/own_raw/, deduplicate, and drop rows failing letters.json n_hands."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    csv_files = sorted(raw_dir.glob("*.csv"))
    if not csv_files:
        print(f"No static letter CSV files found in {raw_dir}")
        report_none_sample_count(pd.DataFrame(), "merge_own.py")
        return pd.DataFrame()

    frames: list[pd.DataFrame] = []
    required = ["label", "session_id", "n_hands", *FEATURE_COLS]

    for csv_path in csv_files:
        df = pd.read_csv(csv_path)
        if df.empty:
            continue

        if "session_id" not in df.columns and "session_name" in df.columns:
            df["session_id"] = df["session_name"]

        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(
                f"{csv_path.name} is missing expected columns (first missing: {missing[0]})"
            )

        frames.append(df[required].copy())

    if not frames:
        print(f"No valid static letter samples found in {raw_dir}")
        report_none_sample_count(pd.DataFrame(), "merge_own.py")
        return pd.DataFrame()

    merged = pd.concat(frames, ignore_index=True)
    merged["label"] = merged["label"].astype(str).str.strip().str.upper()
    merged["session_id"] = merged["session_id"].astype(str).str.strip()

    before_dedup = len(merged)
    merged = merged.drop_duplicates(
        subset=["label", "session_id", "n_hands", *FEATURE_COLS]
    ).reset_index(drop=True)
    dup_dropped = before_dedup - len(merged)

    letters_cfg = load_letters_config(config_path)
    filtered, _ = filter_by_expected_hands(
        merged,
        letters_cfg,
        dataset_name="own dataset (merge_own.py)",
        allow_empty_class=True,
    )

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    filtered.to_csv(output_csv, index=False)
    print(
        f"Merged {len(csv_files)} file(s) -> wrote {len(filtered)} rows "
        f"(dedup removed {dup_dropped}) into {output_csv}"
    )
    report_none_sample_count(filtered, "merge_own.py")
    return filtered


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Merge raw own letter CSVs into ml/data/own_samples.csv and filter n_hands by letters.json."
    )
    parser.add_argument("--raw-dir", type=str, default=str(RAW_OWN_DIR))
    parser.add_argument("--output", type=str, default=str(OUTPUT_CSV))
    parser.add_argument("--config", type=str, default=str(LETTERS_CONFIG_PATH))
    args = parser.parse_args()
    merge_own_csvs(Path(args.raw_dir), Path(args.output), Path(args.config))


if __name__ == "__main__":
    main()
