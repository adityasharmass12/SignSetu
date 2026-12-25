import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const frontendDir = path.resolve(__dirname, '..')
const publicDir = path.join(frontendDir, 'public')

const MEDIAPIPE_WASM_FILES = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
]
const UNUSED_MEDIAPIPE_WASM_FILES = [
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
]
const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm'
const HAND_LANDMARKER_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

const PINNED_SHA256 = {
  'mediapipe/hand_landmarker.task':
    'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  'mediapipe/wasm/vision_wasm_internal.js':
    '2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309',
  'mediapipe/wasm/vision_wasm_internal.wasm':
    '225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf',
}

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function verifyFileSha256(filePath, assetKey) {
  const expected = PINNED_SHA256[assetKey]
  if (!expected) return
  const actual = sha256Buffer(readFileSync(filePath))
  if (actual !== expected) {
    throw new Error(
      `SHA-256 mismatch for ${assetKey}: expected ${expected}, got ${actual}`
    )
  }
}

async function downloadFile(url, destPath, assetKey) {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`)
  }
  const buf = Buffer.from(await res.arrayBuffer())
  const expected = PINNED_SHA256[assetKey]
  if (expected) {
    const actual = sha256Buffer(buf)
    if (actual !== expected) {
      throw new Error(
        `SHA-256 mismatch downloading ${assetKey} from ${url}: expected ${expected}, got ${actual}`
      )
    }
  }
  mkdirSync(path.dirname(destPath), { recursive: true })
  const tmpPath = `${destPath}.tmp-${process.pid}`
  writeFileSync(tmpPath, buf)
  renameSync(tmpPath, destPath)
  return buf.byteLength
}

function copyIfNewer(src, dst, assetKey) {
  mkdirSync(path.dirname(dst), { recursive: true })
  const needsCopy =
    !existsSync(dst) || statSync(src).mtimeMs > statSync(dst).mtimeMs
  if (needsCopy) {
    copyFileSync(src, dst)
  }
  verifyFileSha256(dst, assetKey)
  return statSync(dst).size
}

async function main() {
  const ortSrc = path.join(
    frontendDir,
    'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
  )
  const ortDst = path.join(publicDir, 'ort/ort-wasm-simd-threaded.wasm')
  if (existsSync(ortSrc)) {
    const size = copyIfNewer(ortSrc, ortDst, null)
    console.log(`[assets] ort-wasm-simd-threaded.wasm -> ${size} bytes`)
  } else {
    throw new Error(`Missing ${ortSrc}. Run npm install first.`)
  }

  const mpWasmSrcDir = path.join(
    frontendDir,
    'node_modules/@mediapipe/tasks-vision/wasm'
  )
  const mpWasmDstDir = path.join(publicDir, 'mediapipe/wasm')
  mkdirSync(mpWasmDstDir, { recursive: true })

  for (const file of MEDIAPIPE_WASM_FILES) {
    const assetKey = `mediapipe/wasm/${file}`
    const src = path.join(mpWasmSrcDir, file)
    const dst = path.join(mpWasmDstDir, file)
    if (existsSync(src)) {
      const size = copyIfNewer(src, dst, assetKey)
      console.log(`[assets] ${assetKey} (local pkg, sha256 verified) -> ${size} bytes`)
    } else if (!existsSync(dst) || statSync(dst).size === 0) {
      const url = `${MEDIAPIPE_WASM_CDN}/${file}`
      const size = await downloadFile(url, dst, assetKey)
      console.log(`[assets] ${assetKey} (${url}, sha256 verified) -> ${size} bytes`)
    } else {
      verifyFileSha256(dst, assetKey)
      console.log(`[assets] ${assetKey} (cached, sha256 verified) -> ${statSync(dst).size} bytes`)
    }
  }

  for (const unusedFile of UNUSED_MEDIAPIPE_WASM_FILES) {
    const unusedPath = path.join(mpWasmDstDir, unusedFile)
    if (existsSync(unusedPath)) {
      unlinkSync(unusedPath)
      console.log(`[assets] removed unused mediapipe/wasm/${unusedFile}`)
    }
  }

  const taskKey = 'mediapipe/hand_landmarker.task'
  const taskDst = path.join(publicDir, taskKey)
  if (!existsSync(taskDst) || statSync(taskDst).size === 0) {
    const size = await downloadFile(HAND_LANDMARKER_URL, taskDst, taskKey)
    console.log(
      `[assets] ${taskKey} (${HAND_LANDMARKER_URL}, sha256 verified) -> ${size} bytes`
    )
  } else {
    verifyFileSha256(taskDst, taskKey)
    console.log(
      `[assets] ${taskKey} (cached, sha256 verified) -> ${statSync(taskDst).size} bytes`
    )
  }
}

main().catch((err) => {
  console.error('[assets] Asset preparation failed:', err)
  process.exit(1)
})
