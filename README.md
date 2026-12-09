# SignSetu

Real-time Indian Sign Language (ISL) recognition in the browser, converting webcam hand signs into text and speech with zero video leaving the user's device.

Many deaf and hard-of-hearing signers face daily friction when interacting with people who do not know ISL. SignSetu is a lightweight, privacy-first web tool that recognizes static ISL letters and dynamic two-hand word signs directly from a standard laptop or phone webcam using in-browser hand landmark tracking and ONNX inference.

**What it does:**
- **Letters mode:** Detects up to two hands in the browser, extracts a 131-feature normalized vector, classifies static ISL letters with an ONNX MLP, stabilizes predictions with majority voting + a configurable hold timer, and builds text with optional `speechSynthesis` audio.
- **Words mode:** Captures a rolling 30-frame window at 15 fps (135 features per frame including raw wrist trajectories) and classifies dynamic word signs plus an `idle` class using a 1D-CNN ONNX model with consecutive-hit confirmation and repeat cooldown.
- **Data collection & evaluation dashboard:** Includes an in-browser collector for letters and word takes (with offline CSV download and session storage) and a training/evaluation dashboard that separates public-dataset benchmarks from held-out webcam sessions.

---

## Demo

- **Live App:** TODO - add deployed Vercel URL
- **Demo Video:** TODO - add recorded walkthrough link
- **Screenshots:** TODO - add captures to `docs/screenshots/` once recorded

---

## How It Works

```mermaid
flowchart LR
    Cam["Webcam (Browser)"] --> MP["MediaPipe HandLandmarker (WASM, 2 hands)"]
    MP --> NormL["Letters: 131-dim wrist-normalized vector"]
    MP --> NormW["Words: 30x135 sequence (131 + raw wrist x,y)"]
    NormL --> ONNXL["ONNX Runtime Web (Static MLP)"]
    NormW --> ONNXW["ONNX Runtime Web (1D-CNN Sequence)"]
    ONNXL --> SmoothL["12-frame majority + 0.7s hold commit"]
    ONNXW --> SmoothW["Hand gate (>=50%) + 3-hit streak + 1.5s cooldown"]
    SmoothL --> UI["Sentence Bar + Web speechSynthesis"]
    SmoothW --> UI
    NormL -. "Optional local/authed sync" .-> API["Django REST API (Feedback, Collect, Stats)"]
    NormW -. "Optional local/authed sync" .-> API
```

### Feature Representations
- **Letter feature vector (`131` floats):** Detected hands (up to 2) are ordered strictly by raw, unmirrored `wrist.x` (smaller `x` first, never by MediaPipe handedness labels). Each hand's 21 `(x, y, z)` landmarks are centered at its wrist and scaled by max Euclidean distance from the wrist (`126` values, zero-filled for a missing hand), followed by `5` inter-hand values when 2 hands are present: the `wrist1 -> wrist2` vector divided by average hand scale (`3`), wrist distance divided by average hand scale (`1`), and a `has_two_hands` flag (`1`).
- **Word sequence tensor (`30 x 135` floats):** Each frame takes the `131` normalized values and appends `4` raw unmirrored image-space wrist coordinates `(wrist1.x, wrist1.y, wrist2.x, wrist2.y)` so global hand motion trajectories are preserved (`135` per frame). Sequences are sampled at `15` fps over a `30`-frame (~2 second) window, padded with trailing zeros if short and trimmed to the latest `30` frames if longer.

---

## Results

All numbers below come strictly from [ml/reports/metrics.json](ml/reports/metrics.json) and [ml/reports/detection_report.csv](ml/reports/detection_report.csv).

