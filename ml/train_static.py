import argparse
import json
from collections import defaultdict
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import tensorflow as tf
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.utils.class_weight import compute_class_weight

ML_DIR = Path(__file__).resolve().parent
DATA_DIR = ML_DIR / "data"
MODELS_DIR = ML_DIR / "models"
REPORTS_DIR = ML_DIR / "reports"
FIG_DIR = REPORTS_DIR / "figures"

FEATURE_COLS = [f"f{i}" for i in range(126)]
SEED = 42


def set_seeds(seed: int = SEED) -> None:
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


def augment_landmarks(
    X: np.ndarray,
    y: np.ndarray,
    rng: np.random.Generator,
    copies_per_sample: int = 4,
) -> tuple[np.ndarray, np.ndarray]:
    """Apply small 2D rotation, scale, Gaussian noise, and occasional 2-to-1 hand drop."""
    aug_X = [X]
    aug_y = [y]

    for _ in range(copies_per_sample):
        batch = X.copy()
        for i in range(len(batch)):
            vec = batch[i].reshape(2, 21, 3)
            has_left = np.linalg.norm(vec[0]) > 1e-4
            has_right = np.linalg.norm(vec[1]) > 1e-4

            if has_left and has_right and rng.random() < 0.12:
                drop_slot = 0 if rng.random() < 0.5 else 1
                vec[drop_slot] = 0.0

            angle = rng.uniform(-0.21, 0.21)  # ~ +/- 12 deg
            cos_a, sin_a = np.cos(angle), np.sin(angle)
            scale = rng.uniform(0.90, 1.10)

            for slot in range(2):
                if np.linalg.norm(vec[slot]) <= 1e-4:
                    continue
                x_coord = vec[slot, :, 0].copy()
                y_coord = vec[slot, :, 1].copy()
                vec[slot, :, 0] = (x_coord * cos_a - y_coord * sin_a) * scale
                vec[slot, :, 1] = (x_coord * sin_a + y_coord * cos_a) * scale
                vec[slot, :, 2] = vec[slot, :, 2] * scale

                noise = rng.normal(0.0, 0.015, size=(21, 3)).astype(np.float32)
                vec[slot] += noise

            batch[i] = vec.reshape(126)

        aug_X.append(batch)
        aug_y.append(y.copy())

    return np.vstack(aug_X), np.concatenate(aug_y)


def build_keras_mlp(num_classes: int) -> tf.keras.Model:
    model = tf.keras.Sequential(
        [
            tf.keras.layers.Input(shape=(126,)),
            tf.keras.layers.Dense(128, activation="relu"),
            tf.keras.layers.Dropout(0.3),
            tf.keras.layers.Dense(64, activation="relu"),
            tf.keras.layers.Dropout(0.2),
            tf.keras.layers.Dense(num_classes, activation="softmax"),
        ]
    )
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def save_confusion_matrix(cm: np.ndarray, class_names: list[str], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(11, 9))
    sns.heatmap(
        cm,
        annot=True,
        fmt="d",
        cmap="Purples",
        xticklabels=class_names,
        yticklabels=class_names,
        ax=ax,
    )
    ax.set_title("ISL Static Classifier - Confusion Matrix")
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


