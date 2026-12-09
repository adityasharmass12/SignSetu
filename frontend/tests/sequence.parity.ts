import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildSequence,
  extractFrameFeatures,
  FRAME_FEATURE_SIZE,
  SEQUENCE_LENGTH,
} from '../src/lib/sequenceFeatures.ts'

interface SequenceParityCase {
  name: string
  raw_frames: Array<Array<Array<{ x: number; y: number; z: number }>>>
  expected_sequence: number[]
  expected_mask: number[]
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const jsonPath = path.resolve(__dirname, '../../ml/tests/sequence_parity.json')
const cases: SequenceParityCase[] = JSON.parse(readFileSync(jsonPath, 'utf8'))

const TOLERANCE = 1e-6

for (const tc of cases) {
  const frameVecs = tc.raw_frames.map((hands) => extractFrameFeatures(hands))
  const built = buildSequence(frameVecs, SEQUENCE_LENGTH)

  assert.equal(
    built.data.length,
    SEQUENCE_LENGTH * FRAME_FEATURE_SIZE,
    `${tc.name}: expected flattened length ${SEQUENCE_LENGTH * FRAME_FEATURE_SIZE}, got ${built.data.length}`
  )
  assert.deepEqual(built.mask, tc.expected_mask, `${tc.name}: mask mismatch`)

  let maxDiff = 0
  for (let i = 0; i < built.data.length; i++) {
    const diff = Math.abs(built.data[i] - tc.expected_sequence[i])
    if (diff > maxDiff) maxDiff = diff
    assert.ok(
      diff <= TOLERANCE,
      `${tc.name} index ${i}: TS=${built.data[i]} vs PY=${tc.expected_sequence[i]} (diff=${diff})`
    )
  }

  console.log(
    `PASS ${tc.name}: len=${built.data.length}, valid=${built.validFrames}, max_abs_diff=${maxDiff.toExponential(2)}`
  )
}

console.log(`All ${cases.length} sequence parity cases passed within ${TOLERANCE}.`)
