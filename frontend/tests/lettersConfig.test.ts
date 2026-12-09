import assert from 'node:assert/strict'
import {
  formatAcceptedHands,
  getAcceptedHands,
  getIdealHands,
  isHandCountAccepted,
  isNoneLetter,
  LETTER_LABELS,
  requiresStrictTwoHands,
} from '../src/lib/lettersConfig.ts'
import { PredictionSmoother } from '../src/lib/smoothing.ts'
import { LetterCommitController } from '../src/lib/letterCommit.ts'

assert.equal(LETTER_LABELS.length, 27)
assert.ok(LETTER_LABELS.includes('NONE'))

assert.deepEqual(getAcceptedHands('A'), [2])
assert.deepEqual(getAcceptedHands('B'), [1, 2])
assert.deepEqual(getAcceptedHands('N'), [1, 2])
assert.deepEqual(getAcceptedHands('C'), [1])
assert.equal(getAcceptedHands('NONE'), 'any')

assert.equal(requiresStrictTwoHands('A'), true)
assert.equal(requiresStrictTwoHands('B'), false)
assert.equal(requiresStrictTwoHands('N'), false)
assert.equal(requiresStrictTwoHands('C'), false)
assert.equal(requiresStrictTwoHands('NONE'), false)

assert.equal(isHandCountAccepted('A', 1), false)
assert.equal(isHandCountAccepted('A', 2), true)
assert.equal(isHandCountAccepted('B', 1), true)
assert.equal(isHandCountAccepted('B', 2), true)
assert.equal(isHandCountAccepted('N', 1), true)
assert.equal(isHandCountAccepted('N', 2), true)
assert.equal(isHandCountAccepted('C', 1), true)
assert.equal(isHandCountAccepted('C', 2), false)
assert.equal(isHandCountAccepted('NONE', 1), true)
assert.equal(isHandCountAccepted('NONE', 2), true)
assert.equal(isHandCountAccepted('NONE', 0), false)

assert.equal(getIdealHands('A'), 2)
assert.equal(getIdealHands('B'), 2)
assert.equal(getIdealHands('C'), 1)
assert.equal(getIdealHands('NONE'), 'any')
assert.equal(formatAcceptedHands('B'), '1 or 2')
assert.equal(isNoneLetter('NONE'), true)

const smoother = new PredictionSmoother({
  windowSize: 6,
  confidenceThreshold: 0.85,
  minSamples: 4,
})
for (let i = 0; i < 6; i++) smoother.push('NONE', 0.99)
assert.equal(smoother.getStablePrediction(), null)

const commit = new LetterCommitController(700)
commit.update(100, 1, 'C')
assert.ok(commit.update(500, 1, 'C').holdProgress > 0)
assert.equal(commit.update(600, 1, null).holdProgress, 0)

console.log('All frontend lettersConfig + NONE smoother/commit checks passed.')
