export interface AppSettings {
  letterConfidenceThreshold: number
  letterHoldMs: number
  wordConfidenceThreshold: number
  mirrorView: boolean
  voiceEnabled: boolean
  voiceLang: string
  showLandmarks: boolean
  showDebug: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  letterConfidenceThreshold: 0.8,
  letterHoldMs: 700,
  wordConfidenceThreshold: 0.85,
  mirrorView: true,
  voiceEnabled: true,
  voiceLang: 'en-IN',
  showLandmarks: true,
  showDebug: false,
}

const SETTINGS_KEY = 'signsetu_settings_v1'
const ONBOARDING_KEY = 'signsetu_onboarding_dismissed_v1'

const ALLOWED_VOICE_LANGS = new Set(['en-IN', 'en-US', 'en-GB', 'hi-IN'])
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function clampFiniteNumber(
  rawObj: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (!Object.prototype.hasOwnProperty.call(rawObj, key)) return fallback
  const value = rawObj[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function readBoolean(
  rawObj: Record<string, unknown>,
  key: string,
  fallback: boolean
): boolean {
  if (!Object.prototype.hasOwnProperty.call(rawObj, key)) return fallback
  const value = rawObj[key]
  return typeof value === 'boolean' ? value : fallback
}

export function parseSettingsJson(raw: string | null | undefined): AppSettings {
  if (!raw || typeof raw !== 'string') return { ...DEFAULT_SETTINGS }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_SETTINGS }
    }

    // Copy only allowlisted own properties into a prototype-free dict to ignore
    // unknown keys and prevent __proto__/constructor/prototype tampering.
    const clean = Object.create(null) as Record<string, unknown>
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue
      if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k)) {
        clean[k] = v
      }
    }

    const rawLang = Object.prototype.hasOwnProperty.call(clean, 'voiceLang')
      ? clean.voiceLang
      : undefined
    const voiceLang =
      typeof rawLang === 'string' && ALLOWED_VOICE_LANGS.has(rawLang.trim())
        ? rawLang.trim()
        : DEFAULT_SETTINGS.voiceLang

    return {
      letterConfidenceThreshold: clampFiniteNumber(
        clean,
        'letterConfidenceThreshold',
        0.5,
        0.95,
        DEFAULT_SETTINGS.letterConfidenceThreshold
      ),
      letterHoldMs: clampFiniteNumber(
        clean,
        'letterHoldMs',
        300,
        1500,
        DEFAULT_SETTINGS.letterHoldMs
      ),
      wordConfidenceThreshold: clampFiniteNumber(
        clean,
        'wordConfidenceThreshold',
        0.5,
        0.95,
        DEFAULT_SETTINGS.wordConfidenceThreshold
      ),
      mirrorView: readBoolean(clean, 'mirrorView', DEFAULT_SETTINGS.mirrorView),
      voiceEnabled: readBoolean(
        clean,
        'voiceEnabled',
        DEFAULT_SETTINGS.voiceEnabled
      ),
      voiceLang,
      showLandmarks: readBoolean(
        clean,
        'showLandmarks',
        DEFAULT_SETTINGS.showLandmarks
      ),
      showDebug: readBoolean(clean, 'showDebug', DEFAULT_SETTINGS.showDebug),
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function loadSettings(): AppSettings {
  try {
    return parseSettingsJson(localStorage.getItem(SETTINGS_KEY))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage unavailability
  }
}

export function loadOnboardingDismissed(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveOnboardingDismissed(dismissed: boolean): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, dismissed ? 'true' : 'false')
  } catch {
    // Ignore storage unavailability
  }
}
