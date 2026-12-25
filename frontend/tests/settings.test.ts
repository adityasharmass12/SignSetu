import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, parseSettingsJson } from '../src/lib/settings.ts'

const EXPECTED_KEYS = Object.keys(DEFAULT_SETTINGS).sort()

// 1. Null, empty, and malformed JSON return defaults cleanly
assert.deepEqual(parseSettingsJson(null), DEFAULT_SETTINGS)
assert.deepEqual(parseSettingsJson(''), DEFAULT_SETTINGS)
assert.deepEqual(parseSettingsJson('{not valid json'), DEFAULT_SETTINGS)
assert.deepEqual(parseSettingsJson('[]'), DEFAULT_SETTINGS)
assert.deepEqual(parseSettingsJson('"hello"'), DEFAULT_SETTINGS)
assert.deepEqual(parseSettingsJson('42'), DEFAULT_SETTINGS)

// 2. Wrong field types and non-finite / out-of-range values
const badTypes = parseSettingsJson(
  JSON.stringify({
    letterConfidenceThreshold: '0.9',
    letterHoldMs: null,
    wordConfidenceThreshold: true,
    mirrorView: 'yes',
    voiceEnabled: 1,
    voiceLang: 'javascript:alert(1)',
    showLandmarks: [],
    showDebug: {},
  })
)
assert.deepEqual(badTypes, DEFAULT_SETTINGS)

const clamped = parseSettingsJson(
  JSON.stringify({
    letterConfidenceThreshold: 10,
    letterHoldMs: -50,
    wordConfidenceThreshold: 0.1,
    voiceLang: 'hi-IN',
  })
)
assert.equal(clamped.letterConfidenceThreshold, 0.95)
assert.equal(clamped.letterHoldMs, 300)
assert.equal(clamped.wordConfidenceThreshold, 0.5)
assert.equal(clamped.voiceLang, 'hi-IN')

// Note: JSON.stringify turns NaN/Infinity into null; also test NaN-like invalid numeric type fallback
const nonFinite = parseSettingsJson('{"letterConfidenceThreshold": null, "letterHoldMs": 2000}')
assert.equal(
  nonFinite.letterConfidenceThreshold,
  DEFAULT_SETTINGS.letterConfidenceThreshold
)
assert.equal(nonFinite.letterHoldMs, 1500)

// 3. Unknown keys and prototype pollution payloads are ignored cleanly
const protoPayload =
  '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"prototype":{"polluted3":true},"unknownKey":"evil","mirrorView":false}'
const afterProto = parseSettingsJson(protoPayload)
assert.equal(afterProto.mirrorView, false)
assert.deepEqual(Object.keys(afterProto).sort(), EXPECTED_KEYS)
assert.equal(
  ({} as Record<string, unknown>).polluted,
  undefined,
  'Object.prototype must not be polluted'
)
assert.equal(
  ({} as Record<string, unknown>).polluted2,
  undefined,
  'constructor.prototype must not be polluted'
)
assert.equal(
  ({} as Record<string, unknown>).polluted3,
  undefined,
  'prototype must not be polluted'
)
assert.equal(
  Object.prototype.hasOwnProperty.call(afterProto, 'unknownKey'),
  false
)

// 4. Valid settings round-trip accurately
const valid = parseSettingsJson(
  JSON.stringify({
    letterConfidenceThreshold: 0.85,
    letterHoldMs: 900,
    wordConfidenceThreshold: 0.8,
    mirrorView: false,
    voiceEnabled: false,
    voiceLang: 'en-US',
    showLandmarks: false,
    showDebug: true,
  })
)
assert.deepEqual(valid, {
  letterConfidenceThreshold: 0.85,
  letterHoldMs: 900,
  wordConfidenceThreshold: 0.8,
  mirrorView: false,
  voiceEnabled: false,
  voiceLang: 'en-US',
  showLandmarks: false,
  showDebug: true,
})

console.log('All settings defensive parsing & prototype-pollution tests passed.')
