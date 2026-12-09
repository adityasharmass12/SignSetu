import * as ort from 'onnxruntime-web/wasm'
import type { Prediction } from './classifier'

export interface WordClassificationResult {
  top3: Prediction[]
  inferenceMs: number
  inputShape: [number, number]
}

export interface WordClassifierMetadata {
  seqLength: number
  frameDim: number
  numClasses: number
  classes: string[]
}

interface LoadedWordClassifier {
  session: ort.InferenceSession
  inputName: string
  outputName: string
  seqLength: number
  frameDim: number
  classes: string[]
}

let wordClassifierPromise: Promise<LoadedWordClassifier> | null = null
let cachedWordMetadata: WordClassifierMetadata | null = null

function parseWordsMap(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v))
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, val]) => String(val))
  }
  throw new Error('Invalid words_map.json format')
}

function isAlreadyProbabilities(values: Float32Array): boolean {
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!Number.isFinite(v) || v < -1e-4 || v > 1.0001) return false
    sum += v
  }
  return Math.abs(sum - 1) < 1e-3
}

function softmax(logits: Float32Array): Float32Array {
  let max = -Infinity
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > max) max = logits[i]
  }
  const probs = new Float32Array(logits.length)
  let sum = 0
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(logits[i] - max)
    probs[i] = e
    sum += e
  }
  const inv = sum > 0 ? 1 / sum : 1
  for (let i = 0; i < probs.length; i++) {
    probs[i] *= inv
  }
  return probs
}

async function createWordClassifier(): Promise<LoadedWordClassifier> {
  const base = import.meta.env.BASE_URL
  ort.env.wasm.wasmPaths = {
    wasm: `${base}ort/ort-wasm-simd-threaded.wasm`,
  }
  ort.env.wasm.numThreads = 1

  const [modelRes, mapRes] = await Promise.all([
    fetch(`${base}model_seq/model.onnx`),
    fetch(`${base}model_seq/words_map.json`),
  ])

  const modelCt = modelRes.headers.get('content-type') ?? ''
  if (!modelRes.ok || modelCt.includes('text/html')) {
    throw new Error(
      'Word model not trained yet (/model_seq/model.onnx not found). Record word takes and run ml/train_sequence.py.'
    )
  }

  const mapCt = mapRes.headers.get('content-type') ?? ''
  if (!mapRes.ok || mapCt.includes('text/html')) {
    throw new Error('words_map.json not found in /model_seq/.')
  }

  const [modelBytes, wordsRaw] = await Promise.all([
    modelRes.arrayBuffer(),
    mapRes.json(),
  ])
  const classes = parseWordsMap(wordsRaw)

  const session = await ort.InferenceSession.create(new Uint8Array(modelBytes), {
    executionProviders: ['wasm'],
  })

  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]
  const inputMeta = session.inputMetadata[0]

  let seqLength = 30
  let frameDim = 135
  if (inputMeta && inputMeta.isTensor && inputMeta.shape.length >= 3) {
    const d1 = inputMeta.shape[1]
    const d2 = inputMeta.shape[2]
    if (typeof d1 === 'number' && d1 > 0) seqLength = d1
    if (typeof d2 === 'number' && d2 > 0) frameDim = d2
  }

  cachedWordMetadata = {
    seqLength,
    frameDim,
    numClasses: classes.length,
    classes,
  }

  return { session, inputName, outputName, seqLength, frameDim, classes }
}

export async function initWordClassifier(): Promise<WordClassifierMetadata> {
  if (!wordClassifierPromise) {
    wordClassifierPromise = createWordClassifier().catch((err) => {
      wordClassifierPromise = null
      cachedWordMetadata = null
      throw err
    })
  }
  const loaded = await wordClassifierPromise
  return {
    seqLength: loaded.seqLength,
    frameDim: loaded.frameDim,
    numClasses: loaded.classes.length,
    classes: loaded.classes,
  }
}

export function getWordClassifierMetadata(): WordClassifierMetadata | null {
  return cachedWordMetadata
}

export async function classifyWordSequence(
  sequenceData: Float32Array
): Promise<WordClassificationResult> {
  if (!wordClassifierPromise) {
    await initWordClassifier()
  }
  const { session, inputName, outputName, seqLength, frameDim, classes } =
    await wordClassifierPromise!

  const expectedLen = seqLength * frameDim
  let buffer = sequenceData
  if (sequenceData.length !== expectedLen) {
    buffer = new Float32Array(expectedLen)
    buffer.set(sequenceData.subarray(0, Math.min(sequenceData.length, expectedLen)))
  }

  const start = performance.now()
  const tensor = new ort.Tensor('float32', buffer, [1, seqLength, frameDim])
  const results = await session.run({ [inputName]: tensor })
  const inferenceMs = performance.now() - start

  const raw = results[outputName].data as Float32Array
  const probs = isAlreadyProbabilities(raw) ? raw : softmax(raw)

  const count = Math.min(probs.length, classes.length)
  const ranked: Prediction[] = []
  for (let i = 0; i < count; i++) {
    ranked.push({ label: classes[i], confidence: probs[i] })
  }
  ranked.sort((a, b) => b.confidence - a.confidence)

  return {
    top3: ranked.slice(0, 3),
    inferenceMs,
    inputShape: [seqLength, frameDim],
  }
}
