import {
  copyFileSync,
  existsSync,
  mkdirSync,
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

async function downloadFile(url, destPath) {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`)
  }
  const buf = Buffer.from(await res.arrayBuffer())
  mkdirSync(path.dirname(destPath), { recursive: true })
  writeFileSync(destPath, buf)
  return buf.byteLength
}

function copyIfNewer(src, dst) {
  mkdirSync(path.dirname(dst), { recursive: true })
  const needsCopy =
    !existsSync(dst) || statSync(src).mtimeMs > statSync(dst).mtimeMs
  if (needsCopy) {
    copyFileSync(src, dst)
  }
  return statSync(dst).size
}

async function main() {
  const ortSrc = path.join(
    frontendDir,
    'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
  )
  const ortDst = path.join(publicDir, 'ort/ort-wasm-simd-threaded.wasm')
  if (existsSync(ortSrc)) {
    const size = copyIfNewer(ortSrc, ortDst)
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
    const src = path.join(mpWasmSrcDir, file)
    const dst = path.join(mpWasmDstDir, file)
    if (existsSync(src)) {
      const size = copyIfNewer(src, dst)
      console.log(`[assets] mediapipe/wasm/${file} (local pkg) -> ${size} bytes`)
    } else if (!existsSync(dst) || statSync(dst).size === 0) {
      const url = `${MEDIAPIPE_WASM_CDN}/${file}`
      const size = await downloadFile(url, dst)
      console.log(`[assets] mediapipe/wasm/${file} (${url}) -> ${size} bytes`)
    }
  }

  for (const unusedFile of UNUSED_MEDIAPIPE_WASM_FILES) {
    const unusedPath = path.join(mpWasmDstDir, unusedFile)
    if (existsSync(unusedPath)) {
      unlinkSync(unusedPath)
      console.log(`[assets] removed unused mediapipe/wasm/${unusedFile}`)
    }
  }

  const taskDst = path.join(publicDir, 'mediapipe/hand_landmarker.task')
  if (!existsSync(taskDst) || statSync(taskDst).size === 0) {
    const size = await downloadFile(HAND_LANDMARKER_URL, taskDst)
    console.log(
      `[assets] mediapipe/hand_landmarker.task (${HAND_LANDMARKER_URL}) -> ${size} bytes`
    )
  } else {
    console.log(
      `[assets] mediapipe/hand_landmarker.task (cached) -> ${statSync(taskDst).size} bytes`
    )
  }
}

main().catch((err) => {
  console.error('[assets] Asset preparation failed:', err)
  process.exit(1)
})
