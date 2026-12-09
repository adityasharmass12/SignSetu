"""Shared loader and n_hands filter using ml/config/letters.json."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Union

import pandas as pd

ML_DIR = Path(__file__).resolve().parent
LETTERS_CONFIG_PATH = ML_DIR / "config" / "letters.json"
LOCAL_PATHS_CONFIG_PATH = ML_DIR / "config" / "local_paths.json"
SOURCE_EXCLUSIONS_PATH = ML_DIR / "config" / "source_exclusions.json"
NONE_LABEL = "NONE"
MIN_NONE_OWN_SAMPLES = 150

AcceptedHandsSpec = Union[list[int], str]


def load_letters_config(path: Path = LETTERS_CONFIG_PATH) -> dict[str, AcceptedHandsSpec]:
    """Load accepted hand count lists ([1], [2], [1, 2]) or 'any' from letters.json."""
    if not path.exists():
        raise FileNotFoundError(f"Missing letters config: {path}")

    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Expected JSON object in {path}")

    parsed: dict[str, AcceptedHandsSpec] = {}
    for label, val in raw.items():
        clean_label = str(label).strip().upper()
        if val == "any":
            parsed[clean_label] = "any"
        elif (
            isinstance(val, list)
            and len(val) > 0
            and all(isinstance(v, int) and v in (1, 2) for v in val)
        ):
            parsed[clean_label] = sorted(set(val))
        else:
            raise ValueError(
                f"Invalid accepted hand counts {val!r} for '{label}' in {path}. "
                "Must be a non-empty list of [1], [2], [1, 2], or 'any'."
            )
    return parsed


def is_hand_count_accepted(
    label: str, n_hands: int, letters_cfg: dict[str, AcceptedHandsSpec]
) -> bool:
    """Return True if detected n_hands is accepted for label."""
    if n_hands <= 0:
        return False
    spec = letters_cfg.get(label.strip().upper(), "any")
    if spec == "any":
        return True
    return n_hands in spec


def format_accepted_hands(spec: AcceptedHandsSpec) -> str:
    if spec == "any":
        return "any"
    return "[" + ",".join(str(x) for x in spec) + "]"


def filter_by_expected_hands(
    df: pd.DataFrame,
    letters_cfg: dict[str, AcceptedHandsSpec],
    dataset_name: str,
    label_col: str = "label",
    allow_empty_class: bool = False,
) -> tuple[pd.DataFrame, dict[str, int]]:
    """
    Drop rows whose n_hands is not in letters.json accepted list for that label.
    Does not apply hand-count filtering to labels configured as 'any' (e.g. NONE).
    Prints per-label counts and warns/raises if any whole class is removed.
    """
    if df.empty:
        print(f"[letters.json filter] {dataset_name}: 0 rows (nothing to filter).")
        return df.copy(), {}

    labels_clean = df[label_col].astype(str).str.strip().str.upper()
    n_hands_num = pd.to_numeric(df["n_hands"], errors="coerce")

    keep_mask = pd.Series(True, index=df.index)
    dropped_per_label: dict[str, int] = {}
    wiped_classes: list[tuple[str, int, AcceptedHandsSpec]] = []

    print(f"\n[letters.json filter] {dataset_name}:")
    for lbl in sorted(labels_clean.unique()):
        lbl_mask = labels_clean == lbl
        before_cnt = int(lbl_mask.sum())
        accepted = letters_cfg.get(lbl, "any")

        if isinstance(accepted, list):
            valid_for_lbl = lbl_mask & n_hands_num.isin(accepted)
            keep_mask.loc[lbl_mask] = valid_for_lbl.loc[lbl_mask]
            after_cnt = int(valid_for_lbl.sum())
        else:
            after_cnt = before_cnt

        dropped = before_cnt - after_cnt
        dropped_per_label[lbl] = dropped
        print(
            f"  {lbl:4s}: before={before_cnt:4d} | accepted={format_accepted_hands(accepted):5s} | "
            f"kept={after_cnt:4d} | dropped={dropped:4d}"
        )
        if before_cnt > 0 and after_cnt == 0:
            wiped_classes.append((lbl, before_cnt, accepted))

    filtered = df[keep_mask].copy()
    total_before = len(df)
    total_kept = len(filtered)
    total_dropped = total_before - total_kept
    print(
        f"  Total {dataset_name}: kept {total_kept}/{total_before} rows "
        f"(dropped {total_dropped})"
    )

    if wiped_classes:
        summary = ", ".join(
            f"{lbl} (dropped all {cnt} rows; accepted n_hands={format_accepted_hands(acc)})"
            for lbl, cnt, acc in wiped_classes
        )
        msg = (
            f"WARNING [{dataset_name}]: letters.json n_hands filter removed ALL rows for "
            f"class(es): {summary}"
        )
        print(msg)
        if not allow_empty_class:
            raise ValueError(msg)

    return filtered, dropped_per_label


def report_none_sample_count(
    own_df: pd.DataFrame,
    context_label: str,
    pub_df: pd.DataFrame | None = None,
    min_own_samples: int = MIN_NONE_OWN_SAMPLES,
) -> int:
    """Print NONE sample count(s) and warn when own NONE samples fall below threshold."""
    own_none = (
        int((own_df["label"].astype(str).str.strip().str.upper() == NONE_LABEL).sum())
        if not own_df.empty and "label" in own_df.columns
        else 0
    )

    if pub_df is not None:
        pub_none = (
            int((pub_df["label"].astype(str).str.strip().str.upper() == NONE_LABEL).sum())
            if not pub_df.empty and "label" in pub_df.columns
            else 0
        )
        print(
            f"[NONE count] ({context_label}): own={own_none}, "
            f"public={pub_none}, total={own_none + pub_none}"
        )
    else:
        print(f"[NONE count] ({context_label}): own={own_none}")

    if own_none < min_own_samples:
        print(
            f"WARNING [{context_label}]: {NONE_LABEL} has fewer than {min_own_samples} "
            f"own samples (found {own_none}). Record more NONE samples (relaxed hands, "
            "transitions, fists, open palms)."
        )

    return own_none


def load_local_paths(path: Path = LOCAL_PATHS_CONFIG_PATH) -> dict[str, Path]:
    """Load local external dataset paths from ml/config/local_paths.json."""
    if not path.exists():
        raise FileNotFoundError(
            f"Missing {path}. Configure external dataset paths first."
        )
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Expected JSON object in {path}")
    return {str(k): Path(str(v)) for k, v in raw.items()}


def load_source_exclusions(path: Path = SOURCE_EXCLUSIONS_PATH) -> dict[str, set[str]]:
    """Load per-source excluded class labels from ml/config/source_exclusions.json."""
    if not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Expected JSON object in {path}")
    out: dict[str, set[str]] = {}
    for src, labels in raw.items():
        if not isinstance(labels, list):
            raise ValueError(f"Exclusions for source '{src}' must be a list of labels.")
        out[str(src)] = {str(lbl).strip().upper() for lbl in labels}
    return out
