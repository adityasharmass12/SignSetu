"""Stage 3 static ISL classifier training, validation tuning, calibration, ablation, and ONNX export."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
import random
import shutil
from dataclasses import asdict, dataclass
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from scipy.optimize import minimize_scalar
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedGroupKFold, StratifiedShuffleSplit
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.utils.class_weight import compute_class_weight

ML_DIR = Path(__file__).resolve().parent
REPO_ROOT = ML_DIR.parent
DATA_DIR = ML_DIR / "data"
MODELS_DIR = ML_DIR / "models"
REPORTS_DIR = ML_DIR / "reports"
EXPERIMENTS_DIR = REPORTS_DIR / "experiments"
FIG_DIR = REPORTS_DIR / "figures"
FRONTEND_MODEL_DIR = REPO_ROOT / "frontend" / "public" / "model"
FRONTEND_REPORTS_DIR = REPO_ROOT / "frontend" / "public" / "reports"
FRONTEND_FIG_DIR = FRONTEND_REPORTS_DIR / "figures"
BACKUP_DIR = MODELS_DIR / "backup_pre_stage3"

os.environ.setdefault("KERAS_HOME", str(MODELS_DIR / ".keras_cache"))

import tensorflow as tf  # noqa: E402

from export_tfjs import ONNX_PARITY_TOLERANCE, export_with_onnx  # noqa: E402
from letters_config import (  # noqa: E402
    NONE_LABEL,
    filter_by_expected_hands,
    load_letters_config,
    load_source_exclusions,
    report_none_sample_count,
)
from normalize import TOTAL_FEATURE_SIZE  # noqa: E402

HAND_FEATURE_SIZE = 126
INTER_HAND_SIZE = 5
FEATURE_COLS = [f"f{i}" for i in range(TOTAL_FEATURE_SIZE)]
SEED = 42
ENSEMBLE_SEEDS = [42, 101, 202]
FOCUS_LETTERS = ["W", "M", "N", "Q", "A", "E", "R", "S", "H", "J", "Y"]
HELD_OUT_EVAL_MODE = "held_out_sessions"
INVALID_EVAL_MODE = "same_session_split_not_valid"


@dataclass(frozen=True)
class KerasArchConfig:
    name: str
    hidden_dims: tuple[int, ...]
    dropouts: tuple[float, ...]
    label_smoothing: float
    class_weight_mode: str


def set_seeds(seed: int = SEED) -> None:
    random.seed(seed)
    np.random.seed(seed)
    tf.random.set_seed(seed)


def assign_near_duplicate_groups(df: pd.DataFrame, dist_thresh: float = 0.45) -> np.ndarray:
    """Group public samples within each class by landmark similarity so variants stay together."""
    groups = np.empty(len(df), dtype=object)
    feats = df[FEATURE_COLS].to_numpy(dtype=np.float32)
    labels = df["label"].to_numpy()

    for cls in np.unique(labels):
        idxs = np.where(labels == cls)[0]
        cls_feats = feats[idxs]
        n = len(idxs)
        visited = np.zeros(n, dtype=bool)
        group_id = 0

        for i in range(n):
            if visited[i]:
                continue
            queue = [i]
            visited[i] = True
            while queue:
                cur = queue.pop()
                groups[idxs[cur]] = f"{cls}_g{group_id}"
                dists = np.linalg.norm(cls_feats - cls_feats[cur], axis=1)
                neighbors = np.where((dists < dist_thresh) & (~visited))[0]
                for nb in neighbors:
                    visited[nb] = True
                    queue.append(int(nb))
            group_id += 1

    return groups


def mirror_features(X: np.ndarray) -> np.ndarray:
    """Exact horizontal mirror (x -> 1 - x in raw coords) for 131-dim normalized features."""
    mirrored = X.copy()
    has_two = mirrored[:, 130] > 0.5
    mirrored[:, 0:HAND_FEATURE_SIZE:3] *= -1.0
    if has_two.any():
        h0 = mirrored[has_two, 0:63].copy()
        h1 = mirrored[has_two, 63:126].copy()
        mirrored[has_two, 0:63] = h1
        mirrored[has_two, 63:126] = h0
        mirrored[has_two, 127] *= -1.0
        mirrored[has_two, 128] *= -1.0
    return mirrored


def augment_landmarks(
    X: np.ndarray,
    y: np.ndarray,
    rng: np.random.Generator,
    sample_weights: np.ndarray | None = None,
    two_hand_drop_eligible: np.ndarray | None = None,
    copies_per_sample: int = 2,
    use_mirror: bool = False,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized 2D rotation, scale jitter, noise, optional 2-to-1 drop, and optional L-R mirror."""
    base_w = (
        sample_weights.astype(np.float32)
        if sample_weights is not None
        else np.ones(len(X), dtype=np.float32)
    )
    aug_X = [X]
    aug_y = [y]
    aug_w = [base_w]
    n = len(X)
    allow_drop = (
        two_hand_drop_eligible.astype(bool)
        if two_hand_drop_eligible is not None
        else np.ones(n, dtype=bool)
    )

    for copy_idx in range(copies_per_sample):
        batch = X.copy()
        if use_mirror and copy_idx % 2 == 1:
            batch = mirror_features(batch)

        hand_block = batch[:, :HAND_FEATURE_SIZE].reshape(n, 2, 21, 3)
        has_h0 = np.linalg.norm(hand_block[:, 0], axis=(1, 2)) > 1e-4
        has_h1 = np.linalg.norm(hand_block[:, 1], axis=(1, 2)) > 1e-4

        do_drop = allow_drop & has_h0 & has_h1 & (rng.random(n) < 0.12)
        if do_drop.any():
            drop_s0 = do_drop & (rng.random(n) < 0.5)
            drop_s1 = do_drop & (~drop_s0)
            if drop_s0.any():
                hand_block[drop_s0, 0] = hand_block[drop_s0, 1]
                hand_block[drop_s0, 1] = 0.0
            if drop_s1.any():
                hand_block[drop_s1, 1] = 0.0

        slot_active = np.linalg.norm(hand_block, axis=(2, 3)) > 1e-4
        angles = rng.uniform(-0.20, 0.20, size=n).astype(np.float32)
        cos_a = np.cos(angles)[:, None, None]
        sin_a = np.sin(angles)[:, None, None]
        scales = rng.uniform(0.90, 1.10, size=n).astype(np.float32)[:, None, None, None]

        x_coord = hand_block[:, :, :, 0]
        y_coord = hand_block[:, :, :, 1]
        rot_x = (x_coord * cos_a - y_coord * sin_a)
        rot_y = (x_coord * sin_a + y_coord * cos_a)
        hand_block[:, :, :, 0] = rot_x
        hand_block[:, :, :, 1] = rot_y
        hand_block *= scales

        noise = rng.normal(0.0, 0.015, size=(n, 2, 21, 3)).astype(np.float32)
        hand_block = np.where(slot_active[:, :, None, None], hand_block + noise, 0.0)
        batch[:, :HAND_FEATURE_SIZE] = hand_block.reshape(n, HAND_FEATURE_SIZE)

        keep_two = has_h0 & has_h1 & (~do_drop)
        batch[~keep_two, HAND_FEATURE_SIZE:TOTAL_FEATURE_SIZE] = 0.0
        if keep_two.any():
            c2 = cos_a[keep_two, 0, 0]
            s2 = sin_a[keep_two, 0, 0]
            vx = batch[keep_two, 126]
            vy = batch[keep_two, 127]
            vz = batch[keep_two, 128]
            rx = (vx * c2 - vy * s2) + rng.normal(0.0, 0.01, size=vx.shape).astype(np.float32)
            ry = (vx * s2 + vy * c2) + rng.normal(0.0, 0.01, size=vx.shape).astype(np.float32)
            rz = vz + rng.normal(0.0, 0.01, size=vx.shape).astype(np.float32)
            batch[keep_two, 126] = rx
            batch[keep_two, 127] = ry
            batch[keep_two, 128] = rz
            batch[keep_two, 129] = np.sqrt(rx * rx + ry * ry + rz * rz)
            batch[keep_two, 130] = 1.0

        aug_X.append(batch)
        aug_y.append(y.copy())
        aug_w.append(base_w.copy())

    return np.vstack(aug_X), np.concatenate(aug_y), np.concatenate(aug_w)


