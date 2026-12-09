import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import wordsConfig from '../config/words.json' with { type: 'json' }
import {
  HAND_FEATURE_SIZE,
  normalizeLandmarks,
  TOTAL_FEATURE_SIZE,
} from './normalize.ts'

const LANDMARKS_PER_HAND = 21
export const WRIST_TRAJECTORY_SIZE = 4
export const FRAME_FEATURE_SIZE = TOTAL_FEATURE_SIZE + WRIST_TRAJECTORY_SIZE
export const SEQUENCE_LENGTH = wordsConfig.sequence_length
export const SEQUENCE_FPS = wordsConfig.sample_fps
export const IDLE_WORD_LABEL = wordsConfig.idle_label
export const WORD_LABELS: string[] = wordsConfig.words

export interface BuiltSequence {
  data: Float32Array
  mask: number[]
  validFrames: number
  framesWithHand: number
}

export function extractFrameFeatures(
  landmarks: NormalizedLandmark[][]
): Float32Array {
  const out = new Float32Array(FRAME_FEATURE_SIZE)
  const base = normalizeLandmarks(landmarks)
  out.set(base, 0)

  const validHands = landmarks.filter((h) => h.length >= LANDMARKS_PER_HAND)
  if (validHands.length === 0) return out

  const sortedHands = [...validHands].sort((a, b) => a[0].x - b[0].x)
  const count = Math.min(sortedHands.length, 2)

  for (let i = 0; i < count; i++) {
    const wrist = sortedHands[i][0]
    out[TOTAL_FEATURE_SIZE + i * 2] = wrist.x
    out[TOTAL_FEATURE_SIZE + i * 2 + 1] = wrist.y
  }

  return out
}

export function frameHasHand(frame: ArrayLike<number>): boolean {
  let sqSum = 0
  const limit = Math.min(HAND_FEATURE_SIZE * 2, frame.length)
  for (let i = 0; i < limit; i++) {
    const v = frame[i]
    sqSum += v * v
    if (sqSum > 1e-8) return true
  }
  return false
}

export function buildSequence(
  frames: Float32Array[],
  targetLength = SEQUENCE_LENGTH
): BuiltSequence {
  const trimmed =
    frames.length > targetLength
      ? frames.slice(frames.length - targetLength)
      : frames

  const data = new Float32Array(targetLength * FRAME_FEATURE_SIZE)
  const mask = new Array<number>(targetLength).fill(0)
  let framesWithHand = 0

  for (let t = 0; t < trimmed.length; t++) {
    const frame = trimmed[t]
    const len = Math.min(frame.length, FRAME_FEATURE_SIZE)
    data.set(frame.subarray(0, len), t * FRAME_FEATURE_SIZE)
    mask[t] = 1
    if (frameHasHand(frame)) {
      framesWithHand += 1
    }
  }

  return {
    data,
    mask,
    validFrames: trimmed.length,
    framesWithHand,
  }
}
