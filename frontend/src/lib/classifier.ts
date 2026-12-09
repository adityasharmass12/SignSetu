import * as ort from 'onnxruntime-web/wasm'

export interface Prediction {
  label: string
  confidence: number
}

export interface ClassificationResult {
  top3: Prediction[]
  inferenceMs: number
  featureLength: number
}

export interface ClassifierMetadata {
  inputSize: number | null
  numClasses: number
  classes: string[]
}

interface LoadedClassifier {
  session: ort.InferenceSession
  inputName: string
  outputName: string
  inputSize: number | null
  classes: string[]
}

let classifierPromise: Promise<LoadedClassifier> | null = null
let cachedMetadata: ClassifierMetadata | null = null

function parseLabelMap(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v))
  }
  if (raw && typeof raw === 'object') {
    const entries = Object.entries(raw as Record<string, unknown>).sort(
      (a, b) => Number(a[0]) - Number(b[0])
    )
    return entries.map(([, val]) => String(val))
  }
  throw new Error('Invalid label_map.json format')
}

function isAlreadyProbabilities(values: Float32Array): boolean {
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!Number.isFinite(v) || v < -1e-4 || v > 1.0001) {
      return false
    }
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

async function createClassifier(): Promise<LoadedClassifier> {
  const base = import.meta.env.BASE_URL
  ort.env.wasm.wasmPaths = {
    wasm: `${base}ort/ort-wasm-simd-threaded.wasm`,
  }
  ort.env.wasm.numThreads = 1

  const [session, labelResponse] = await Promise.all([
    ort.InferenceSession.create(`${base}model/model.onnx`, {
      executionProviders: ['wasm'],
    }),
    fetch(`${base}model/label_map.json`),
  ])

  if (!labelResponse.ok) {
    throw new Error(`Failed to load label_map.json (${labelResponse.status})`)
  }

  const classes = parseLabelMap(await labelResponse.json())
  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]
  const inputMeta = session.inputMetadata[0]

  let inputSize: number | null = null
  if (inputMeta && inputMeta.isTensor && inputMeta.shape.length > 0) {
    const lastDim = inputMeta.shape[inputMeta.shape.length - 1]
    if (typeof lastDim === 'number' && lastDim > 0) {
      inputSize = lastDim
    }
  }

  cachedMetadata = {
    inputSize,
    numClasses: classes.length,
    classes,
  }

  return { session, inputName, outputName, inputSize, classes }
}

export async function initClassifier(): Promise<ClassifierMetadata> {
  if (!classifierPromise) {
    classifierPromise = createClassifier().catch((err) => {
      classifierPromise = null
      cachedMetadata = null
      throw err
    })
  }
  const loaded = await classifierPromise
  return {
    inputSize: loaded.inputSize,
    numClasses: loaded.classes.length,
    classes: loaded.classes,
  }
}

export function getClassifierMetadata(): ClassifierMetadata | null {
  return cachedMetadata
}

export async function classifyFeatures(
  features: Float32Array
): Promise<ClassificationResult> {
  if (!classifierPromise) {
    await initClassifier()
  }
  const { session, inputName, outputName, inputSize, classes } =
    await classifierPromise!

  const expectedDim = inputSize ?? features.length
  let inputBuffer = features
  if (features.length !== expectedDim) {
    inputBuffer = new Float32Array(expectedDim)
    inputBuffer.set(features.subarray(0, Math.min(features.length, expectedDim)))
  }

  const start = performance.now()
  const tensor = new ort.Tensor('float32', inputBuffer, [1, expectedDim])
  const results = await session.run({ [inputName]: tensor })
  const inferenceMs = performance.now() - start

  const outputTensor = results[outputName]
  const raw = outputTensor.data as Float32Array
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
    featureLength: features.length,
  }
}