### Letters Model (Static MLP, 131 features, 27 classes: `A`–`Z` + `NONE`)
- **Held-out own-webcam test accuracy:** **not measured yet** (`0` held-out `val_*` / `test_*` sessions in `ml/data/own_samples.csv`; only `train_s1` exists so far).
- **Stage 3 accuracy (`same-session contiguous split, optimistic, not a real held-out test`):**
  - Split (no shuffling across blocks, per class in original `train_s1` order): first `70%` train (`2,382` raw / `6,288` augmented), middle `15%` validation (`514`), last `15%` test (`528` across `27` classes).
  - Previous 23-class `model.onnx` on this split (`same-session contiguous split, optimistic, not a real held-out test`): **42.23%** (macro F1 `0.3288`, `NONE` misclassified as letters `19/19`).
  - Baselines trained on `base + kaggle_prathum + own_train` (`same-session contiguous split, optimistic, not a real held-out test`):
    - Random Forest: **94.13%** test (macro F1 `0.9372`, val `99.03%`)
    - HistGradientBoosting: **93.18%** test (macro F1 `0.9271`, val `98.83%`)
    - Keras baseline MLP (`128 -> 64`): **96.59%** test (macro F1 `0.9645`, val `99.61%`)
  - Deployed Stage 3 Keras MLP (`3`-seed calibrated ensemble `[42, 101, 202]`, architecture `256 -> 128 -> 64`, `sqrt_balanced`, `label_smoothing=0.05`, selected `a_own_only` on val tie-break, `T=0.5052` baked before Softmax, ONNX parity `max_abs_diff = 2.68e-07`):
    - **97.35%** (`same-session contiguous split, optimistic, not a real held-out test`), macro F1 `0.9727`, val `99.81%` (macro F1 `0.9980`).
    - Mean calibrated confidence on `own_test`: **0.9957** correct vs **0.8560** wrong (`NONE->letter`: `2/19`, `letter->NONE`: `6/509`).
- **Stage 3 data-source ablation (`same-session contiguous split, optimistic, not a real held-out test`):**
  - `a_own_only` (deployed): val `99.81%` (F1 `0.9980`), test **97.35%** (F1 `0.9727`)
  - `b_base_plus_own`: val `99.81%` (F1 `0.9980`), test **96.78%** (F1 `0.9662`)
  - `c_kaggle_prathum_plus_own`: val `99.42%` (F1 `0.9939`), test **97.92%** (F1 `0.9790`), `NONE->letter: 1/19`, `letter->NONE: 3/509`
  - `d_both_plus_own`: val `99.81%` (F1 `0.9980`), test **97.73%** (F1 `0.9770`), `NONE->letter: 1/19`, `letter->NONE: 4/509`
- **Weakest classes on `own_test` (`same-session contiguous split, optimistic, not a real held-out test`):** `NONE` (`0.8095`, `n=19`), `Q` (`0.8125`, `n=19`), `R` (`0.8947`, `n=20`), `F` (`0.9231`, `n=20`), `C` (`0.9500`, `n=19`) and `O` (`0.9500`, `n=19`).
- **Public grouped-split accuracy of deployed `a_own_only` model:** **38.24%** (macro F1 `0.4692` on `2,040` external static images).
- **Public landmark extraction detection rate (base dataset):** `68.09%` (`478/702` images had 1 or 2 hands detected; `323` kept after `letters.json` and `C, I, O, U` source exclusion).

![Static Letters Confusion Matrix](ml/reports/figures/confusion_matrix.png)

### Words Sequence Model (30 x 135, 1D-CNN vs GRU)
- **Held-out own-webcam accuracy:** **not measured yet** (`ml/reports/sequence_metrics.json` has not been generated from recorded takes yet).
- **Validation accuracy:** **not measured yet**.

---

## Dataset and Attribution

