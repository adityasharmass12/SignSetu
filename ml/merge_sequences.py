import argparse
from pathlib import Path

import pandas as pd

from sequence_features import FRAME_FEATURE_SIZE, SEQUENCE_LENGTH

ML_DIR = Path(__file__).resolve().parent
RAW_SEQ_DIR = ML_DIR / "data" / "own_raw_seq"
OUTPUT_CSV = ML_DIR / "data" / "own_sequences.csv"
EXPECTED_FEATURE_COLS = SEQUENCE_LENGTH * FRAME_FEATURE_SIZE


def merge_sequence_csvs(raw_dir: Path = RAW_SEQ_DIR, output_csv: Path = OUTPUT_CSV) -> pd.DataFrame:
    raw_dir.mkdir(parents=True, exist_ok=True)
    csv_files = sorted(raw_dir.glob("*.csv"))
    if not csv_files:
        print(f"No sequence CSV files found in {raw_dir}")
        return pd.DataFrame()

    frames: list[pd.DataFrame] = []
    feature_cols = [f"f{i}" for i in range(EXPECTED_FEATURE_COLS)]

    for csv_path in csv_files:
        df = pd.read_csv(csv_path)
        if df.empty:
            continue

        if "session_id" not in df.columns and "session_name" in df.columns:
            df["session_id"] = df["session_name"]

        required = ["word", "session_id", "n_frames", *feature_cols]
        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(
                f"{csv_path.name} is missing expected columns (first missing: {missing[0]})"
            )

        df = df[df["n_frames"] == SEQUENCE_LENGTH].copy()
        df = df[required]
        frames.append(df)

    if not frames:
        print(f"No valid sequence takes found in {raw_dir}")
        return pd.DataFrame()

    merged = pd.concat(frames, ignore_index=True)
    merged["word"] = merged["word"].astype(str).str.strip()
    merged["session_id"] = merged["session_id"].astype(str).str.strip()

    before = len(merged)
    merged = merged.drop_duplicates(subset=["word", "session_id", *feature_cols]).reset_index(drop=True)
    dropped = before - len(merged)

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    merged.to_csv(output_csv, index=False)
    print(
        f"Merged {len(csv_files)} file(s) -> {len(merged)} takes "
        f"(dropped {dropped} duplicates) into {output_csv}"
    )
    return merged


def main() -> None:
    parser = argparse.ArgumentParser(description="Merge raw word sequence CSVs into ml/data/own_sequences.csv.")
    parser.add_argument("--raw-dir", type=str, default=str(RAW_SEQ_DIR))
    parser.add_argument("--output", type=str, default=str(OUTPUT_CSV))
    args = parser.parse_args()
    merge_sequence_csvs(Path(args.raw_dir), Path(args.output))


if __name__ == "__main__":
    main()