def main() -> None:
    parser = argparse.ArgumentParser(description="Train static ISL landmark classifier.")
    parser.add_argument("--min-hands", type=int, default=1, help="Minimum n_hands filter (1 or 2)")
    parser.add_argument("--group-dist", type=float, default=0.45, help="Near-duplicate group distance threshold")
    args = parser.parse_args()

    set_seeds(SEED)
    rng = np.random.default_rng(SEED)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    FIG_DIR.mkdir(parents=True, exist_ok=True)

    pub_path = DATA_DIR / "landmarks.csv"
    own_path = DATA_DIR / "own_samples.csv"

    pub_df = pd.read_csv(pub_path)
    pub_df = pub_df[pub_df["n_hands"] >= args.min_hands].copy()
    pub_df["source"] = "public"

    own_df = pd.read_csv(own_path) if own_path.exists() else pd.DataFrame()
    if not own_df.empty:
        own_df = own_df[own_df["n_hands"] >= args.min_hands].copy()
        own_df["source"] = "own"

    has_own_test = False
    if not own_df.empty and "session_id" in own_df.columns and own_df["session_id"].nunique() >= 2:
        has_own_test = True
    elif not own_df.empty and len(own_df) >= 20:
        has_own_test = True

    if has_own_test:
        if "session_id" in own_df.columns and own_df["session_id"].nunique() >= 2:
            sessions = sorted(own_df["session_id"].unique())
            n_test_sessions = max(1, len(sessions) // 3)
            test_sessions = set(sessions[-n_test_sessions:])
            own_test_df = own_df[own_df["session_id"].isin(test_sessions)].copy()
            own_train_df = own_df[~own_df["session_id"].isin(test_sessions)].copy()
        else:
            split_idx = int(len(own_df) * 0.7)
            own_train_df = own_df.iloc[:split_idx].copy()
            own_test_df = own_df.iloc[split_idx:].copy()

        train_df = pd.concat([ pub_df, own_train_df], ignore_index=True)
        test_df = own_test_df
        eval_trust = "held_out_own_webcam_sessions"
    else:
        print(
            "WARNING: No held-out own webcam samples found in ml/data/own_samples.csv.\n"
            "Evaluating on a near-duplicate-grouped split of public data only.\n"
            "Metrics below are OPTMISTIC / NOT TRUSTWORTHY for real webcam generalization."
        )
        groups = assign_near_duplicate_groups(pub_df, dist_thresh=args.group_dist)
        sgkf = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
        train_idx, test_idx = next(sgkf.split(pub_df[FEATURE_COLS], pub_df["label"], groups))
        train_df = pub_df.iloc[train_idx].copy()
        test_df = pub_df.iloc[test_idx].copy()
        eval_trust = "optimistic_not_trustworthy_public_only"

    class_names = sorted(train_df["label"].unique())
    label_to_idx = {lbl: idx for idx, lbl in enumerate(class_names)}

    X_train = train_df[FEATURE_COLS].to_numpy(dtype=np.float32)
    y_train = train_df["label"].map(label_to_idx).to_numpy(dtype=np.int64)
    X_test = test_df[FEATURE_COLS].to_numpy(dtype=np.float32)
    y_test = test_df["label"].map(label_to_idx).to_numpy(dtype=np.int64)

    print(
        f"Train samples: {len(X_train)} | Test samples: {len(X_test)} | "
        f"Classes: {len(class_names)} | Split mode: {eval_trust}"
    )

    # Baseline 1: Random Forest
    rf = RandomForestClassifier(
        n_estimators=300,
        class_weight="balanced",
        random_state=SEED,
        n_jobs=-1,
    )
    rf.fit(X_train, y_train)
    rf_preds = rf.predict(X_test)
    rf_acc = float(accuracy_score(y_test, rf_preds))

    # Baseline 2: sklearn MLP
    sk_mlp = make_pipeline(
        StandardScaler(),
        MLPClassifier(
            hidden_layer_sizes=(128, 64),
            max_iter=400,
            early_stopping=True,
            random_state=SEED,
        ),
    )
    sk_mlp.fit(X_train, y_train)
    sk_preds = sk_mlp.predict(X_test)
    sk_acc = float(accuracy_score(y_test, sk_preds))

    # Main: Keras MLP with landmark augmentation
    X_train_aug, y_train_aug = augment_landmarks(X_train, y_train, rng, copies_per_sample=4)
    perm = rng.permutation(len(X_train_aug))
    X_train_aug = X_train_aug[perm]
    y_train_aug = y_train_aug[perm]

    classes_present = np.unique(y_train_aug)
    weights = compute_class_weight("balanced", classes=classes_present, y=y_train_aug)
    class_weights = {int(c): float(w) for c, w in zip(classes_present, weights)}

    keras_model = build_keras_mlp(len(class_names))
    early_stop = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss",
        patience=15,
        restore_best_weights=True,
    )
    history = keras_model.fit(
        X_train_aug,
        y_train_aug,
        validation_split=0.15,
        epochs=150,
        batch_size=32,
        class_weight=class_weights,
        callbacks=[early_stop],
        verbose=0,
    )

    probs = keras_model.predict(X_test, verbose=0)
    keras_preds = np.argmax(probs, axis=1)
    keras_acc = float(accuracy_score(y_test, keras_preds))
    max_conf = np.max(probs, axis=1)
    correct_mask = keras_preds == y_test

    conf_correct = float(max_conf[correct_mask].mean()) if correct_mask.any() else 0.0
    conf_wrong = float(max_conf[~correct_mask].mean()) if (~correct_mask).any() else 0.0

    prec, rec, f1, sup = precision_recall_fscore_support(
        y_test, keras_preds, labels=range(len(class_names)), zero_division=0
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
            weak_letters.append({"label": lbl, "f1": round(float(f1[idx]), 4), "support": int(sup[idx])})

    cm = confusion_matrix(y_test, keras_preds, labels=range(len(class_names)))
    save_confusion_matrix(cm, class_names, FIG_DIR / "confusion_matrix.png")
    confused = top_confused_pairs(cm, class_names, top_k=10)

    keras_model.save(MODELS_DIR / "static_mlp.keras")
    label_map = {str(idx): lbl for idx, lbl in enumerate(class_names)}
    (MODELS_DIR / "label_map.json").write_text(json.dumps(label_map, indent=2), encoding="utf-8")

    metrics = {
        "evaluation_status": eval_trust,
        "has_own_webcam_test": has_own_test,
        "min_hands_filter": args.min_hands,
        "train_samples_raw": int(len(X_train)),
        "train_samples_augmented": int(len(X_train_aug)),
        "test_samples": int(len(X_test)),
        "epochs_trained": len(history.history["loss"]),
        "models": {
            "random_forest": {"accuracy": round(rf_acc, 4)},
            "sklearn_mlp": {"accuracy": round(sk_acc, 4)},
            "keras_mlp": {
                "accuracy": round(keras_acc, 4),
                "mean_confidence_correct": round(conf_correct, 4),
                "mean_confidence_wrong": round(conf_wrong, 4),
            },
        },
        "per_class": per_class,
        "weak_letters_f1_below_0_75": weak_letters,
        "top_confused_pairs": confused,
    }
    (REPORTS_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print("\n--- Accuracy Summary ---")
    print(f"Random Forest : {rf_acc * 100:.2f}%")
    print(f"sklearn MLP   : {sk_acc * 100:.2f}%")
    print(f"Keras MLP     : {keras_acc * 100:.2f}% (epochs={len(history.history['loss'])})")
    print(f"Confidence    : correct={conf_correct:.3f} | wrong={conf_wrong:.3f}")

    print("\n--- Keras MLP Classification Report ---")
    print(
        classification_report(
            y_test,
            keras_preds,
            labels=range(len(class_names)),
            target_names=class_names,
            zero_division=0,
        )
    )

    if confused:
        print("Top confused pairs:")
        for p in confused:
            print(f"  {p['true']} -> {p['predicted']}: {p['count']}")

    if weak_letters:
        print("Weak letters (F1 < 0.75):", [w["label"] for w in weak_letters])
    else:
        print("No letters below 0.75 F1 on this split.")


if __name__ == "__main__":
    main()
