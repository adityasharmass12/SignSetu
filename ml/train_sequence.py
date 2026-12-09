import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import tensorflow as tf
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedGroupKFold, StratifiedShuffleSplit
from sklearn.utils.class_weight import compute_class_weight

from merge_sequences import RAW_SEQ_DIR, merge_sequence_csvs
from sequence_features import (
    FRAME_FEATURE_SIZE,
    IDLE_WORD_LABEL,
    SEQUENCE_LENGTH,
    WORD_LABELS,
)

ML_DIR = Path(__file__).resolve().parent
REPO_ROOT = ML_DIR.parent
DATA_CSV = ML_DIR / "data" / "own_sequences.csv"
MODELS_DIR = ML_DIR / "models"
REPORTS_DIR = ML_DIR / "reports"
FRONTEND_SEQ_DIR = REPO_ROOT / "frontend" / "public" / "model_seq"

TOTAL_FLAT_DIM = SEQUENCE_LENGTH * FRAME_FEATURE_SIZE
FEATURE_COLS = [f"f{i}" for i in range(TOTAL_FLAT_DIM)]
TRAJ_START = FRAME_FEATURE_SIZE - 4
SEED = 42


def set_seeds(seed: int = SEED) -> None:
    np.random.seed(seed)
    tf.random.set_seed(seed)


def _valid_frame_mask(seq: np.ndarray) -> np.ndarray:
    return np.linalg.norm(seq, axis=1) > 1e-6


