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

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS }
    return {
      letterConfidenceThreshold:
        typeof parsed.letterConfidenceThreshold === 'number'
          ? Math.min(0.95, Math.max(0.5, parsed.letterConfidenceThreshold))
          : DEFAULT_SETTINGS.letterConfidenceThreshold,
      letterHoldMs:
        typeof parsed.letterHoldMs === 'number'
          ? Math.min(1500, Math.max(300, parsed.letterHoldMs))
          : DEFAULT_SETTINGS.letterHoldMs,
      wordConfidenceThreshold:
        typeof parsed.wordConfidenceThreshold === 'number'
          ? Math.min(0.95, Math.max(0.5, parsed.wordConfidenceThreshold))
          : DEFAULT_SETTINGS.wordConfidenceThreshold,
      mirrorView:
        typeof parsed.mirrorView === 'boolean'
          ? parsed.mirrorView
          : DEFAULT_SETTINGS.mirrorView,
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_SETTINGS.voiceEnabled,
      voiceLang:
        typeof parsed.voiceLang === 'string' && parsed.voiceLang.trim()
          ? parsed.voiceLang
          : DEFAULT_SETTINGS.voiceLang,
      showLandmarks:
        typeof parsed.showLandmarks === 'boolean'
          ? parsed.showLandmarks
          : DEFAULT_SETTINGS.showLandmarks,
      showDebug:
        typeof parsed.showDebug === 'boolean'
          ? parsed.showDebug
          : DEFAULT_SETTINGS.showDebug,
    }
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