def compute_class_multiplier(y: np.ndarray, mode: str) -> dict[int, float]:
    classes_present = np.unique(y)
    if mode == "none":
        return {int(c): 1.0 for c in classes_present}
    balanced = compute_class_weight("balanced", classes=classes_present, y=y)
    if mode == "sqrt_balanced":
        balanced = np.sqrt(balanced)
    return {int(c): float(w) for c, w in zip(classes_present, balanced)}


def build_logit_mlp(
    num_classes: int,
    arch: KerasArchConfig,
    name_prefix: str,
) -> tf.keras.Model:
    inputs = tf.keras.Input(shape=(TOTAL_FEATURE_SIZE,), name=f"{name_prefix}_input")
    x = inputs
    for idx, (units, drop) in enumerate(zip(arch.hidden_dims, arch.dropouts)):
        x = tf.keras.layers.Dense(
            units, activation="relu", name=f"{name_prefix}_dense_{idx}"
        )(x)
        if drop > 0.0:
            x = tf.keras.layers.Dropout(drop, name=f"{name_prefix}_drop_{idx}")(x)
    logits = tf.keras.layers.Dense(
        num_classes, activation=None, name=f"{name_prefix}_logits"
    )(x)
    return tf.keras.Model(inputs=inputs, outputs=logits, name=name_prefix)


def train_single_logit_mlp(
    X_train: np.ndarray,
    y_train: np.ndarray,
    is_own: np.ndarray,
    drop_eligible: np.ndarray,
    num_classes: int,
    arch: KerasArchConfig,
    own_weight: float,
    use_mirror: bool,
    seed: int,
    copies_per_sample: int = 2,
    cache_tag: str | None = None,
) -> tuple[tf.keras.Model, int]:
    cache_dir = MODELS_DIR / "stage3_cache"
    if cache_tag:
        model_file = cache_dir / f"{cache_tag}.keras"
        meta_file = cache_dir / f"{cache_tag}.json"
        if model_file.exists() and meta_file.exists():
            loaded_m = tf.keras.models.load_model(model_file)
            epochs_used = int(json.loads(meta_file.read_text(encoding="utf-8"))["epochs"])
            return loaded_m, epochs_used

    set_seeds(seed)
    rng = np.random.default_rng(seed)

    sss = StratifiedShuffleSplit(n_splits=1, test_size=0.12, random_state=seed)
    tr_idx, es_idx = next(sss.split(X_train, y_train))

    X_tr, y_tr = X_train[tr_idx], y_train[tr_idx]
    own_tr, drop_tr = is_own[tr_idx], drop_eligible[tr_idx]
    X_es, y_es = X_train[es_idx], y_train[es_idx]

    src_weights = np.where(own_tr, float(own_weight), 1.0).astype(np.float32)
    class_mult = compute_class_multiplier(y_tr, arch.class_weight_mode)
    row_weights = src_weights * np.array([class_mult[int(c)] for c in y_tr], dtype=np.float32)

    X_tr_aug, y_tr_aug, w_tr_aug = augment_landmarks(
        X_tr,
        y_tr,
        rng,
        sample_weights=row_weights,
        two_hand_drop_eligible=drop_tr,
        copies_per_sample=copies_per_sample,
        use_mirror=use_mirror,
    )
    perm = rng.permutation(len(X_tr_aug))
    X_tr_aug = X_tr_aug[perm]
    y_tr_aug = y_tr_aug[perm]
    w_tr_aug = w_tr_aug[perm]

    y_tr_oh = tf.keras.utils.to_categorical(y_tr_aug, num_classes=num_classes)
    y_es_oh = tf.keras.utils.to_categorical(y_es, num_classes=num_classes)

    model = build_logit_mlp(num_classes, arch, name_prefix=f"seed_{seed}")
    loss_fn = tf.keras.losses.CategoricalCrossentropy(
        from_logits=True,
        label_smoothing=arch.label_smoothing,
    )
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=2e-3),
        loss=loss_fn,
        metrics=["accuracy"],
    )

    early_stop = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss",
        patience=8,
        restore_best_weights=True,
    )
    reduce_lr = tf.keras.callbacks.ReduceLROnPlateau(
        monitor="val_loss",
        factor=0.5,
        patience=4,
        min_lr=1e-5,
    )
    batch_size = 64 if len(X_tr_aug) < 10000 else 512
    history = model.fit(
        X_tr_aug,
        y_tr_oh,
        sample_weight=w_tr_aug,
        validation_data=(X_es, y_es_oh),
        epochs=75,
        batch_size=batch_size,
        callbacks=[early_stop, reduce_lr],
        verbose=0,
    )
    epochs_used = len(history.history["loss"])
    if cache_tag:
        cache_dir.mkdir(parents=True, exist_ok=True)
        model.save(cache_dir / f"{cache_tag}.keras")
        (cache_dir / f"{cache_tag}.json").write_text(
            json.dumps({"epochs": epochs_used}), encoding="utf-8"
        )
    return model, epochs_used