def augment_sequence(seq: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    out = seq.copy()
    valid_mask = _valid_frame_mask(out)
    valid_indices = np.where(valid_mask)[0]
    if len(valid_indices) == 0:
        return out

    # 1. Small time warp on valid segment
    valid_len = int(valid_indices[-1] + 1)
    if valid_len >= 4:
        warp_factor = rng.uniform(0.85, 1.15)
        warped_len = max(2, min(SEQUENCE_LENGTH, int(round(valid_len * warp_factor))))
        src_t = np.linspace(0, valid_len - 1, valid_len)
        dst_t = np.linspace(0, valid_len - 1, warped_len)
        warped = np.zeros_like(out)
        for col in range(FRAME_FEATURE_SIZE):
            warped[:warped_len, col] = np.interp(dst_t, src_t, out[:valid_len, col])
        out = warped

    # 2. Small time shift (+/- 3 frames)
    shift = int(rng.integers(-3, 4))
    if shift != 0:
        shifted = np.zeros_like(out)
        if shift > 0:
            shifted[shift:] = out[:-shift]
        else:
            shifted[:shift] = out[-shift:]
        out = shifted

    non_zero = _valid_frame_mask(out)
    if not non_zero.any():
        return seq.copy()

    # 3. Gaussian noise on active frames (hands + trajectory)
    noise = rng.normal(0.0, 0.015, size=out.shape).astype(np.float32)
    out[non_zero] += noise[non_zero]

    # 4. Global scale & offset on trajectory features (last 4 dims) without mirroring
    traj_scale = rng.uniform(0.90, 1.10)
    traj_dx = rng.uniform(-0.04, 0.04)
    traj_dy = rng.uniform(-0.04, 0.04)
    for slot in range(2):
        cx = TRAJ_START + slot * 2
        cy = cx + 1
        has_wrist = (np.abs(out[:, cx]) + np.abs(out[:, cy])) > 1e-4
        if has_wrist.any():
            out[has_wrist, cx] = np.clip(out[has_wrist, cx] * traj_scale + traj_dx, 0.0, 1.0)
            out[has_wrist, cy] = np.clip(out[has_wrist, cy] * traj_scale + traj_dy, 0.0, 1.0)

    return out


def augment_training_sequences(
    X: np.ndarray,
    y: np.ndarray,
    rng: np.random.Generator,
    copies_per_take: int = 5,
) -> tuple[np.ndarray, np.ndarray]:
    aug_X = [X]
    aug_y = [y]
    for _ in range(copies_per_take):
        batch = np.stack([augment_sequence(seq, rng) for seq in X], axis=0)
        aug_X.append(batch)
        aug_y.append(y.copy())
    return np.concatenate(aug_X, axis=0), np.concatenate(aug_y, axis=0)


def build_conv1d_model(seq_len: int, frame_dim: int, num_classes: int) -> tf.keras.Model:
    model = tf.keras.Sequential(
        [
            tf.keras.layers.Input(shape=(seq_len, frame_dim)),
            tf.keras.layers.Conv1D(64, kernel_size=5, padding="same", activation="relu"),
            tf.keras.layers.BatchNormalization(),
            tf.keras.layers.Conv1D(96, kernel_size=5, padding="same", activation="relu"),
            tf.keras.layers.BatchNormalization(),
            tf.keras.layers.Conv1D(128, kernel_size=3, padding="same", activation="relu"),
            tf.keras.layers.GlobalAveragePooling1D(),
            tf.keras.layers.Dropout(0.35),
            tf.keras.layers.Dense(64, activation="relu"),
            tf.keras.layers.Dropout(0.25),
            tf.keras.layers.Dense(num_classes, activation="softmax"),
        ]
    )
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def build_gru_model(seq_len: int, frame_dim: int, num_classes: int) -> tf.keras.Model:
    model = tf.keras.Sequential(
        [
            tf.keras.layers.Input(shape=(seq_len, frame_dim)),
            tf.keras.layers.GRU(64, return_sequences=True),
            tf.keras.layers.Dropout(0.25),
            tf.keras.layers.GRU(32),
            tf.keras.layers.Dropout(0.25),
            tf.keras.layers.Dense(num_classes, activation="softmax"),
        ]
    )
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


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


def export_sequence_onnx(
    model: tf.keras.Model,
    onnx_path: Path,
    seq_len: int,
    frame_dim: int,
) -> float:
    import onnxruntime as ort
    import tf2onnx

    onnx_path.parent.mkdir(parents=True, exist_ok=True)
    spec = (tf.TensorSpec((None, seq_len, frame_dim), tf.float32, name="sequence_input"),)

    @tf.function(input_signature=spec)
    def serving_fn(x):
        return {"probs": model(x, training=False)}

    tf2onnx.convert.from_function(
        serving_fn,
        input_signature=spec,
        opset=13,
        output_path=str(onnx_path),
    )

    sample = np.random.default_rng(SEED).normal(size=(3, seq_len, frame_dim)).astype(np.float32)
    keras_out = model(sample, training=False).numpy()

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    input_meta = session.get_inputs()[0]
    onnx_out = session.run(None, {input_meta.name: sample})[0]
    max_diff = float(np.max(np.abs(keras_out - onnx_out)))
    print(
        f"ONNX sequence export: input=({input_meta.name}, shape={input_meta.shape}), "
        f"max_abs_diff_vs_keras={max_diff:.2e}"
    )
    if max_diff > 1e-5:
        raise RuntimeError(f"ONNX verification exceeded 1e-5: {max_diff}")
    return max_diff


def train_and_evaluate(
    df: pd.DataFrame,
    test_session: str | None,
    out_model_dir: Path,
    out_reports_dir: Path,
    out_keras_dir: Path,
) -> dict:
    classes_present = [w for w in WORD_LABELS if w in set(df["word"])]
    extra_words = sorted(set(df["word"]) - set(classes_present))
    class_names = classes_present + extra_words
    label_to_idx = {w: idx for idx, w in enumerate(class_names)}

    if test_session:
        is_test = df["session_id"] == test_session
        if not is_test.any():
            raise ValueError(
                f"--test-session '{test_session}' not found. "
                f"Available sessions: {sorted(df['session_id'].unique())}"
            )
        test_sessions = [test_session]
    else:
        is_test = df["session_id"].str.lower().str.startswith("test")
        test_sessions = sorted(df.loc[is_test, "session_id"].unique())

    has_held_out = bool(is_test.any() and (~is_test).any())

    if has_held_out:
        train_df = df[~is_test].copy()
        test_df = df[is_test].copy()
        eval_status = "held_out_own_webcam_sessions"
        is_optimistic = False
    else:
        print("=" * 72)
        print("LOUD WARNING: NO HELD-OUT TEST SESSION FOUND IN ml/data/own_sequences.csv!")
        print("Record sessions starting with 'test' (or pass --test-session).")
        print("ALL METRICS BELOW ARE OPTIMISTIC / NOT TRUSTWORTHY.")
        print("=" * 72)
        eval_status = "optimistic_no_held_out_test_session"
        is_optimistic = True
        if df["session_id"].nunique() >= 2:
            sgkf = StratifiedGroupKFold(n_splits=min(3, df["session_id"].nunique()), shuffle=True, random_state=SEED)
            tr_idx, te_idx = next(sgkf.split(df[FEATURE_COLS], df["word"], df["session_id"]))
            train_df = df.iloc[tr_idx].copy()
            test_df = df.iloc[te_idx].copy()
        else:
            sss = StratifiedShuffleSplit(n_splits=1, test_size=0.25, random_state=SEED)
            tr_idx, te_idx = next(sss.split(df[FEATURE_COLS], df["word"]))
            train_df = df.iloc[tr_idx].copy()
            test_df = df.iloc[te_idx].copy()

    X_train = train_df[FEATURE_COLS].to_numpy(dtype=np.float32).reshape(-1, SEQUENCE_LENGTH, FRAME_FEATURE_SIZE)
    y_train = train_df["word"].map(label_to_idx).to_numpy(dtype=np.int64)
    X_test = test_df[FEATURE_COLS].to_numpy(dtype=np.float32).reshape(-1, SEQUENCE_LENGTH, FRAME_FEATURE_SIZE)
    y_test = test_df["word"].map(label_to_idx).to_numpy(dtype=np.int64)

    rng = np.random.default_rng(SEED)
    X_train_aug, y_train_aug = augment_training_sequences(X_train, y_train, rng, copies_per_take=5)
    perm = rng.permutation(len(X_train_aug))
    X_train_aug = X_train_aug[perm]
    y_train_aug = y_train_aug[perm]

    present_cls = np.unique(y_train_aug)
    weights = compute_class_weight("balanced", classes=present_cls, y=y_train_aug)
    class_weights = {int(c): float(w) for c, w in zip(present_cls, weights)}

    early_stop_cnn = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss", patience=12, restore_best_weights=True
    )
    cnn_model = build_conv1d_model(SEQUENCE_LENGTH, FRAME_FEATURE_SIZE, len(class_names))
    cnn_hist = cnn_model.fit(
        X_train_aug,
        y_train_aug,
        validation_split=0.15,
        epochs=100,
        batch_size=16,
        class_weight=class_weights,
        callbacks=[early_stop_cnn],
        verbose=0,
    )
    cnn_probs = cnn_model.predict(X_test, verbose=0)
    cnn_preds = np.argmax(cnn_probs, axis=1)
    cnn_acc = float(accuracy_score(y_test, cnn_preds))

    early_stop_gru = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss", patience=12, restore_best_weights=True
    )
    gru_model = build_gru_model(SEQUENCE_LENGTH, FRAME_FEATURE_SIZE, len(class_names))
    gru_hist = gru_model.fit(
        X_train_aug,
        y_train_aug,
        validation_split=0.15,
        epochs=100,
        batch_size=16,
        class_weight=class_weights,
        callbacks=[early_stop_gru],
        verbose=0,
    )
    gru_probs = gru_model.predict(X_test, verbose=0)
    gru_preds = np.argmax(gru_probs, axis=1)
    gru_acc = float(accuracy_score(y_test, gru_preds))

    selected_name = "conv1d"
    selected_model = cnn_model
    selected_probs = cnn_probs
    selected_preds = cnn_preds
    selected_acc = cnn_acc
    onnx_path = out_model_dir / "model.onnx"

    if gru_acc >= cnn_acc + 0.03:
        try:
            max_diff = export_sequence_onnx(gru_model, onnx_path, SEQUENCE_LENGTH, FRAME_FEATURE_SIZE)
            selected_name = "gru"
            selected_model = gru_model
            selected_probs = gru_probs
            selected_preds = gru_preds
            selected_acc = gru_acc
        except Exception as exc:
            print(f"GRU ONNX export failed ({exc}); keeping 1D-CNN.")
            max_diff = export_sequence_onnx(cnn_model, onnx_path, SEQUENCE_LENGTH, FRAME_FEATURE_SIZE)
    else:
        max_diff = export_sequence_onnx(cnn_model, onnx_path, SEQUENCE_LENGTH, FRAME_FEATURE_SIZE)

    out_keras_dir.mkdir(parents=True, exist_ok=True)
    selected_model.save(out_keras_dir / "sequence_model.keras")

    words_map = {str(idx): w for idx, w in enumerate(class_names)}
    out_model_dir.mkdir(parents=True, exist_ok=True)
    (out_model_dir / "words_map.json").write_text(json.dumps(words_map, indent=2), encoding="utf-8")

    max_conf = np.max(selected_probs, axis=1)
    correct_mask = selected_preds == y_test
    conf_correct = float(max_conf[correct_mask].mean()) if correct_mask.any() else 0.0
    conf_wrong = float(max_conf[~correct_mask].mean()) if (~correct_mask).any() else 0.0

    prec, rec, f1, sup = precision_recall_fscore_support(
        y_test, selected_preds, labels=range(len(class_names)), zero_division=0
    )
    per_class = {
        w: {
            "precision": round(float(prec[idx]), 4),
            "recall": round(float(rec[idx]), 4),
            "f1": round(float(f1[idx]), 4),
            "support": int(sup[idx]),
        }
        for idx, w in enumerate(class_names)
    }

    cm = confusion_matrix(y_test, selected_preds, labels=range(len(class_names)))
    confused = top_confused_pairs(cm, class_names, top_k=10)
    takes_per_word = {w: int((df["word"] == w).sum()) for w in class_names}

    metrics = {
        "evaluation_status": eval_status,
        "has_held_out_test": has_held_out,
        "is_optimistic": is_optimistic,
        "test_sessions": test_sessions,
        "selected_model": selected_name,
        "input_shape": [SEQUENCE_LENGTH, FRAME_FEATURE_SIZE],
        "classes": class_names,
        "idle_label": IDLE_WORD_LABEL,
        "train_takes": int(len(X_train)),
        "train_takes_augmented": int(len(X_train_aug)),
        "test_takes": int(len(X_test)),
        "onnx_max_abs_diff": max_diff,
        "models": {
            "conv1d": {
                "accuracy": round(cnn_acc, 4),
                "epochs": len(cnn_hist.history["loss"]),
            },
            "gru": {
                "accuracy": round(gru_acc, 4),
                "epochs": len(gru_hist.history["loss"]),
            },
        },
        "held_out_accuracy": round(selected_acc, 4) if has_held_out else None,
        "accuracy": round(selected_acc, 4),
        "mean_confidence_correct": round(conf_correct, 4),
        "mean_confidence_wrong": round(conf_wrong, 4),
        "takes_per_word": takes_per_word,
        "per_class": per_class,
        "confusion_matrix": cm.tolist(),
        "top_confused_pairs": confused,
    }

    out_reports_dir.mkdir(parents=True, exist_ok=True)
    (out_reports_dir / "sequence_metrics.json").write_text(
        json.dumps(metrics, indent=2), encoding="utf-8"
    )

    print(f"\nEvaluation mode : {eval_status}")
    print(f"Selected model  : {selected_name} (input=({SEQUENCE_LENGTH}, {FRAME_FEATURE_SIZE}))")
    print(f"1D-CNN accuracy : {cnn_acc * 100:.2f}%")
    print(f"GRU accuracy    : {gru_acc * 100:.2f}%")
    print(f"Confidence      : correct={conf_correct:.3f} | wrong={conf_wrong:.3f}")
    print(
        classification_report(
            y_test,
            selected_preds,
            labels=range(len(class_names)),
            target_names=class_names,
            zero_division=0,
        )
    )
    return metrics


