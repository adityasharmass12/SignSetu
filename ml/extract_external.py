"""Extract 131-dim landmarks from kaggle_prathum (A-Z, exact 128x128, 400 cap) + contact sheet."""

from __future__ import annotations

import argparse
import csv
import json
import random
import struct
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
from PIL import Image, ImageDraw, ImageFont

from letters_config import (
    filter_by_expected_hands,
    load_letters_config,
    load_local_paths,
)
from normalize import (
    TOTAL_FEATURE_SIZE,
    ensure_hand_landmarker_model,
    normalize_landmarks,
)

ML_DIR = Path(__file__).resolve().parent
SOURCE_NAME = "kaggle_prathum"
DEFAULT_OUTPUT_CSV = ML_DIR / "data" / "landmarks_external.csv"
DEFAULT_REPORT_CSV = ML_DIR / "reports" / "external_detection_report.csv"
DEFAULT_CONTACT_PNG = ML_DIR / "reports" / "figures" / "contact_kaggle_prathum.png"
DEFAULT_MANIFEST_JSON = ML_DIR / "data" / "external_manifest.json"

FEATURE_COLS = [f"f{i}" for i in range(TOTAL_FEATURE_SIZE)]
CSV_HEADER = ["label", "source", "source_file", "n_hands", *FEATURE_COLS]
IMAGE_EXTS = {".jpg", ".jpeg", ".png"}
EXPECTED_SIZE = (128, 128)
MAX_PER_CLASS = 400
SEED = 42


def _read_image_size(path: Path) -> tuple[int, int] | None:
    """Fast header-only size check for JPEG/PNG with PIL fallback."""
    try:
        with path.open("rb") as f:
            head = f.read(24)
            if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n":
                w, h = struct.unpack(">II", head[16:24])
                return (w, h)
            if head[:2] == b"\xff\xd8":
                f.seek(2)
                while True:
                    marker_start = f.read(1)
                    if not marker_start:
                        break
                    while marker_start == b"\xff":
                        marker_type = f.read(1)
                        if not marker_type:
                            break
                        if marker_type != b"\xff":
                            break
                    else:
                        continue
                    if not marker_type:
                        break
                    code = marker_type[0]
                    if code in (0xD8, 0xD9, 0x01) or (0xD0 <= code <= 0xD7):
                        continue
                    if 0xC0 <= code <= 0xCF and code not in (0xC4, 0xC8, 0xCC):
                        seg = f.read(7)
                        if len(seg) < 7:
                            break
                        h, w = struct.unpack(">HH", seg[3:7])
                        return (w, h)
                    seg_len_bytes = f.read(2)
                    if len(seg_len_bytes) < 2:
                        break
                    seg_len = struct.unpack(">H", seg_len_bytes)[0]
                    if seg_len < 2:
                        break
                    f.seek(seg_len - 2, 1)
    except Exception:
        pass

    try:
        with Image.open(path) as im:
            return im.size
    except Exception:
        return None


def scan_and_sample_external_images(
    dataset_dir: Path,
    manifest_path: Path = DEFAULT_MANIFEST_JSON,
    max_per_class: int = MAX_PER_CLASS,
    seed: int = SEED,
    rescan: bool = False,
) -> tuple[list[tuple[str, Path, str]], dict[str, list[Path]]]:
    """Scan A-Z folders (or reuse manifest cache), drop non-128x128 images, cap deterministically."""
    if not dataset_dir.is_dir():
        raise FileNotFoundError(f"External dataset directory not found: {dataset_dir}")

    if not rescan and manifest_path.exists():
        cached = json.loads(manifest_path.read_text(encoding="utf-8"))
        if (
            cached.get("dataset_dir") == str(dataset_dir)
            and cached.get("max_per_class") == max_per_class
            and cached.get("seed") == seed
        ):
            print(f"Loaded cached scan manifest from {manifest_path}", flush=True)
            for st in cached["stats"]:
                print(
                    f"  {st['label']}: total={st['total']:4d} | valid_128x128={st['valid_128']:4d} | "
                    f"dropped_non_128={st['dropped_non_128']:4d} | sampled={st['sampled']:3d}",
                    flush=True,
                )
            selected_items = [
                (item["label"], Path(item["path"]), item["source_file"])
                for item in cached["selected"]
            ]
            valid_by_class = {
                lbl: [Path(p) for p in paths]
                for lbl, paths in cached["contact_candidates"].items()
            }
            return selected_items, valid_by_class

    selected_items: list[tuple[str, Path, str]] = []
    valid_by_class: dict[str, list[Path]] = {}
    stats_rows: list[dict] = []

    print(f"External dataset root ({SOURCE_NAME}): {dataset_dir}", flush=True)
    print("Scanning A-Z folders for exact 128x128 images (digits skipped):", flush=True)

    class_dirs = [
        p
        for p in sorted(dataset_dir.iterdir())
        if p.is_dir()
        and len(p.name.strip()) == 1
        and p.name.strip().isascii()
        and p.name.strip().isalpha()
    ]

    with ThreadPoolExecutor(max_workers=8) as pool:
        for class_dir in class_dirs:
            label = class_dir.name.strip().upper()
            all_files = sorted(
                p for p in class_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS
            )
            sizes = list(pool.map(_read_image_size, all_files, chunksize=64))
            valid_128 = [p for p, sz in zip(all_files, sizes) if sz == EXPECTED_SIZE]
            dropped_non_128 = len(all_files) - len(valid_128)

            valid_by_class[label] = valid_128
            if len(valid_128) > max_per_class:
                rng = random.Random(f"{seed}_{label}")
                chosen = sorted(rng.sample(valid_128, max_per_class), key=lambda p: p.name)
            else:
                chosen = valid_128

            stats_rows.append(
                {
                    "label": label,
                    "total": len(all_files),
                    "valid_128": len(valid_128),
                    "dropped_non_128": dropped_non_128,
                    "sampled": len(chosen),
                }
            )
            print(
                f"  {label}: total={len(all_files):4d} | valid_128x128={len(valid_128):4d} | "
                f"dropped_non_128={dropped_non_128:4d} | sampled={len(chosen):3d}",
                flush=True,
            )

            for img_path in chosen:
                selected_items.append((label, img_path, f"{label}/{img_path.name}"))

    contact_candidates: dict[str, list[str]] = {}
    for label, paths in valid_by_class.items():
        rng = random.Random(f"contact_{seed}_{label}")
        picks = rng.sample(paths, 4) if len(paths) >= 4 else paths
        contact_candidates[label] = [str(p) for p in picks]

    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_payload = {
        "dataset_dir": str(dataset_dir),
        "max_per_class": max_per_class,
        "seed": seed,
        "stats": stats_rows,
        "selected": [
            {"label": lbl, "path": str(p), "source_file": rel}
            for lbl, p, rel in selected_items
        ],
        "contact_candidates": contact_candidates,
    }
    manifest_path.write_text(json.dumps(manifest_payload), encoding="utf-8")
    valid_by_class_picks = {
        lbl: [Path(p) for p in paths] for lbl, paths in contact_candidates.items()
    }
    return selected_items, valid_by_class_picks