| Dataset | Source / Citation | Licence | Classes Used | Images / Samples Used |
|---|---|---|---|---|
| Base static dataset (`base`) | public ISL image dataset (`702` `128x128` JPGs, `23` classes) | **TODO (Source & Licence)** | `19` letters (`A`–`Z` excl. `H, J, Y` and excluded `C, I, O, U`) | `478` detected / `323` kept after `letters.json` + source exclusions |
| Indian Sign Language (ISL) (`kaggle_prathum`, external disk) | Prathum Arikeri ([kaggle.com/datasets/prathumarikeri/indian-sign-language-isl](https://www.kaggle.com/datasets/prathumarikeri/indian-sign-language-isl)) | **TODO (Verify Kaggle dataset licence)** | `26` letters (`A`–`Z`; digits `1`–`9` skipped; exact `128x128` capped at `400`/class) | `10,400` sampled / `10,057` kept after `letters.json` filter (`ml/data/landmarks_external.csv` only; images not in repo) |
| Own webcam letters (`own`) | Recorded via Collect page (`train_s1` only so far) | Project dataset | `27` classes (`A`–`Z` + `NONE`, `124` `NONE` samples) | `3,424` usable samples (`0` held-out `val_*` / `test_*` sessions yet) |
| Own webcam words (`own_sequences`) | Recorded via Collect page | Project dataset | Dynamic word vocabulary | `0` takes recorded yet |

- Note: Many public images are composited hands with multiple variants per source photo; external image files (`kaggle_prathum`) stay strictly outside the git repository, referenced via gitignored `ml/config/local_paths.json`.

---

## Setup and Run (Windows PowerShell)

### Prerequisites
- Node.js LTS (tested with Node 24) and npm
- Python 3.10 or 3.11 (tested with Python 3.11.9)
- Git

### 1. Frontend (runs standalone without the backend)
```powershell
cd frontend
npm install
npm run dev
```
- `predev` and `prebuild` run `scripts/fetch-assets.mjs` automatically to populate self-hosted MediaPipe WASM + `hand_landmarker.task` under `frontend/public/mediapipe/` and ONNX Runtime WASM under `frontend/public/ort/`.
- **First-load size:** The initial visit downloads about 15 MB of browser-side WebAssembly runtimes and hand landmark/letter models; repeat visits load the cached WebAssembly, model, and hashed asset files from the browser cache. The Words mode panel and sequence ONNX classifier are lazy-loaded only when you switch to the Words tab.
- Production build & local preview:
```powershell
npm --prefix frontend run build
npm --prefix frontend run preview
```

### 2. ML Pipeline (venv, extract, train, export)
```powershell
python -m venv ml\venv
ml\venv\Scripts\python.exe -m pip install -r ml\requirements.txt

# Extract 131-dim landmarks from ml\ISL_Dataset\ (or ml\data\raw\ISL_Dataset\)
ml\venv\Scripts\python.exe ml\extract_landmarks.py

# Train and export static letters ONNX model
ml\venv\Scripts\python.exe ml\train_static.py
ml\venv\Scripts\python.exe ml\export_tfjs.py

# Merge and train dynamic word sequences (once takes are in ml\data\own_raw_seq\)
ml\venv\Scripts\python.exe ml\merge_sequences.py
ml\venv\Scripts\python.exe ml\train_sequence.py
```

### 3. Optional Django Backend
```powershell
python -m venv backend\venv
backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
backend\venv\Scripts\python.exe backend\manage.py migrate
backend\venv\Scripts\python.exe backend\manage.py test api
backend\venv\Scripts\python.exe backend\manage.py runserver
```

### Environment Variables

| Component | Variable | Default | Purpose |
|---|---|---|---|
| Frontend | `VITE_API_URL` | `http://localhost:8000` (dev only; disabled in prod if unset) | Optional Django backend base URL |
| Backend | `DEBUG` | `False` | Enable Django debug mode (allows unauthenticated local writes) |
| Backend | `SECRET_KEY` | Required when `DEBUG=False` | Django cryptographic signing key |
| Backend | `DATABASE_URL` | `sqlite:///backend/db.sqlite3` | Postgres connection string in production |
| Backend | `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated allowed hostnames |
| Backend | `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins |
| Backend | `CSRF_TRUSTED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Trusted CSRF origins |
| Backend | `WRITE_TOKEN` | Unset (writes disabled when `DEBUG=False`) | Token required in `X-Write-Token` for POST/DELETE in production |
| Backend | `EXPORT_TOKEN` | Unset (export forbidden when `DEBUG=False`) | Token required in `X-Export-Token` for CSV exports in production |
| Backend | `EXPECTED_FEATURE_COUNT` | `131` | Validated letter sample length |
| Backend | `EXPECTED_SEQUENCE_FRAMES` | `30` | Validated sequence frame count |
| Backend | `EXPECTED_SEQUENCE_DIM` | `135` | Validated per-frame feature length |

> **Deployment database warning:** SQLite on Render or Railway uses ephemeral local disk and **loses all collected samples and stats on every redeploy**. Attach a managed PostgreSQL database (`DATABASE_URL`) if you deploy the backend to keep collected data. Public unauthenticated writes are disabled by default when `DEBUG=False`.

---

## UI

The frontend uses React, TypeScript, Tailwind CSS, Framer Motion, Recharts, and `@phosphor-icons/react` (`regular` weight).

### Fonts and why
- **Display & headings (`Bricolage Grotesque Variable`):** Compact proportions with strong editorial weight at medium and display sizes.
- **Body & UI controls (`Onest Variable`):** Clear legibility at `14` to `16` px for labels, settings, and forms.
- **Numbers, confidence, FPS, session IDs, keyboard hints (`Martian Mono Variable`):** Fixed-width tabular numerals so changing probabilities and counters never jitter horizontally.
- **Large live letter & pull quotes (`Instrument Serif` regular + italic):** Editorial serif distinction for the `120` px predicted sign readout.
- **Hindi text fallback (`Noto Sans Devanagari Variable`):** Local fallback support for Devanagari script.
- All fonts are self-hosted via `@fontsource*` packages (no external font CDN) so the app works offline; [frontend/src/main.tsx](frontend/src/main.tsx) preloads the display and text weights.

### Design tokens
- Palette (`frontend/src/index.css` & `frontend/src/design/tokens.ts`): `--paper` (`#F3EEE4`), `--paper-2` (`#EAE3D5`), `--ink` (`#17140F`), `--ink-2` (`#3A352C`), `--muted` (`#6B6458`), `--line` (`#D6CDBB`), `--stage` (`#121110` for the camera stage only), `--accent` (`#B83312` vermilion, adjusted slightly from `#D9441E` so every text/background pair passes WCAG AA), `--ok` (`#2F6B3F`), and `--err` (`#B3261E`).
- Type scale: 8 fixed steps (`12, 14, 16, 20, 28, 44, 72, 120` px) with `tabular-nums` on numeric displays.
- Shape & elevation: restrained radii (`2px` chips/inputs, `6px` buttons, `10px` panels, square corners for the camera stage, tables, and confusion matrix); depth uses spacing and `1px` `--line` borders, with `--shadow-overlay` reserved strictly for tooltips, toasts, and modals and `backdrop-filter` used only on the sticky top bar.
- Motion (`frontend/src/design/motion.ts`): two shared springs (`springSnappy`, `springGentle`), three durations (`0.14s`, `0.2s`, `0.32s`), and `useReducedMotion()` guards throughout.

### Brand files (`frontend/public/brand/`)
| File | Where it is used |
|---|---|
| `signsetu-logo.svg` | Sticky header (`>= 380` px width), page footer, `About` page header, `/design` light-surface preview |
| `signsetu-mark.svg` | Sticky header on narrow mobile (`< 380` px), `404` page, `Live` cold-start loading view, `/design` preview |
| `signsetu-logo-dark.svg` | Dark `--stage` brand showcase on `/design` |
| `signsetu-mark-on-ink.svg` | SVG `<link rel="icon">` in `frontend/index.html` and dark `--stage` preview on `/design` |
| `signsetu-icon-32.png` | 32 px PNG favicon fallback in `frontend/index.html` |
| `signsetu-icon-180.png` | 180 px Apple touch icon in `frontend/index.html` |
| `signsetu-logo.png` | `og:image` metadata in `frontend/index.html` |
| `signsetu-icon-512.png`, `signsetu-mark.png`, `signsetu-logo-transparent.png`, `signsetu-logo-dark.png`, `signsetu-logo-dark-transparent.png` | Exported brand archive variants retained in `frontend/public/brand/` |

### Folder structure (`frontend/src/`)
- `design/`: design tokens (`tokens.ts`), springs and durations (`motion.ts`), and barrel export (`index.ts`).
- `components/ui/`: one file per primitive (`Button`, `Chip`, `EmptyState`, `IconButton`, `Kbd`, `Logo`, `Modal`, `Panel` + `ClickablePanel`, `ProgressBar`, `ProgressRing`, `Slider`, `Tabs`, `Toast` + `ToastRegion`, `Toggle`, `Tooltip`) re-exported from `index.ts`.
- `components/layout/` & `components/ErrorBoundary.tsx`: sticky/mobile shell (`AppLayout.tsx`) and route error boundary.
- `features/`: `live/` (Live recognition + settings + session trace), `collect/` (Letters + Words sample collector), `dashboard/` (Evaluation metrics + horizontal F1 chart + confusion matrix), `about/` (`AboutPage`), `legal/` (`PrivacyPage`, `TermsPage`, `RefundPage`, `ContactPage`), and dev-only `design/` (`/design` component catalog).
- `lib/` & `config/`: ONNX/MediaPipe runtime, normalization/sequence parity math, commit state machines, API client, and `letters.json` / `words.json`.

### Adding a UI component
1. Create a focused file under `frontend/src/components/ui/<Component>.tsx` using CSS token variables and shared timing from `frontend/src/design/motion.ts`.
2. Support `focus-visible`, `active`, `disabled`, and `loading` states where applicable, with hover styles restricted strictly to clickable controls and `useReducedMotion()` respected.
3. Export the component and its prop types from `frontend/src/components/ui/index.ts` and add an interactive preview on [frontend/src/features/design/DesignPage.tsx](frontend/src/features/design/DesignPage.tsx).

### Things deliberately avoided
- Gradients, pure white (`#fff`) card surfaces, purple/neon/pastel/rainbow accents, ambient glow orbs, and dot grids.
- Shadows on cards, panels, buttons, or images; blur outside the sticky top navigation bar; `animate-pulse` shimmer placeholders.
- `Inter`, `Geist`, `Roboto`, or default system fonts as the primary UI typeface.
- Lucide icons, emojis, sparkles, animated arrows, checkmark bullets, em dashes (`U+2014`), and left-border accent stripes.
- Bento grids, equal-card marketing rows, fake testimonials, pricing cards, fake terminals, and hover effects on non-interactive containers.

---

## Limitations

- Trained on a single recorded own-webcam session (`train_s1`: `3,424` samples across `27` classes) plus filtered external image landmarks (`10,380` rows); generalization to unseen signers, different lighting/backgrounds, and separate sessions is **not yet verified** with held-out `val_*` / `test_*` webcam recordings.
- Accuracy drops noticeably under harsh backlighting, cluttered backgrounds, varied skin-tone contrast, extreme camera angles, or rapid motion blur.
- Covers `26` static letters (`A`–`Z`) plus `NONE` (`No sign`) and a small configurable word list; numeric digits (`1`–`9`) are not in Letters mode yet.
- Word recognition relies solely on hand shapes and wrist trajectories; facial expressions, mouthing, and body posture (important in natural ISL) are not modeled.
- Dynamic/motion-based letters such as `J` are not handled in Letters mode.
- Two-hand occlusion (one hand blocking the other from the camera) causes missing landmarks and misclassifications.
- SignSetu is an educational/assistive prototype and is **not** a substitute for a qualified human ISL interpreter.

---

## Privacy

- All webcam frames are processed strictly inside your browser using local WebAssembly/WebGL runtimes (`MediaPipe` and `ONNX Runtime Web`). Raw video frames are never uploaded or stored.
- If you enable the optional Django backend, only normalized numeric landmark arrays, class labels, feedback pairs, and aggregate session counts are transmitted.

---

## Future Work and Licence

- Collect multi-signer webcam sessions for both letters (`A`–`Z`, `1`–`9`) and dynamic words to replace public-only evaluation with held-out real-world metrics.
- Add facial/pose landmarks for non-manual grammatical markers in ISL phrases.
- Support continuous phrase segmentation instead of fixed 2-second takes.

Released under the [MIT License](https://opensource.org/licenses/MIT) unless specified otherwise.