def logits_to_probs(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits / float(temperature)
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exp = np.exp(shifted)
    return exp / np.sum(exp, axis=1, keepdims=True)


def fit_temperature(logits_val: np.ndarray, y_val: np.ndarray) -> float:
    def nll(temp: float) -> float:
        probs = logits_to_probs(logits_val, temp)
        p_true = np.clip(probs[np.arange(len(y_val)), y_val], 1e-12, 1.0)
        return float(-np.mean(np.log(p_true)))

    res = minimize_scalar(nll, bounds=(0.15, 8.0), method="bounded")
    return float(res.x)


def build_calibrated_keras_ensemble(
    seed_models: list[tf.keras.Model],
    temperature: float,
    num_classes: int,
) -> tf.keras.Model:
    """Combine seed logit models with temperature absorbed directly into final Dense weights."""
    inputs = tf.keras.Input(shape=(TOTAL_FEATURE_SIZE,), name="input")
    scaled_logits = []
    inv_t = 1.0 / float(temperature)
    for model in seed_models:
        logit_layer = model.layers[-1]
        weights, biases = logit_layer.get_weights()
        logit_layer.set_weights([weights * inv_t, biases * inv_t])
        scaled_logits.append(model(inputs, training=False))

    avg_logits = (
        scaled_logits[0]
        if len(scaled_logits) == 1
        else tf.keras.layers.Average(name="ensemble_avg_logits")(scaled_logits)
    )
    probs = tf.keras.layers.Activation("softmax", name="probs")(avg_logits)
    ensemble = tf.keras.Model(inputs=inputs, outputs=probs, name="isl_static_calibrated_ensemble")
    ensemble.compile(loss="sparse_categorical_crossentropy")
    assert int(ensemble.output_shape[-1]) == num_classes
    return ensemble


def evaluate_probs(
    probs: np.ndarray,
    y_true: np.ndarray,
    class_names: list[str],
    label: str,
    is_optimistic: bool,
) -> dict:
    preds = np.argmax(probs, axis=1)
    acc = float(accuracy_score(y_true, preds))
    macro_f1 = float(f1_score(y_true, preds, average="macro", zero_division=0))
    max_conf = np.max(probs, axis=1)
    correct_mask = preds == y_true
    conf_correct = float(max_conf[correct_mask].mean()) if correct_mask.any() else 0.0
    conf_wrong = float(max_conf[~correct_mask].mean()) if (~correct_mask).any() else 0.0

    prec, rec, f1, sup = precision_recall_fscore_support(
        y_true, preds, labels=range(len(class_names)), zero_division=0
    )
    per_class = {}
    weak_letters = []
    for idx, lbl in enumerate(class_names):
        per_class[lbl] = {
            "precision": round(float(prec[idx]), 4),
            "recall": round(float(rec[idx]), 4),
            "f1": round(float(f1[idx]), 4),
            "support": int(sup[idx]),
        }
        if f1[idx] < 0.75:
            weak_letters.append(
                {"label": lbl, "f1": round(float(f1[idx]), 4), "support": int(sup[idx])}
            )

    cm = confusion_matrix(y_true, preds, labels=range(len(class_names)))
    confused = top_confused_pairs(cm, class_names, top_k=10)

    none_idx = class_names.index(NONE_LABEL) if NONE_LABEL in class_names else None
    none_to_letter_cnt = 0
    none_total = 0
    letter_to_none_cnt = 0
    letter_total = 0
    if none_idx is not None:
        is_none_true = y_true == none_idx
        none_total = int(is_none_true.sum())
        letter_total = int((~is_none_true).sum())
        none_to_letter_cnt = int((is_none_true & (preds != none_idx)).sum())
        letter_to_none_cnt = int((~is_none_true & (preds == none_idx)).sum())

    return {
        "label": label,
        "is_optimistic": is_optimistic,
        "accuracy": round(acc, 4),
        "macro_f1": round(macro_f1, 4),
        "test_samples": int(len(y_true)),
        "mean_confidence_correct": round(conf_correct, 4),
        "mean_confidence_wrong": round(conf_wrong, 4),
        "focus_f1": {lbl: per_class[lbl]["f1"] for lbl in FOCUS_LETTERS if lbl in per_class},
        "none_to_letter": {
            "count": none_to_letter_cnt,
            "total_none": none_total,
            "rate": round(none_to_letter_cnt / none_total, 4) if none_total else 0.0,
        },
        "letter_to_none": {
            "count": letter_to_none_cnt,
            "total_letters": letter_total,
            "rate": round(letter_to_none_cnt / letter_total, 4) if letter_total else 0.0,
        },
        "per_class": per_class,
        "confusion_matrix": cm.tolist(),
        "weak_letters_f1_below_0_75": weak_letters,
        "top_confused_pairs": confused,
    }


def suggest_threshold_from_val(probs_val: np.ndarray, y_val: np.ndarray) -> tuple[float, list[dict]]:
    preds = np.argmax(probs_val, axis=1)
    max_conf = np.max(probs_val, axis=1)
    correct = preds == y_val

    rows = []
    suggested = 0.85
    best_score = -1.0
    for thr in [0.50, 0.60, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95]:
        accepted = max_conf >= thr
        cov = float(accepted.mean())
        prec_acc = float(correct[accepted].mean()) if accepted.any() else 0.0
        rows.append(
            {
                "threshold": thr,
                "coverage": round(cov, 4),
                "accepted_precision": round(prec_acc, 4),
            }
        )
        # Prefer high precision (>= 0.95) with strong coverage.
        score = prec_acc * 2.0 + cov if cov >= 0.50 else 0.0
        if score > best_score:
            best_score = score
            suggested = thr
    return suggested, rows


def save_confusion_matrix(cm: np.ndarray, class_names: list[str], out_path: Path, title: str) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(12, 10))
    sns.heatmap(
        cm,
        annot=True,
        fmt="d",
        cmap="Purples",
        xticklabels=class_names,
        yticklabels=class_names,
        ax=ax,
    )
    ax.set_title(title)
    ax.set_xlabel("Predicted")
    ax.set_ylabel("True")
    plt.tight_layout()
    plt.savefig(out_path, dpi=150)
    plt.close(fig)


def top_confused_pairs(cm: np.ndarray, class_names: list[str], top_k: int = 10) -> list[dict]:
    pairs = []
    for i in range(len(class_names)):
        for j in range(len(class_names)):
            if i != j and cm[i, j] > 0:
                pairs.append(
                    {
                        "true": class_names[i],
                        "predicted": class_names[j],
                        "count": int(cm[i, j]),
                    }
                )
    pairs.sort(key=lambda r: r["count"], reverse=True)
    return pairs[:top_k]


def load_dataset_filtered(
    csv_path: Path,
    source_name: str,
    letters_cfg: dict,
    exclusions: dict[str, set[str]],
    allow_empty_class: bool = True,
) -> pd.DataFrame:
    if not csv_path.exists() or csv_path.stat().st_size == 0:
        return pd.DataFrame()
    df = pd.read_csv(csv_path)
    if df.empty:
        return df
    df = df.copy()

    if "session_id" not in df.columns:
        if "session_name" in df.columns:
            df["session_id"] = df["session_name"].astype(str)
        elif "source_file" in df.columns:
            df["session_id"] = df["source_file"].astype(str)
        else:
            df["session_id"] = "default_session"

    missing = [c for c in FEATURE_COLS if c not in df.columns]
    if missing:
        raise ValueError(f"{csv_path} missing feature column {missing[0]}")

    df["label"] = df["label"].astype(str).str.strip().str.upper()
    df["session_id"] = df["session_id"].astype(str)

    excl = exclusions.get(source_name, set())
    if excl:
        excl_mask = df["label"].isin(excl)
        dropped = int(excl_mask.sum())
        df = df[~excl_mask].copy()
        print(
            f"[source_exclusions.json] Excluded {dropped} '{source_name}' row(s) "
            f"for {sorted(excl)}",
            flush=True,
        )

    df, _ = filter_by_expected_hands(
        df,
        letters_cfg,
        dataset_name=f"{source_name} ({csv_path.name})",
        allow_empty_class=allow_empty_class,
    )
    df["dataset_source"] = source_name
    return df


def validate_session_availability(
    own_df: pd.DataFrame,
    val_session: str | None = None,
    test_session: str | None = None,
) -> dict:
    """Validate whether separate non-test training, val*, and test* sessions exist.

    Production replacement is refused unless at least one non-test training session,
    one separate validation session starting with "val", and one held-out test session
    starting with "test" are all present.
    """
    sessions = (
        sorted(own_df["session_id"].astype(str).str.strip().unique().tolist())
        if not own_df.empty and "session_id" in own_df.columns
        else []
    )
    all_val = [s for s in sessions if s.lower().startswith("val")]
    all_test = [s for s in sessions if s.lower().startswith("test")]
    all_train = [
        s
        for s in sessions
        if not s.lower().startswith("val") and not s.lower().startswith("test")
    ]

    selected_val: str | None = None
    if val_session is not None:
        if val_session.lower().startswith("val") and not val_session.lower().startswith("test"):
            if val_session in all_val:
                selected_val = val_session
    elif all_val:
        selected_val = "val_s1" if "val_s1" in all_val else all_val[0]

    selected_tests: list[str] = []
    if test_session is not None:
        if test_session.lower().startswith("test") and test_session in all_test:
            selected_tests = [test_session]
    else:
        selected_tests = list(all_test)

    missing: list[str] = []
    if not all_train:
        missing.append("at least one non-test training session (e.g. train_s1)")
    if selected_val is None:
        if val_session:
            missing.append(
                f"a separate non-test validation session named '{val_session}' whose name starts with 'val'"
            )
        else:
            missing.append(
                "at least one separate non-test validation session whose name starts with 'val' (e.g. val_s1)"
            )
    if not selected_tests:
        if test_session:
            missing.append(
                f"a held-out test session named '{test_session}' whose name starts with 'test'"
            )
        else:
            missing.append(
                "at least one held-out test session whose name starts with 'test' (e.g. test_s1)"
            )

    can_promote = len(missing) == 0
    return {
        "sessions": sessions,
        "train_sessions": all_train,
        "val_session": selected_val,
        "test_sessions": selected_tests,
        "missing": missing,
        "can_promote": can_promote,
    }