def load_processed_files(csv_path: Path) -> set[str]:
    if not csv_path.exists() or csv_path.stat().st_size == 0:
        return set()
    df = pd.read_csv(csv_path, usecols=["source_file"])
    return set(df["source_file"].astype(str))


def build_contact_sheet(
    picks_by_class: dict[str, list[Path]],
    out_path: Path,
    per_class: int = 4,
    seed: int = SEED,
) -> Path:
    """Create a labeled contact sheet with 4 random 128x128 photos per class."""
    labels = sorted(picks_by_class.keys())
    thumb = 128
    pad = 8
    header_h = 24
    cell_w = per_class * thumb + pad * 2
    cell_h = header_h + thumb + pad
    cols = 2
    rows = (len(labels) + cols - 1) // cols

    canvas = Image.new("RGB", (cols * cell_w + pad, rows * cell_h + pad), (24, 24, 28))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()

    for idx, label in enumerate(labels):
        r, c = divmod(idx, cols)
        x0 = pad + c * cell_w
        y0 = pad + r * cell_h
        draw.rectangle(
            [x0, y0, x0 + cell_w - pad, y0 + cell_h - pad],
            fill=(34, 34, 42),
            outline=(70, 70, 88),
        )
        draw.text((x0 + 8, y0 + 5), f"{label} (4 random 128x128)", fill=(235, 235, 245), font=font)

        candidates = picks_by_class[label]
        if len(candidates) > per_class:
            rng = random.Random(f"contact_{seed}_{label}")
            picks = rng.sample(candidates, per_class)
        else:
            picks = candidates
        for j, img_path in enumerate(picks):
            with Image.open(img_path) as im:
                rgb = im.convert("RGB").resize((thumb, thumb))
                canvas.paste(rgb, (x0 + 4 + j * thumb, y0 + header_h))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)
    print(f"\nSaved contact sheet ({len(labels)} classes x {per_class} images) -> {out_path}", flush=True)
    return out_path


