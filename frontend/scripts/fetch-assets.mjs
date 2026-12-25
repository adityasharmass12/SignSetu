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

const MAX_DOWNLOAD_ATTEMPTS = 3
const DOWNLOAD_TIMEOUT_MS = 60_000
const MIN_HAND_LANDMARKER_BYTES = 7 * 1024 * 1024

const PINNED_SHA256 = {
  'mediapipe/hand_landmarker.task':
    'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  'mediapipe/wasm/vision_wasm_internal.js':
    '2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309',
  'mediapipe/wasm/vision_wasm_internal.wasm':
    '225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf',
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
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

function verifyFileSizeAndHash(filePath, assetKey, minBytesExclusive = 0) {
  const size = statSync(filePath).size
  if (size <= minBytesExclusive) {
    throw new Error(
      `${assetKey} size check failed: got ${size} bytes, expected > ${minBytesExclusive} bytes`
    )
  }
  verifyFileSha256(filePath, assetKey)
  return size
}

async function downloadFile(url, destPath, assetKey, minBytesExclusive = 0) {
  let lastError = null

  for (let attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt++) {
    const tmpPath = `${destPath}.tmp-${process.pid}-${attempt}`
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim())
      }

      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.byteLength <= minBytesExclusive) {
        throw new Error(
          `Downloaded file too small (${buf.byteLength} bytes; must be > ${minBytesExclusive} bytes)`
        )
      }

      const expected = PINNED_SHA256[assetKey]
      if (expected) {
        const actual = sha256Buffer(buf)
        if (actual !== expected) {
          throw new Error(
            `SHA-256 mismatch (expected ${expected}, got ${actual})`
          )
        }
      }

      mkdirSync(path.dirname(destPath), { recursive: true })
      writeFileSync(tmpPath, buf)
      renameSync(tmpPath, destPath)
      return buf.byteLength
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (existsSync(tmpPath)) {
        try {
          unlinkSync(tmpPath)
        } catch {
          // Ignore temporary cleanup failure
        }
      }
      if (attempt < MAX_DOWNLOAD_ATTEMPTS) {
        console.warn(
          `[assets] Download attempt ${attempt}/${MAX_DOWNLOAD_ATTEMPTS} failed for ${assetKey}: ${lastError.message}. Retrying...`
        )
        await sleep(1000 * attempt)
      }
    }
  }

  throw new Error(
    `Failed to download ${assetKey} from ${url} after ${MAX_DOWNLOAD_ATTEMPTS} attempts: ${lastError?.message ?? 'unknown error'}`
  )
}

function copyIfNewer(src, dst, assetKey) {
  mkdirSync(path.dirname(dst), { recursive: true })
  const needsCopy =
    !existsSync(dst) || statSync(src).mtimeMs > statSync(dst).mtimeMs
  if (needsCopy) {
    copyFileSync(src, dst)
  }
  return verifyFileSizeAndHash(dst, assetKey, 0)
}

async function main() {
  const ortSrc = path.join(
    frontendDir,
    'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
  )
  const ortDst = path.join(publicDir, 'ort/ort-wasm-simd-threaded.wasm')
  if (existsSync(ortSrc)) {
    const size = copyIfNewer(ortSrc, ortDst, 'ort/ort-wasm-simd-threaded.wasm')
    console.log(`[assets] ort-wasm-simd-threaded.wasm -> ${size} bytes`)
  } else {
    throw new Error(`Missing ${ortSrc}. Run npm ci first.`)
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
      const size = await downloadFile(url, dst, assetKey, 0)
      console.log(`[assets] ${assetKey} (${url}, sha256 verified) -> ${size} bytes`)
    } else {
      const size = verifyFileSizeAndHash(dst, assetKey, 0)
      console.log(`[assets] ${assetKey} (cached, sha256 verified) -> ${size} bytes`)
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
  if (!existsSync(taskDst) || statSync(taskDst).size <= MIN_HAND_LANDMARKER_BYTES) {
    const size = await downloadFile(
      HAND_LANDMARKER_URL,
      taskDst,
      taskKey,
      MIN_HAND_LANDMARKER_BYTES
    )
    verifyFileSizeAndHash(taskDst, taskKey, MIN_HAND_LANDMARKER_BYTES)
    console.log(
      `[assets] ${taskKey} (${HAND_LANDMARKER_URL}, >7MB, sha256 verified) -> ${size} bytes`
    )
  } else {
    const size = verifyFileSizeAndHash(taskDst, taskKey, MIN_HAND_LANDMARKER_BYTES)
    console.log(
      `[assets] ${taskKey} (cached, >7MB, sha256 verified) -> ${size} bytes`
    )
  }
}

main().catch((err) => {
  console.error('[assets] Asset preparation failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