def resolve_output_targets(can_promote: bool, run_timestamp: str | None = None) -> dict:
    """Resolve output directories; blocked runs only write under ml/reports/experiments/<ts>/."""
    ts = run_timestamp or datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    if can_promote:
        return {
            "can_promote": True,
            "evaluation_mode": HELD_OUT_EVAL_MODE,
            "metrics_path": REPORTS_DIR / "metrics.json",
            "figures_dir": FIG_DIR,
            "copy_to_frontend_reports": True,
            "allow_replace_frontend_model": True,
            "staging_dir": MODELS_DIR / "stage3_candidate",
        }
    exp_dir = EXPERIMENTS_DIR / ts
    return {
        "can_promote": False,
        "evaluation_mode": INVALID_EVAL_MODE,
        "experiment_dir": exp_dir,
        "metrics_path": exp_dir / "metrics.json",
        "figures_dir": exp_dir / "figures",
        "copy_to_frontend_reports": False,
        "allow_replace_frontend_model": False,
        "staging_dir": exp_dir / "candidate_model",
    }


def backup_existing_production_artifacts() -> dict[str, str]:
    """Copy pre-Stage-3 frontend model and reports once before evaluating or updating."""
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    targets = {
        "onnx": (FRONTEND_MODEL_DIR / "model.onnx", BACKUP_DIR / "model.onnx"),
        "label_map": (FRONTEND_MODEL_DIR / "label_map.json", BACKUP_DIR / "label_map.json"),
        "metrics": (REPORTS_DIR / "metrics.json", BACKUP_DIR / "metrics.json"),
        "cm_png": (FIG_DIR / "confusion_matrix.png", BACKUP_DIR / "confusion_matrix.png"),
    }
    backed_up = {}
    for key, (src, dst) in targets.items():
        if not dst.exists() and src.exists():
            shutil.copy2(src, dst)
        if dst.exists():
            backed_up[key] = str(dst)
    print(f"[backup] Pre-Stage-3 backup verified in {BACKUP_DIR}", flush=True)
    return backed_up


def evaluate_backup_onnx(
    onnx_path: Path,
    label_map_path: Path,
    X_test: np.ndarray,
    y_test: np.ndarray,
    class_names: list[str],
    split_label: str,
) -> dict:
    import onnxruntime as ort

    raw_map = json.loads(label_map_path.read_text(encoding="utf-8"))
    old_classes = [raw_map[str(i)] for i in range(len(raw_map))]
    old_to_new = {i: class_names.index(lbl) for i, lbl in enumerate(old_classes) if lbl in class_names}

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    in_name = session.get_inputs()[0].name
    raw_probs = session.run(None, {in_name: X_test.astype(np.float32)})[0]

    mapped_probs = np.zeros((len(X_test), len(class_names)), dtype=np.float32)
    for old_idx, new_idx in old_to_new.items():
        mapped_probs[:, new_idx] = raw_probs[:, old_idx]

    summary = evaluate_probs(
        mapped_probs, y_test, class_names, label=f"Previous ONNX ({len(old_classes)} classes) on {split_label}", is_optimistic=True
    )
    covered_mask = np.isin(y_test, list(old_to_new.values()))
    if covered_mask.any():
        preds_23 = np.argmax(mapped_probs[covered_mask], axis=1)
        summary["accuracy_on_23_known_classes"] = round(
            float(accuracy_score(y_test[covered_mask], preds_23)), 4
        )
        summary["known_23_samples"] = int(covered_mask.sum())
    return summary


def run_sklearn_baselines(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
    X_test: np.ndarray,
    y_test: np.ndarray,
    class_names: list[str],
    split_label: str,
) -> dict:
    rf = RandomForestClassifier(
        n_estimators=300,
        class_weight="balanced",
        random_state=SEED,
        n_jobs=-1,
    )
    rf.fit(X_train, y_train)
    rf_val_preds = rf.predict(X_val)
    rf_test_preds = rf.predict(X_test)

    hgb = HistGradientBoostingClassifier(
        max_iter=250,
        learning_rate=0.08,
        random_state=SEED,
    )
    cw_bal = compute_class_multiplier(y_train, "balanced")
    hgb_weights = np.array([cw_bal[int(c)] for c in y_train], dtype=np.float32)
    hgb.fit(X_train, y_train, sample_weight=hgb_weights)
    hgb_val_preds = hgb.predict(X_val)
    hgb_test_preds = hgb.predict(X_test)

    results = {
        "random_forest": {
            "val_accuracy": round(float(accuracy_score(y_val, rf_val_preds)), 4),
            "val_macro_f1": round(float(f1_score(y_val, rf_val_preds, average="macro", zero_division=0)), 4),
            "test_accuracy": round(float(accuracy_score(y_test, rf_test_preds)), 4),
            "test_macro_f1": round(float(f1_score(y_test, rf_test_preds, average="macro", zero_division=0)), 4),
            "test_label": split_label,
        },
        "hist_gradient_boosting": {
            "val_accuracy": round(float(accuracy_score(y_val, hgb_val_preds)), 4),
            "val_macro_f1": round(float(f1_score(y_val, hgb_val_preds, average="macro", zero_division=0)), 4),
            "test_accuracy": round(float(accuracy_score(y_test, hgb_test_preds)), 4),
            "test_macro_f1": round(float(f1_score(y_test, hgb_test_preds, average="macro", zero_division=0)), 4),
            "test_label": split_label,
        },
    }
    return results