def print_detection_and_filter_reports(csv_path: Path, report_csv: Path) -> None:
    df = pd.read_csv(csv_path)
    rows = []
    for label, group in df.groupby("label", sort=True):
        total = len(group)
        h0 = int((group["n_hands"] == 0).sum())
        h1 = int((group["n_hands"] == 1).sum())
        h2 = int((group["n_hands"] == 2).sum())
        any_hand = h1 + h2
        rows.append(
            {
                "label": label,
                "images_processed": total,
                "any_hand_pct": round(100.0 * any_hand / total, 2) if total else 0.0,
                "one_hand_pct": round(100.0 * h1 / total, 2) if total else 0.0,
                "two_hand_pct": round(100.0 * h2 / total, 2) if total else 0.0,
                "hands_0": h0,
                "hands_1": h1,
                "hands_2": h2,
            }
        )

    total_all = len(df)
    h0_all = int((df["n_hands"] == 0).sum())
    h1_all = int((df["n_hands"] == 1).sum())
    h2_all = int((df["n_hands"] == 2).sum())
    rows.append(
        {
            "label": "OVERALL",
            "images_processed": total_all,
            "any_hand_pct": round(100.0 * (h1_all + h2_all) / total_all, 2) if total_all else 0.0,
            "one_hand_pct": round(100.0 * h1_all / total_all, 2) if total_all else 0.0,
            "two_hand_pct": round(100.0 * h2_all / total_all, 2) if total_all else 0.0,
            "hands_0": h0_all,
            "hands_1": h1_all,
            "hands_2": h2_all,
        }
    )

    rep_df = pd.DataFrame(rows)
    report_csv.parent.mkdir(parents=True, exist_ok=True)
    rep_df.to_csv(report_csv, index=False)

    print("\nExternal Dataset Detection Report (kaggle_prathum):", flush=True)
    print(rep_df.to_string(index=False), flush=True)

    letters_cfg = load_letters_config()
    filter_by_expected_hands(
        df,
        letters_cfg,
        dataset_name="kaggle_prathum (landmarks_external.csv)",
        allow_empty_class=False,
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract 131-dim landmarks from kaggle_prathum using ml/config/local_paths.json."
    )
    parser.add_argument("--dataset", type=str, default=None, help="Optional override directory")
    parser.add_argument("--output", type=str, default=str(DEFAULT_OUTPUT_CSV))
    parser.add_argument("--report", type=str, default=str(DEFAULT_REPORT_CSV))
    parser.add_argument("--contact", type=str, default=str(DEFAULT_CONTACT_PNG))
    parser.add_argument("--manifest", type=str, default=str(DEFAULT_MANIFEST_JSON))
    parser.add_argument("--max-per-class", type=int, default=MAX_PER_CLASS)
    parser.add_argument("--batch-limit", type=int, default=0, help="Optional max images to extract in this run (0 = all)")
    parser.add_argument("--rescan", action="store_true")
    parser.add_argument("--report-only", action="store_true")
    args = parser.parse_args()

    output_csv = Path(args.output)
    report_csv = Path(args.report)

    if args.report_only:
        print_detection_and_filter_reports(output_csv, report_csv)
        return

    if args.dataset:
        dataset_dir = Path(args.dataset)
    else:
        paths = load_local_paths()
        if SOURCE_NAME not in paths:
            raise KeyError(f"'{SOURCE_NAME}' key not found in ml/config/local_paths.json")
        dataset_dir = paths[SOURCE_NAME]

    selected_items, picks_by_class = scan_and_sample_external_images(
        dataset_dir,
        manifest_path=Path(args.manifest),
        max_per_class=args.max_per_class,
        seed=SEED,
        rescan=args.rescan,
    )
    build_contact_sheet(picks_by_class, Path(args.contact), per_class=4, seed=SEED)

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    processed = load_processed_files(output_csv)
    pending = [item for item in selected_items if item[2] not in processed]
    if args.batch_limit > 0:
        pending_batch = pending[: args.batch_limit]
    else:
        pending_batch = pending
    print(
        f"\nSelected images: {len(selected_items)} | Already extracted: {len(processed)} | "
        f"Remaining: {len(pending)} | Running this batch: {len(pending_batch)}",
        flush=True,
    )

    if pending_batch:
        import cv2
        import mediapipe as mp
        from mediapipe.tasks import python as mp_tasks
        from mediapipe.tasks.python import vision
        from tqdm import tqdm

        model_path = ensure_hand_landmarker_model()
        options = vision.HandLandmarkerOptions(
            base_options=mp_tasks.BaseOptions(model_asset_path=str(model_path)),
            running_mode=vision.RunningMode.IMAGE,
            num_hands=2,
            min_hand_detection_confidence=0.3,
        )

        write_header = not output_csv.exists() or output_csv.stat().st_size == 0
        with (
            vision.HandLandmarker.create_from_options(options) as landmarker,
            output_csv.open("a", newline="", encoding="utf-8") as f,
        ):
            writer = csv.writer(f)
            if write_header:
                writer.writerow(CSV_HEADER)

            for idx, (label, img_path, rel_path) in enumerate(
                tqdm(pending_batch, desc="Extracting kaggle_prathum"), start=1
            ):
                bgr = cv2.imread(str(img_path))
                if bgr is None:
                    continue

                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                upscaled = cv2.resize(rgb, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
                mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=upscaled)
                result = landmarker.detect(mp_image)

                n_hands = min(len(result.hand_landmarks), 2)
                features = normalize_landmarks(result.hand_landmarks, result.handedness)
                writer.writerow(
                    [label, SOURCE_NAME, rel_path, n_hands, *(f"{v:.6f}" for v in features)]
                )
                if idx % 100 == 0:
                    f.flush()
                    print(f"  [checkpoint] {idx}/{len(pending_batch)} processed...", flush=True)
            f.flush()

    processed_after = load_processed_files(output_csv)
    remaining_after = len([item for item in selected_items if item[2] not in processed_after])
    print(f"After batch: {len(processed_after)}/{len(selected_items)} extracted ({remaining_after} remaining).", flush=True)
    if remaining_after == 0:
        print_detection_and_filter_reports(output_csv, report_csv)


if __name__ == "__main__":
    main()
