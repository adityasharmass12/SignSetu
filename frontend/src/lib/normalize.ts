import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

const LANDMARKS_PER_HAND = 21
const COORDS_PER_LANDMARK = 3
export const HAND_FEATURE_SIZE = LANDMARKS_PER_HAND * COORDS_PER_LANDMARK
export const INTER_HAND_FEATURE_SIZE = 5
export const TOTAL_FEATURE_SIZE = HAND_FEATURE_SIZE * 2 + INTER_HAND_FEATURE_SIZE

function getHandScale(hand: NormalizedLandmark[]): number {
  const wrist = hand[0]
  let maxDist = 0

  for (let i = 0; i < LANDMARKS_PER_HAND; i++) {
    const dx = hand[i].x - wrist.x
    const dy = hand[i].y - wrist.y
    const dz = hand[i].z - wrist.z
    const dist = Math.hypot(dx, dy, dz)
    if (dist > maxDist) {
      maxDist = dist
    }
  }

  return maxDist > 1e-6 ? maxDist : 1
}

function writeNormalizedHand(
  hand: NormalizedLandmark[],
  scale: number,
  out: Float32Array,
  offset: number
) {
  const wrist = hand[0]
  for (let i = 0; i < LANDMARKS_PER_HAND; i++) {
    const base = offset + i * COORDS_PER_LANDMARK
    out[base] = (hand[i].x - wrist.x) / scale
    out[base + 1] = (hand[i].y - wrist.y) / scale
    out[base + 2] = (hand[i].z - wrist.z) / scale
  }
}

export function normalizeLandmarks(
  landmarks: NormalizedLandmark[][]
): Float32Array {
  const features = new Float32Array(TOTAL_FEATURE_SIZE)
  const validHands = landmarks.filter((h) => h.length >= LANDMARKS_PER_HAND)
  if (validHands.length === 0) return features

  // Sort hands by wrist x in raw (unmirrored) coordinates, smaller x first.
  const sortedHands = [...validHands].sort((a, b) => a[0].x - b[0].x)
  const count = Math.min(sortedHands.length, 2)
  const scales: number[] = []

  for (let i = 0; i < count; i++) {
    const scale = getHandScale(sortedHands[i])
    scales.push(scale)
    writeNormalizedHand(sortedHands[i], scale, features, i * HAND_FEATURE_SIZE)
  }

  if (count === 2) {
    const wrist1 = sortedHands[0][0]
    const wrist2 = sortedHands[1][0]
    const avgScale = (scales[0] + scales[1]) / 2

    const dx = wrist2.x - wrist1.x
    const dy = wrist2.y - wrist1.y
    const dz = wrist2.z - wrist1.z

    features[126] = dx / avgScale
    features[127] = dy / avgScale
    features[128] = dz / avgScale
    features[129] = Math.hypot(dx, dy, dz) / avgScale
    features[130] = 1
  }

  return features
}
