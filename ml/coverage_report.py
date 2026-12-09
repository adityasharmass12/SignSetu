"""Print sample coverage across base, kaggle_prathum, and own_raw sessions + Stage 2 stop check."""

from __future__ import annotations

import contextlib
import io
from pathlib import Path

import pandas as pd

from letters_config import (
    MIN_NONE_OWN_SAMPLES,
    NONE_LABEL,
    filter_by_expected_hands,
    load_letters_config,
    load_source_exclusions,
)
from normalize import TOTAL_FEATURE_SIZE

ML_DIR = Path(__file__).resolve().parent
BASE_CSV = ML_DIR / "data" / "landmarks.csv"
EXTERNAL_CSV = ML_DIR / "data" / "landmarks_external.csv"
RAW_OWN_DIR = ML_DIR / "data" / "own_raw"
FEATURE_COLS = [f"f{i}" for i in range(TOTAL_FEATURE_SIZE)]
MIN_OWN_PER_LETTER = 60


def _quiet_filter(df: pd.DataFrame, letters_cfg: dict, name: str) -> pd.DataFrame:
    if df.empty:
        return df
    with contextlib.redirect_stdout(io.StringIO()):
        filtered, _ = filter_by_expected_hands(
            df, letters_cfg, dataset_name=name, allow_empty_class=True
        )
    return filtered


def load_own_raw_sessions(raw_dir: Path, letters_cfg: dict) -> tuple[pd.DataFrame, list[str]]:
    if not raw_dir.exists():
        return pd.DataFrame(), []
    csv_files = sorted(raw_dir.glob("*.csv"))
    if not csv_files:
        return pd.DataFrame(), []

    frames = []
    required = ["label", "session_id", "n_hands", *FEATURE_COLS]
    for path in csv_files:
        df = pd.read_csv(path)
        if df.empty:
            continue
        if "session_id" not in df.columns and "session_name" in df.columns:
            df["session_id"] = df["session_name"]
        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(f"{path.name} missing column {missing[0]}")
        frames.append(df[required].copy())

    if not frames:
        return pd.DataFrame(), []

    merged = pd.concat(frames, ignore_index=True)
    merged["label"] = merged["label"].astype(str).str.strip().str.upper()
    merged["session_id"] = merged["session_id"].astype(str).str.strip()
    merged = merged.drop_duplicates(
        subset=["label", "session_id", "n_hands", *FEATURE_COLS]
    ).reset_index(drop=True)
    filtered = _quiet_filter(merged, letters_cfg, "own_raw")
    sessions = sorted(filtered["session_id"].unique()) if not filtered.empty else []
    return filtered, sessions


def main() -> None:
    letters_cfg = load_letters_config()
    exclusions = load_source_exclusions()
    all_labels = list(letters_cfg.keys())

    base_counts: dict[str, int] = {}
    if BASE_CSV.exists() and BASE_CSV.stat().st_size > 0:
        base_df = pd.read_csv(BASE_CSV)
        base_df["label"] = base_df["label"].astype(str).str.strip().str.upper()
        base_excl = exclusions.get("base", set())
        if base_excl:
            base_df = base_df[~base_df["label"].isin(base_excl)].copy()
        base_df = _quiet_filter(base_df, letters_cfg, "base")
        base_counts = base_df["label"].value_counts().to_dict()

    ext_counts: dict[str, int] = {}
    if EXTERNAL_CSV.exists() and EXTERNAL_CSV.stat().st_size > 0:
        ext_df = pd.read_csv(EXTERNAL_CSV)
        ext_df["label"] = ext_df["label"].astype(str).str.strip().str.upper()
        ext_excl = exclusions.get("kaggle_prathum", set())
        if ext_excl:
            ext_df = ext_df[~ext_df["label"].isin(ext_excl)].copy()
        ext_df = _quiet_filter(ext_df, letters_cfg, "kaggle_prathum")
        ext_counts = ext_df["label"].value_counts().to_dict()

    own_df, sessions = load_own_raw_sessions(RAW_OWN_DIR, letters_cfg)
    test_sessions = [s for s in sessions if s.lower().startswith("test")]
    train_sessions = [s for s in sessions if not s.lower().startswith("test")]

    rows = []
    under_60 = []
    none_own_total = 0

    for lbl in all_labels:
        b = int(base_counts.get(lbl, 0))
        k = int(ext_counts.get(lbl, 0))
        row: dict[str, object] = {
            "label": lbl,
            "base": b,
            "kaggle_prathum": k,
        }
        own_sum = 0
        for sess in sessions:
            cnt = int(((own_df["label"] == lbl) & (own_df["session_id"] == sess)).sum())
            row[sess] = cnt
            own_sum += cnt
        row["own_total"] = own_sum

        if lbl == NONE_LABEL:
            none_own_total = own_sum
            flag = f"< {MIN_NONE_OWN_SAMPLES} NONE" if own_sum < MIN_NONE_OWN_SAMPLES else ""
        else:
            flag = f"< {MIN_OWN_PER_LETTER}" if own_sum < MIN_OWN_PER_LETTER else ""
            if own_sum < MIN_OWN_PER_LETTER:
                under_60.append((lbl, own_sum))
        row["flag"] = flag
        rows.append(row)

    table_df = pd.DataFrame(rows)
    print("\n=== COVERAGE TABLE (Usable Samples After Exclusions & Accepted-Hands Filter) ===")
    print(f"ml/data/own_raw/ sessions found: {sessions if sessions else 'NONE (missing or empty)'}")
    print(f"  train sessions : {train_sessions if train_sessions else 'NONE'}")
    print(f"  test* sessions : {test_sessions if test_sessions else 'NONE'}")
    print(table_df.to_string(index=False))

    print(f"\nLetters with fewer than {MIN_OWN_PER_LETTER} own samples ({len(under_60)}/26):")
    if under_60:
        print("  " + ", ".join(f"{lbl}({cnt})" for lbl, cnt in under_60))
    else:
        print("  None")
    print(f"NONE own samples: {none_own_total} (target >= {MIN_NONE_OWN_SAMPLES})")

    stop_reasons = []
    if not test_sessions:
        stop_reasons.append("No own session starting with 'test' found in ml/data/own_raw/.")
    if not train_sessions:
        stop_reasons.append("No non-test training own session found in ml/data/own_raw/.")
    if under_60:
        stop_reasons.append(f"{len(under_60)} letter(s) have fewer than {MIN_OWN_PER_LETTER} own samples.")
    if none_own_total < MIN_NONE_OWN_SAMPLES:
        stop_reasons.append(f"NONE has {none_own_total} own samples (< {MIN_NONE_OWN_SAMPLES}).")

    if stop_reasons:
        print("\nSTOP_STAGE_2=1")
        for r in stop_reasons:
            print("  STOP REASON:", r)
    else:
        print("\nSTOP_STAGE_2=0 (Ready for Stage 3)")


if __name__ == "__main__":
    main()
