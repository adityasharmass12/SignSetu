import json
import os
import shutil
from pathlib import Path

import numpy as np

ML_DIR = Path(__file__).resolve().parent
REPO_ROOT = ML_DIR.parent
MODELS_DIR = ML_DIR / "models"
os.environ.setdefault("KERAS_HOME", str(MODELS_DIR / ".keras_cache"))

import tensorflow as tf  # noqa: E402

KERAS_MODEL_PATH = MODELS_DIR / "static_mlp.keras"
LABEL_MAP_PATH = MODELS_DIR / "label_map.json"
FRONTEND_MODEL_DIR = REPO_ROOT / "frontend" / "public" / "model"
ONNX_PARITY_TOLERANCE = 1e-5


def export_with_tfjs(model: tf.keras.Model, out_dir: Path) -> bool:
    try:
        import tensorflowjs as tfjs

        tfjs.converters.save_keras_model(model, str(out_dir))
        print(f"Exported TensorFlow.js model to {out_dir}")
        return True
    except Exception as exc:
        print(f"TensorFlow.js converter unavailable or failed ({type(exc).__name__}: {exc}).")
        print("Falling back to ONNX export via tf2onnx...")
        return False


def export_with_onnx(
    model: tf.keras.Model,
    out_dir: Path,
    parity_samples: np.ndarray | None = None,
    tolerance: float = ONNX_PARITY_TOLERANCE,
) -> tuple[Path, float]:
    import onnxruntime as ort
    import tf2onnx

    input_dim = int(model.input_shape[-1])
    spec = (tf.TensorSpec((None, input_dim), tf.float32, name="input"),)

    @tf.function(input_signature=spec)
    def serving_fn(x):
        return {"probs": model(x, training=False)}

    out_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = out_dir / "model.onnx"
    tf2onnx.convert.from_function(
        serving_fn,
        input_signature=spec,
        opset=13,
        output_path=str(onnx_path),
    )

    sample = np.random.default_rng(42).normal(size=(8, input_dim)).astype(np.float32)
    if parity_samples is not None and len(parity_samples) > 0:
        sample = np.vstack([sample, parity_samples[:128].astype(np.float32)])

    keras_out = model(sample, training=False).numpy()

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    input_meta = session.get_inputs()[0]
    input_name = input_meta.name
    onnx_out = session.run(None, {input_name: sample})[0]
    max_diff = float(np.max(np.abs(keras_out - onnx_out)))
    print(f"ONNX input: name={input_meta.name}, shape={input_meta.shape}, input_dim={input_dim}")
    print(f"Exported ONNX model to {onnx_path} (max abs diff vs Keras: {max_diff:.2e})")
    if max_diff >= tolerance:
        raise RuntimeError(
            f"ONNX verification mismatch {max_diff:.2e} exceeded tolerance {tolerance:.2e}"
        )

    return onnx_path, max_diff


def main() -> None:
    if not KERAS_MODEL_PATH.exists():
        raise FileNotFoundError(f"Keras model not found: {KERAS_MODEL_PATH}")
    if not LABEL_MAP_PATH.exists():
        raise FileNotFoundError(f"label_map.json not found: {LABEL_MAP_PATH}")

    FRONTEND_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    model = tf.keras.models.load_model(KERAS_MODEL_PATH)

    used_tfjs = export_with_tfjs(model, FRONTEND_MODEL_DIR)
    if not used_tfjs:
        export_with_onnx(model, FRONTEND_MODEL_DIR)

    target_labels = FRONTEND_MODEL_DIR / "label_map.json"
    shutil.copy2(LABEL_MAP_PATH, target_labels)
    labels = json.loads(target_labels.read_text(encoding="utf-8"))
    print(f"Copied label_map.json ({len(labels)} classes) to {target_labels}")


if __name__ == "__main__":
    main()
