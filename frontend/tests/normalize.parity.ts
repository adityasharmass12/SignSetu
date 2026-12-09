import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  normalizeLandmarks,
  TOTAL_FEATURE_SIZE,
} from '../src/lib/normalize.ts'

interface ParityCase {
  name: string
  landmarks: Array<Array<{ x: number; y: number; z: number }>>
  expected: number[]
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const jsonPath = path.resolve(__dirname, '../../ml/tests/normalize_parity.json')
const cases: ParityCase[] = JSON.parse(readFileSync(jsonPath, 'utf8'))

const TOLERANCE = 1e-6

for (const tc of cases) {
  const actual = normalizeLandmarks(tc.landmarks)
  assert.equal(
    actual.length,
    TOTAL_FEATURE_SIZE,
    `${tc.name}: expected length ${TOTAL_FEATURE_SIZE}, got ${actual.length}`
  )
  assert.equal(
    actual.length,
    tc.expected.length,
    `${tc.name}: length mismatch against Python`
  )

  let maxDiff = 0
  for (let i = 0; i < actual.length; i++) {
    const diff = Math.abs(actual[i] - tc.expected[i])
    if (diff > maxDiff) maxDiff = diff
    assert.ok(
      diff <= TOLERANCE,
      `${tc.name} index ${i}: TS=${actual[i]} vs PY=${tc.expected[i]} (diff=${diff})`
    )
  }

  console.log(
    `PASS ${tc.name}: len=${actual.length}, max_abs_diff=${maxDiff.toExponential(2)}`
  )
}

console.log(`All ${cases.length} TypeScript/Python parity cases passed within ${TOLERANCE}.`)
