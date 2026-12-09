import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'

export const SHARED_HAND_LANDMARKER_OPTIONS = {
  runningMode: 'VIDEO' as const,
  numHands: 2,
  minHandDetectionConfidence: 0.5,
  minHandPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
}

let landmarkerPromise: Promise<HandLandmarker> | null = null
let loadedLandmarker: HandLandmarker | null = null

async function createHandLandmarker(): Promise<HandLandmarker> {
  if (typeof WebAssembly !== 'object') {
    throw new Error('WebAssembly is not supported in this browser.')
  }

  const base = import.meta.env.BASE_URL
  const wasmUrl = `${base}mediapipe/wasm`
  const modelUrl = `${base}mediapipe/hand_landmarker.task`

  const vision = await FilesetResolver.forVisionTasks(wasmUrl)

  try {
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: modelUrl,
        delegate: 'GPU',
      },
      ...SHARED_HAND_LANDMARKER_OPTIONS,
    })
  } catch {
    try {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: 'CPU',
        },
        ...SHARED_HAND_LANDMARKER_OPTIONS,
      })
    } catch (cpuErr) {
      const detail = cpuErr instanceof Error ? cpuErr.message : String(cpuErr)
      throw new Error(
        `WebGL and WebAssembly hand tracking failed to initialize: ${detail}`
      )
    }
  }
}

export function getHandLandmarker(): Promise<HandLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createHandLandmarker()
      .then((landmarker) => {
        loadedLandmarker = landmarker
        return landmarker
      })
      .catch((err) => {
        landmarkerPromise = null
        loadedLandmarker = null
        throw err
      })
  }
  return landmarkerPromise
}

export function resetHandLandmarker(landmarker: HandLandmarker): void {
  if (loadedLandmarker !== landmarker) return
  landmarkerPromise = null
  loadedLandmarker = null
  landmarker.close()
}