def run_smoke_test() -> None:
    print("Running synthetic end-to-end smoke test in temporary directory...")
    rng = np.random.default_rng(SEED)
    rows = []
    sessions = ["train_s1", "train_s2", "test_s1"]
    for s_idx, sess in enumerate(sessions):
        for w_idx, word in enumerate(WORD_LABELS):
            for take_i in range(4):
                seq = np.zeros((SEQUENCE_LENGTH, FRAME_FEATURE_SIZE), dtype=np.float32)
                for t in range(SEQUENCE_LENGTH):
                    seq[t, :126] = rng.normal(0.05 * w_idx, 0.05, size=126)
                    seq[t, 130] = 1.0 if w_idx % 2 == 0 else 0.0
                    seq[t, 131] = np.clip(0.3 + 0.01 * t + 0.02 * w_idx, 0.0, 1.0)
                    seq[t, 132] = np.clip(0.5 + 0.005 * (s_idx + take_i), 0.0, 1.0)
                rows.append([word, sess, SEQUENCE_LENGTH, *seq.reshape(-1).tolist()])

    df = pd.DataFrame(rows, columns=["word", "session_id", "n_frames", *FEATURE_COLS])
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        metrics = train_and_evaluate(
            df=df,
            test_session="test_s1",
            out_model_dir=tmp_path / "model_seq",
            out_reports_dir=tmp_path / "reports",
            out_keras_dir=tmp_path / "keras",
        )
        assert (tmp_path / "model_seq" / "model.onnx").exists()
        assert (tmp_path / "model_seq" / "words_map.json").exists()
        assert (tmp_path / "reports" / "sequence_metrics.json").exists()
        print(f"Smoke test PASSED (onnx_max_abs_diff={metrics['onnx_max_abs_diff']:.2e}).")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train dynamic ISL word sequence classifier.")
    parser.add_argument("--test-session", type=str, default=None, help="Held-out session_id for testing")
    parser.add_argument("--smoke-test", action="store_true", help="Run temporary synthetic pipeline & ONNX export verification")
    args = parser.parse_args()

    set_seeds(SEED)

    if args.smoke_test:
        run_smoke_test()
        return

    raw_csvs = list(RAW_SEQ_DIR.glob("*.csv")) if RAW_SEQ_DIR.exists() else []
    if raw_csvs and not DATA_CSV.exists():
        merge_sequence_csvs()

    if not DATA_CSV.exists() or DATA_CSV.stat().st_size == 0:
        raise FileNotFoundError(
            f"No real sequence takes found at {DATA_CSV}. "
            "Record word takes in Collect -> Words, save CSV(s) into ml/data/own_raw_seq/, "
            "run ml/merge_sequences.py, then re-run ml/train_sequence.py."
        )

    df = pd.read_csv(DATA_CSV)
    if df.empty:
        raise ValueError(f"{DATA_CSV} is empty.")
    if "session_id" not in df.columns and "session_name" in df.columns:
        df["session_id"] = df["session_name"].astype(str)

    train_and_evaluate(
        df=df,
        test_session=args.test_session,
        out_model_dir=FRONTEND_SEQ_DIR,
        out_reports_dir=REPORTS_DIR,
        out_keras_dir=MODELS_DIR,
    )


if __name__ == "__main__":
    main()