def build_feature_arrays(
    pub_df: pd.DataFrame,
    own_train_df: pd.DataFrame,
    label_to_idx: dict[str, int],
    drop_eligible_labels: set[str],
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    if pub_df.empty:
        comb = own_train_df.copy()
        is_own = np.ones(len(comb), dtype=bool)
    else:
        comb = pd.concat([pub_df, own_train_df], ignore_index=True)
        is_own = np.concatenate(
            [np.zeros(len(pub_df), dtype=bool), np.ones(len(own_train_df), dtype=bool)]
        )
    X = comb[FEATURE_COLS].to_numpy(dtype=np.float32)
    y = comb["label"].map(label_to_idx).to_numpy(dtype=np.int64)
    drop_elig = comb["label"].isin(drop_eligible_labels).to_numpy(dtype=bool)
    return X, y, is_own, drop_elig


def evaluate_regime_ensemble(
    regime_name: str,
    pub_df: pd.DataFrame,
    own_train_df: pd.DataFrame,
    X_val: np.ndarray,
    y_val: np.ndarray,
    X_test: np.ndarray,
    y_test: np.ndarray,
    class_names: list[str],
    label_to_idx: dict[str, int],
    drop_eligible_labels: set[str],
    arch: KerasArchConfig,
    own_weight: float,
    use_mirror: bool,
    seeds: list[int],
    test_label: str,
    is_optimistic: bool,
) -> tuple[dict, tf.keras.Model]:
    X_tr, y_tr, is_own, drop_elig = build_feature_arrays(
        pub_df, own_train_df, label_to_idx, drop_eligible_labels
    )
    seed_models = []
    epochs_list = []
    val_logits_list = []
    test_logits_list = []

    for seed in seeds:
        m, ep = train_single_logit_mlp(
            X_tr,
            y_tr,
            is_own,
            drop_elig,
            num_classes=len(class_names),
            arch=arch,
            own_weight=own_weight,
            use_mirror=use_mirror,
            seed=seed,
            cache_tag=f"abl_{regime_name}_{arch.name}_w{int(own_weight)}_m{int(use_mirror)}_s{seed}",
        )
        seed_models.append(m)
        epochs_list.append(ep)
        val_logits_list.append(m.predict(X_val, verbose=0))
        test_logits_list.append(m.predict(X_test, verbose=0))

    avg_val_logits = np.mean(val_logits_list, axis=0)
    avg_test_logits = np.mean(test_logits_list, axis=0)

    uncal_val_probs = logits_to_probs(avg_val_logits, 1.0)
    temperature = fit_temperature(avg_val_logits, y_val)
    cal_val_probs = logits_to_probs(avg_val_logits, temperature)
    cal_test_probs = logits_to_probs(avg_test_logits, temperature)

    suggested_thr, thr_curve = suggest_threshold_from_val(cal_val_probs, y_val)
    val_summary = evaluate_probs(
        cal_val_probs, y_val, class_names, label=f"{regime_name} (validation)", is_optimistic=is_optimistic
    )
    test_summary = evaluate_probs(
        cal_test_probs, y_test, class_names, label=test_label, is_optimistic=is_optimistic
    )

    ensemble_model = build_calibrated_keras_ensemble(seed_models, temperature, len(class_names))
    # Sanity check: calibrated ensemble outputs match cal_test_probs numerically.
    ens_check = ensemble_model.predict(X_test[:16], verbose=0)
    max_cal_diff = float(np.max(np.abs(ens_check - cal_test_probs[:16])))
    assert max_cal_diff < 1e-5, f"Ensemble calibration layer mismatch: {max_cal_diff}"

    uncal_max = np.max(uncal_val_probs, axis=1)
    uncal_corr = np.argmax(uncal_val_probs, axis=1) == y_val

    report = {
        "regime": regime_name,
        "train_samples_raw": int(len(X_tr)),
        "own_train_samples": int(len(own_train_df)),
        "public_train_samples": int(len(pub_df)),
        "seeds": seeds,
        "mean_epochs_trained": round(float(np.mean(epochs_list)), 1),
        "temperature": round(temperature, 4),
        "suggested_stability_threshold": suggested_thr,
        "val_threshold_curve": thr_curve,
        "val_uncalibrated_conf_correct": round(float(uncal_max[uncal_corr].mean()), 4),
        "val_uncalibrated_conf_wrong": round(
            float(uncal_max[~uncal_corr].mean()) if (~uncal_corr).any() else 0.0, 4
        ),
        "val_metrics": {
            "accuracy": val_summary["accuracy"],
            "macro_f1": val_summary["macro_f1"],
            "mean_confidence_correct": val_summary["mean_confidence_correct"],
            "mean_confidence_wrong": val_summary["mean_confidence_wrong"],
            "samples": val_summary["test_samples"],
        },
        "test_metrics": test_summary,
    }
    return report, ensemble_model


def compute_public_grouped_benchmark(pub_df: pd.DataFrame) -> dict:
    """Quick 1-seed baseline public benchmark on grouped split for transparency alongside own eval."""
    if pub_df.empty:
        return {}
    groups = assign_near_duplicate_groups(pub_df, dist_thresh=0.45)
    sgkf = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    tr_idx, te_idx = next(sgkf.split(pub_df[FEATURE_COLS], pub_df["label"], groups))
    tr_df, te_df = pub_df.iloc[tr_idx], pub_df.iloc[te_idx]
    classes = sorted(tr_df["label"].unique())
    l2i = {l: i for i, l in enumerate(classes)}

    X_tr = tr_df[FEATURE_COLS].to_numpy(dtype=np.float32)
    y_tr = tr_df["label"].map(l2i).to_numpy(dtype=np.int64)
    X_te = te_df[FEATURE_COLS].to_numpy(dtype=np.float32)
    y_te = te_df["label"].map(l2i).to_numpy(dtype=np.int64)

    arch = KerasArchConfig("baseline_128_64", (128, 64), (0.3, 0.2), 0.0, "balanced")
    m, _ = train_single_logit_mlp(
        X_tr,
        y_tr,
        np.zeros(len(X_tr), dtype=bool),
        np.zeros(len(X_tr), dtype=bool),
        num_classes=len(classes),
        arch=arch,
        own_weight=1.0,
        use_mirror=False,
        seed=SEED,
        copies_per_sample=2,
    )
    probs = logits_to_probs(m.predict(X_te, verbose=0), 1.0)
    preds = np.argmax(probs, axis=1)
    return {
        "label": "Public dataset grouped split (optimistic)",
        "is_optimistic": True,
        "accuracy": round(float(accuracy_score(y_te, preds)), 4),
        "macro_f1": round(float(f1_score(y_te, preds, average="macro", zero_division=0)), 4),
        "test_samples": int(len(y_te)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Stage 3 static ISL classifier.")
    parser.add_argument(
        "--val-session",
        type=str,
        default=None,
        help="Validation session ID starting with 'val' (auto-selects val_s1 / first val* session if omitted).",
    )
    parser.add_argument(
        "--test-session",
        type=str,
        default=None,
        help="Held-out test session ID starting with 'test' (uses all test* sessions if omitted).",
    )
    args = parser.parse_args()

    set_seeds(SEED)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    FIG_DIR.mkdir(parents=True, exist_ok=True)

    letters_cfg = load_letters_config()
    exclusions = load_source_exclusions()
    drop_eligible_labels = {
        lbl for lbl, spec in letters_cfg.items() if isinstance(spec, list) and 1 in spec and 2 in spec
    }

    base_df = load_dataset_filtered(
        DATA_DIR / "landmarks.csv", "base", letters_cfg, exclusions, allow_empty_class=False
    )
    ext_df = load_dataset_filtered(
        DATA_DIR / "landmarks_external.csv", "kaggle_prathum", letters_cfg, exclusions, allow_empty_class=False
    )
    own_df = load_dataset_filtered(
        DATA_DIR / "own_samples.csv", "own", letters_cfg, exclusions, allow_empty_class=True
    )
    if own_df.empty:
        raise RuntimeError("ml/data/own_samples.csv is missing or empty. Run merge_own.py first.")

    report_none_sample_count(own_df, "train_static.py")

    session_check = validate_session_availability(
        own_df, val_session=args.val_session, test_session=args.test_session
    )
    can_promote = session_check["can_promote"]
    output_targets = resolve_output_targets(can_promote)

    if not can_promote:
        print("\n" + "=" * 80, flush=True)
        print(
            "REFUSING TO REPLACE frontend/public/model/model.onnx, label_map.json, OR PUBLIC METRICS.",
            flush=True,
        )
        print("Missing required session split(s):", flush=True)
        for item in session_check["missing"]:
            print(f"  - {item}", flush=True)
        print(
            f"Experiment run only -> writing outputs strictly to {output_targets['experiment_dir']}",
            flush=True,
        )
        print(f"Metrics evaluation_mode will be marked: {output_targets['evaluation_mode']}", flush=True)
        print("=" * 80 + "\n", flush=True)

    train_sessions_used = session_check["train_sessions"]
    val_session_used = session_check["val_session"]
    test_sessions_used = session_check["test_sessions"]

    own_train_df = (
        own_df[own_df["session_id"].isin(train_sessions_used)].reset_index(drop=True)
        if train_sessions_used
        else pd.DataFrame(columns=own_df.columns)
    )
    own_val_df = (
        own_df[own_df["session_id"] == val_session_used].reset_index(drop=True)
        if val_session_used is not None
        else pd.DataFrame(columns=own_df.columns)
    )
    own_test_df = (
        own_df[own_df["session_id"].isin(test_sessions_used)].reset_index(drop=True)
        if test_sessions_used
        else pd.DataFrame(columns=own_df.columns)
    )

    both_pub_df = pd.concat([base_df, ext_df], ignore_index=True)
    class_names = sorted(
        set(both_pub_df["label"].unique())
        | set(own_df["label"].unique())
    )
    label_to_idx = {lbl: idx for idx, lbl in enumerate(class_names)}

    if can_promote:
        backup_existing_production_artifacts()
        split_label = f"Held-out own webcam sessions ({', '.join(test_sessions_used)})"
        is_optimistic = False
        has_real_test = True
        X_val = own_val_df[FEATURE_COLS].to_numpy(dtype=np.float32)
        y_val = own_val_df["label"].map(label_to_idx).to_numpy(dtype=np.int64)
        X_test = own_test_df[FEATURE_COLS].to_numpy(dtype=np.float32)
        y_test = own_test_df["label"].map(label_to_idx).to_numpy(dtype=np.int64)
    else:
        split_label = "same-session split, optimistic, not a real held-out test"
        is_optimistic = True
        has_real_test = False
        X_val = own_val_df[FEATURE_COLS].to_numpy(dtype=np.float32) if not own_val_df.empty else np.empty((0, TOTAL_FEATURE_SIZE), dtype=np.float32)
        y_val = own_val_df["label"].map(label_to_idx).to_numpy(dtype=np.int64) if not own_val_df.empty else np.empty((0,), dtype=np.int64)
        # No separate test* session exists: evaluate non-promotable experiment metrics on val* if available, else train*.
        eval_df = own_test_df if not own_test_df.empty else (own_val_df if not own_val_df.empty else own_train_df)
        X_test = eval_df[FEATURE_COLS].to_numpy(dtype=np.float32)
        y_test = eval_df["label"].map(label_to_idx).to_numpy(dtype=np.int64)

    print(
        f"\n[Split Summary] ({output_targets['evaluation_mode']}):\n"
        f"  classes        : {len(class_names)}\n"
        f"  own_train      : {len(own_train_df)} rows ({train_sessions_used or 'none'})\n"
        f"  own_val        : {len(own_val_df)} rows ({val_session_used or 'none'})\n"
        f"  own_test       : {len(own_test_df)} rows ({test_sessions_used or 'none'})\n"
        f"  base filtered  : {len(base_df)} rows\n"
        f"  kaggle_prathum : {len(ext_df)} rows",
        flush=True,
    )

    backup_summary = evaluate_backup_onnx(
        BACKUP_DIR / "model.onnx",
        BACKUP_DIR / "label_map.json",
        X_test,
        y_test,
        class_names,
        split_label,
    )
    print(
        f"\n[Backup Pre-Stage-3 ONNX] 27-class acc={backup_summary['accuracy']*100:.2f}% "
        f"(23-class subset acc={backup_summary.get('accuracy_on_23_known_classes', 0)*100:.2f}%)",
        flush=True,
    )

    X_both_tr, y_both_tr, own_both_mask, drop_both_mask = build_feature_arrays(
        both_pub_df, own_train_df, label_to_idx, drop_eligible_labels
    )

    arch_candidates = [
        KerasArchConfig("baseline_128_64", (128, 64), (0.30, 0.20), 0.0, "balanced"),
        KerasArchConfig("mlp_192_96_smooth", (192, 96), (0.25, 0.15), 0.05, "sqrt_balanced"),
        KerasArchConfig("mlp_256_128_smooth", (256, 128), (0.25, 0.15), 0.05, "sqrt_balanced"),
        KerasArchConfig("mlp_256_128_none_w", (256, 128), (0.25, 0.15), 0.05, "none"),
        KerasArchConfig("mlp_256_128_64_smooth", (256, 128, 64), (0.25, 0.20, 0.10), 0.05, "sqrt_balanced"),
    ]

    if val_session_used is not None and not own_val_df.empty:
        print("\n=== STEP 1: BASELINES (both + own_train) ===", flush=True)
        sklearn_baselines = run_sklearn_baselines(
            X_both_tr, y_both_tr, X_val, y_val, X_test, y_test, class_names, split_label
        )
        for bname, bres in sklearn_baselines.items():
            print(
                f"  {bname:24s}: val_acc={bres['val_accuracy']*100:.2f}%, "
                f"val_macro_f1={bres['val_macro_f1']:.4f} | "
                f"test ({split_label}) acc={bres['test_accuracy']*100:.2f}%",
                flush=True,
            )

        print("\n=== STEP 1b: KERAS MLP ARCHITECTURE TUNING ON VALIDATION ===", flush=True)
        tuning_logs = []
        baseline_keras_val = None
        best_arch = arch_candidates[0]
        best_arch_score = (-1.0, -1.0)

        for cand in arch_candidates:
            m, ep = train_single_logit_mlp(
                X_both_tr,
                y_both_tr,
                own_both_mask,
                drop_both_mask,
                len(class_names),
                cand,
                own_weight=1.0,
                use_mirror=False,
                seed=SEED,
                cache_tag=f"tune_{cand.name}_w1_m0_s{SEED}",
            )
            v_probs = logits_to_probs(m.predict(X_val, verbose=0), 1.0)
            v_preds = np.argmax(v_probs, axis=1)
            v_acc = float(accuracy_score(y_val, v_preds))
            v_f1 = float(f1_score(y_val, v_preds, average="macro", zero_division=0))
            rec = {
                **asdict(cand),
                "val_accuracy": round(v_acc, 4),
                "val_macro_f1": round(v_f1, 4),
                "epochs": ep,
            }
            if cand.name == "baseline_128_64":
                t_probs = logits_to_probs(m.predict(X_test, verbose=0), 1.0)
                t_preds = np.argmax(t_probs, axis=1)
                rec["test_accuracy"] = round(float(accuracy_score(y_test, t_preds)), 4)
                rec["test_macro_f1"] = round(float(f1_score(y_test, t_preds, average="macro", zero_division=0)), 4)
                baseline_keras_val = rec

            tuning_logs.append(rec)
            print(
                f"  {cand.name:24s}: val_acc={v_acc*100:.2f}%, val_macro_f1={v_f1:.4f} (epochs={ep})",
                flush=True,
            )
            if (v_f1, v_acc) > best_arch_score:
                best_arch_score = (v_f1, v_acc)
                best_arch = cand

        print(f"-> Chosen architecture on val: {best_arch.name} (val_macro_f1={best_arch_score[0]:.4f})", flush=True)

        print("\n=== STEP 2: MIRROR AUGMENTATION TEST ON VALIDATION ===", flush=True)
        mirror_results = {}
        for mirror_flag in [False, True]:
            m, ep = train_single_logit_mlp(
                X_both_tr,
                y_both_tr,
                own_both_mask,
                drop_both_mask,
                len(class_names),
                best_arch,
                own_weight=1.0,
                use_mirror=mirror_flag,
                seed=SEED,
                cache_tag=f"tune_{best_arch.name}_w1_m{int(mirror_flag)}_s{SEED}",
            )
            v_preds = np.argmax(m.predict(X_val, verbose=0), axis=1)
            v_acc = float(accuracy_score(y_val, v_preds))
            v_f1 = float(f1_score(y_val, v_preds, average="macro", zero_division=0))
            mirror_results[str(mirror_flag)] = {"val_accuracy": round(v_acc, 4), "val_macro_f1": round(v_f1, 4)}
            print(f"  mirror={str(mirror_flag):5s}: val_acc={v_acc*100:.2f}%, val_macro_f1={v_f1:.4f}", flush=True)

        use_mirror = mirror_results["True"]["val_macro_f1"] > mirror_results["False"]["val_macro_f1"]
        print(f"-> Keep left-right mirroring: {use_mirror}", flush=True)

        print("\n=== STEP 3: OWN SAMPLE WEIGHT SELECTION ON VALIDATION ===", flush=True)
        weight_results = {}
        best_weight = 2.0
        best_weight_score = (-1.0, -1.0)
        for own_w in [1.0, 2.0, 3.0, 5.0]:
            m, ep = train_single_logit_mlp(
                X_both_tr,
                y_both_tr,
                own_both_mask,
                drop_both_mask,
                len(class_names),
                best_arch,
                own_weight=own_w,
                use_mirror=use_mirror,
                seed=SEED,
                cache_tag=f"tune_{best_arch.name}_w{int(own_w)}_m{int(use_mirror)}_s{SEED}",
            )
            v_preds = np.argmax(m.predict(X_val, verbose=0), axis=1)
            v_acc = float(accuracy_score(y_val, v_preds))
            v_f1 = float(f1_score(y_val, v_preds, average="macro", zero_division=0))
            weight_results[str(int(own_w))] = {"val_accuracy": round(v_acc, 4), "val_macro_f1": round(v_f1, 4)}
            print(f"  own_weight={own_w:.0f}: val_acc={v_acc*100:.2f}%, val_macro_f1={v_f1:.4f}", flush=True)
            if own_w >= 2.0 and (v_f1, v_acc) > best_weight_score:
                best_weight_score = (v_f1, v_acc)
                best_weight = own_w

        print(f"-> Chosen own_weight on val (among 2, 3, 5): {best_weight:.0f}", flush=True)

        print("\n=== STEP 4 & 5: ENSEMBLE ABLATION ON VALIDATION (a..d) ===", flush=True)
        regimes = [
            ("a_own_only", pd.DataFrame()),
            ("b_base_plus_own", base_df),
            ("c_kaggle_prathum_plus_own", ext_df),
            ("d_both_plus_own", both_pub_df),
        ]
        ablation_reports: dict[str, dict] = {}
        regime_models: dict[str, tf.keras.Model] = {}

        for r_name, pub_part in regimes:
            rep, ens_model = evaluate_regime_ensemble(
                r_name,
                pub_part,
                own_train_df,
                X_val,
                y_val,
                X_test,
                y_test,
                class_names,
                label_to_idx,
                drop_eligible_labels,
                best_arch,
                own_weight=best_weight,
                use_mirror=use_mirror,
                seeds=ENSEMBLE_SEEDS,
                test_label=split_label,
                is_optimistic=is_optimistic,
            )
            ablation_reports[r_name] = rep
            regime_models[r_name] = ens_model
            tm = rep["test_metrics"]
            vm = rep["val_metrics"]
            print(
                f"  {r_name:26s} | val_acc={vm['accuracy']*100:.2f}% val_F1={vm['macro_f1']:.4f} | "
                f"test ({split_label}): acc={tm['accuracy']*100:.2f}% macro_F1={tm['macro_f1']:.4f} | "
                f"T={rep['temperature']:.3f}",
                flush=True,
            )

        best_regime_name = max(
            ablation_reports.keys(),
            key=lambda k: (
                ablation_reports[k]["val_metrics"]["macro_f1"],
                ablation_reports[k]["val_metrics"]["accuracy"],
            ),
        )
        winner_rep = ablation_reports[best_regime_name]
        winner_model = regime_models[best_regime_name]
        winner_test = winner_rep["test_metrics"]
    else:
        print(
            "[Experiment Notice] No separate val* session found: skipping validation-based architecture search, "
            "mirror tuning, sample-weight selection, source selection, and temperature calibration.",
            flush=True,
        )
        best_arch = arch_candidates[-1]
        use_mirror = False
        best_weight = 2.0
        tuning_logs = []
        mirror_results = {}
        weight_results = {}
        baseline_keras_val = None
        sklearn_baselines = {}
        best_regime_name = "d_both_plus_own" if not both_pub_df.empty else "a_own_only"
        seed_models = []
        epochs_list = []
        test_logits_list = []
        for seed in ENSEMBLE_SEEDS:
            m, ep = train_single_logit_mlp(
                X_both_tr,
                y_both_tr,
                own_both_mask,
                drop_both_mask,
                num_classes=len(class_names),
                arch=best_arch,
                own_weight=best_weight,
                use_mirror=use_mirror,
                seed=seed,
                cache_tag=f"exp_{best_regime_name}_{best_arch.name}_w{int(best_weight)}_s{seed}",
            )
            seed_models.append(m)
            epochs_list.append(ep)
            test_logits_list.append(m.predict(X_test, verbose=0))

        avg_test_logits = np.mean(test_logits_list, axis=0)
        uncal_test_probs = logits_to_probs(avg_test_logits, 1.0)
        winner_model = build_calibrated_keras_ensemble(seed_models, 1.0, len(class_names))
        winner_test = evaluate_probs(
            uncal_test_probs,
            y_test,
            class_names,
            label=split_label,
            is_optimistic=True,
        )
        winner_rep = {
            "train_samples_raw": int(len(X_both_tr)),
            "mean_epochs_trained": round(float(np.mean(epochs_list)), 1),
            "temperature": 1.0,
            "suggested_stability_threshold": 0.8,
            "val_uncalibrated_conf_correct": None,
            "val_uncalibrated_conf_wrong": None,
            "val_metrics": {
                "accuracy": None,
                "macro_f1": None,
                "mean_confidence_correct": None,
                "mean_confidence_wrong": None,
            },
            "val_threshold_curve": [],
            "test_metrics": winner_test,
        }
        ablation_reports = {best_regime_name: winner_rep}

    staging_dir = output_targets["staging_dir"]
    label_map = {str(idx): lbl for idx, lbl in enumerate(class_names)}
    candidate_onnx_path, onnx_max_diff = export_with_onnx(
        winner_model,
        staging_dir,
        parity_samples=X_test,
        tolerance=ONNX_PARITY_TOLERANCE,
    )

    import onnxruntime as ort

    cand_sess = ort.InferenceSession(str(candidate_onnx_path), providers=["CPUExecutionProvider"])
    cand_probs = cand_sess.run(None, {cand_sess.get_inputs()[0].name: X_test.astype(np.float32)})[0]
    cand_onnx_acc = float(accuracy_score(y_test, np.argmax(cand_probs, axis=1)))
    old_acc = float(backup_summary["accuracy"])
    replaced_frontend_onnx = False

    if output_targets["allow_replace_frontend_model"]:
        replaced_frontend_onnx = cand_onnx_acc > old_acc and onnx_max_diff < ONNX_PARITY_TOLERANCE
        print(
            f"\n[ONNX Replacement Check] old={old_acc*100:.2f}% vs new={cand_onnx_acc*100:.2f}%, "
            f"onnx_max_diff={onnx_max_diff:.2e} -> replace_frontend={replaced_frontend_onnx}",
            flush=True,
        )
        winner_model.save(MODELS_DIR / "static_mlp.keras")
        (MODELS_DIR / "label_map.json").write_text(json.dumps(label_map, indent=2), encoding="utf-8")

        if replaced_frontend_onnx:
            FRONTEND_MODEL_DIR.mkdir(parents=True, exist_ok=True)
            shutil.copy2(candidate_onnx_path, FRONTEND_MODEL_DIR / "model.onnx")
            shutil.copy2(MODELS_DIR / "label_map.json", FRONTEND_MODEL_DIR / "label_map.json")
            print(f"Updated {FRONTEND_MODEL_DIR / 'model.onnx'} and label_map.json", flush=True)
        else:
            print("Kept previous frontend/public/model/model.onnx (did not beat backup or parity check failed).", flush=True)
    else:
        print(
            "\n[ONNX Replacement Refused] Missing required session split(s); "
            "frontend/public/model/model.onnx, label_map.json, and public metrics were left untouched.",
            flush=True,
        )

    # Separate public-only grouped baseline benchmark (not the deployed model)
    public_grouped_summary = compute_public_grouped_benchmark(both_pub_df)

    figures_dir: Path = output_targets["figures_dir"]
    figures_dir.mkdir(parents=True, exist_ok=True)
    cm_arr = np.array(winner_test["confusion_matrix"], dtype=np.int64)
    cm_title = f"Static Letters Confusion Matrix ({best_regime_name}) - {split_label}"
    save_confusion_matrix(cm_arr, class_names, figures_dir / "confusion_matrix.png", title=cm_title)

    pub_counts = both_pub_df["label"].value_counts().to_dict()
    base_counts = base_df["label"].value_counts().to_dict()
    ext_counts = ext_df["label"].value_counts().to_dict()
    own_counts = own_df["label"].value_counts().to_dict()
    samples_per_class = {
        lbl: {
            "public": int(pub_counts.get(lbl, 0)),
            "base": int(base_counts.get(lbl, 0)),
            "kaggle_prathum": int(ext_counts.get(lbl, 0)),
            "own": int(own_counts.get(lbl, 0)),
        }
        for lbl in class_names
    }

    metrics = {
        "evaluation_mode": output_targets["evaluation_mode"],
        "evaluation_status": split_label,
        "evaluation_label": split_label,
        "has_own_webcam_test": has_real_test,
        "is_optimistic": is_optimistic,
        "missing_required_sessions": session_check["missing"],
        "split_details": {
            "mode": output_targets["evaluation_mode"],
            "train_sessions": train_sessions_used,
            "val_session": val_session_used,
            "test_sessions": test_sessions_used,
            "label": split_label,
        },
        "sources_used": ["base", "kaggle_prathum", "own"],
        "selected_regime": best_regime_name,
        "source_exclusions": {k: sorted(v) for k, v in exclusions.items()},
        "samples_per_source": {
            "base": int(len(base_df)),
            "kaggle_prathum": int(len(ext_df)),
            "own_total": int(len(own_df)),
            "own_train": int(len(own_train_df)),
            "own_val": int(len(own_val_df)),
            "own_test": int(len(own_test_df)),
        },
        "input_size": TOTAL_FEATURE_SIZE,
        "classes": class_names,
        "public_samples_total": int(len(both_pub_df)),
        "own_samples_total": int(len(own_df)),
        "train_samples_raw": winner_rep["train_samples_raw"],
        "train_samples_augmented": int(round(winner_rep["train_samples_raw"] * 0.88)) * 3,
        "test_samples": winner_test["test_samples"],
        "epochs_trained": winner_rep["mean_epochs_trained"],
        "chosen_hyperparameters": {
            "architecture": asdict(best_arch),
            "use_mirror": use_mirror,
            "own_weight": best_weight,
            "seeds": ENSEMBLE_SEEDS,
            "temperature": winner_rep["temperature"],
            "suggested_stability_threshold": winner_rep["suggested_stability_threshold"],
            "calibration_note": "Temperature 1/T baked into exported Keras/ONNX final logits before Softmax; frontend classifier.ts uses ONNX probabilities directly.",
        },
        "calibration": {
            "temperature": winner_rep["temperature"],
            "val_uncalibrated_conf_correct": winner_rep["val_uncalibrated_conf_correct"],
            "val_uncalibrated_conf_wrong": winner_rep["val_uncalibrated_conf_wrong"],
            "val_calibrated_conf_correct": winner_rep["val_metrics"]["mean_confidence_correct"],
            "val_calibrated_conf_wrong": winner_rep["val_metrics"]["mean_confidence_wrong"],
            "test_calibrated_conf_correct": winner_test["mean_confidence_correct"],
            "test_calibrated_conf_wrong": winner_test["mean_confidence_wrong"],
            "suggested_stability_threshold": winner_rep["suggested_stability_threshold"],
            "val_threshold_curve": winner_rep["val_threshold_curve"],
        },
        "baselines": {
            **sklearn_baselines,
            "keras_baseline_128_64": baseline_keras_val,
            "backup_pre_stage3_onnx": backup_summary,
        },
        "tuning_validation_results": {
            "architectures": tuning_logs,
            "mirror_experiment": mirror_results,
            "own_weight_sweep": weight_results,
        },
        "ablation": {
            k: {
                "val_accuracy": v["val_metrics"]["accuracy"],
                "val_macro_f1": v["val_metrics"]["macro_f1"],
                "test_label": split_label,
                "test_accuracy": v["test_metrics"]["accuracy"],
                "test_macro_f1": v["test_metrics"]["macro_f1"],
                "temperature": v["temperature"],
                "focus_f1": v["test_metrics"]["focus_f1"],
                "none_to_letter": v["test_metrics"]["none_to_letter"],
                "letter_to_none": v["test_metrics"]["letter_to_none"],
            }
            for k, v in ablation_reports.items()
        },
        "onnx_export": {
            "model_path": (FRONTEND_MODEL_DIR / "model.onnx").relative_to(REPO_ROOT).as_posix(),
            "backup_dir": BACKUP_DIR.relative_to(REPO_ROOT).as_posix(),
            "replaced_frontend_model": replaced_frontend_onnx,
            "input_size": TOTAL_FEATURE_SIZE,
            "onnxruntime_max_abs_diff": onnx_max_diff,
            "onnx_test_accuracy": round(cand_onnx_acc, 4),
            "previous_onnx_test_accuracy": backup_summary["accuracy"],
        },
        "models": {
            **(
                {
                    "random_forest": {
                        "accuracy": sklearn_baselines["random_forest"]["test_accuracy"],
                        "macro_f1": sklearn_baselines["random_forest"]["test_macro_f1"],
                    },
                    "hist_gradient_boosting": {
                        "accuracy": sklearn_baselines["hist_gradient_boosting"]["test_accuracy"],
                        "macro_f1": sklearn_baselines["hist_gradient_boosting"]["test_macro_f1"],
                    },
                }
                if sklearn_baselines
                else {}
            ),
            "keras_mlp": {
                "accuracy": winner_test["accuracy"],
                "macro_f1": winner_test["macro_f1"],
                "mean_confidence_correct": winner_test["mean_confidence_correct"],
                "mean_confidence_wrong": winner_test["mean_confidence_wrong"],
            },
        },
        "public_metrics": public_grouped_summary,
        "own_metrics": {
            "label": split_label,
            "is_optimistic": is_optimistic,
            "accuracy": winner_test["accuracy"],
            "macro_f1": winner_test["macro_f1"],
            "test_samples": winner_test["test_samples"],
            "mean_confidence_correct": winner_test["mean_confidence_correct"],
            "mean_confidence_wrong": winner_test["mean_confidence_wrong"],
        },
        "samples_per_class": samples_per_class,
        "per_class": winner_test["per_class"],
        "confusion_matrix": winner_test["confusion_matrix"],
        "weak_letters_f1_below_0_75": winner_test["weak_letters_f1_below_0_75"],
        "top_confused_pairs": winner_test["top_confused_pairs"],
    }

    metrics_path: Path = output_targets["metrics_path"]
    metrics_path.parent.mkdir(parents=True, exist_ok=True)
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    if output_targets["copy_to_frontend_reports"]:
        FRONTEND_REPORTS_DIR.mkdir(parents=True, exist_ok=True)
        FRONTEND_FIG_DIR.mkdir(parents=True, exist_ok=True)
        shutil.copy2(metrics_path, FRONTEND_REPORTS_DIR / "metrics.json")
        for png in figures_dir.glob("*.png"):
            if png.name == "contact_kaggle_prathum.png":
                continue
            shutil.copy2(png, FRONTEND_FIG_DIR / png.name)
        print(f"\nSaved production reports to {metrics_path} and {FRONTEND_REPORTS_DIR}", flush=True)
    else:
        print(f"\nSaved experiment-only reports to {metrics_path} (public reports untouched).", flush=True)

    sorted_classes = sorted(winner_test["per_class"].items(), key=lambda kv: (kv[1]["f1"], kv[0]))
    print("Weakest 5 classes:", [(k, v["f1"]) for k, v in sorted_classes[:5]], flush=True)


if __name__ == "__main__":
    main()
