import { DEV_TOOLS, ENABLE_WORDS } from '../../../config/flags'
import { DEFAULT_SETTINGS, type AppSettings } from '../../../lib/settings'
import { Button, Modal, Slider, Toggle } from '../../../components/ui'

const VOICE_LANG_OPTIONS = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'hi-IN', label: 'Hindi (India)' },
]

interface SettingsDrawerProps {
  open: boolean
  settings: AppSettings
  onChange: (next: AppSettings) => void
  onClose: () => void
}

export function SettingsDrawer({
  open,
  settings,
  onChange,
  onClose,
}: SettingsDrawerProps) {
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value })
  }

  return (
    <Modal open={open} onClose={onClose} title="Recognition settings" side>
      <div className="space-y-6">
        <section className="space-y-5">
          <div>
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
              Recognition
            </h3>
            <div className="mt-4 space-y-5">
              <Slider
                label="Letter confidence threshold"
                min={0.5}
                max={0.95}
                step={0.05}
                value={settings.letterConfidenceThreshold}
                onChange={(value) => update('letterConfidenceThreshold', value)}
              />
              <Slider
                label="Letter hold time"
                min={300}
                max={1500}
                step={100}
                value={settings.letterHoldMs}
                formatValue={(value) => `${value} ms`}
                onChange={(value) => update('letterHoldMs', value)}
              />
              {ENABLE_WORDS && (
                <Slider
                  label="Word confidence threshold"
                  min={0.5}
                  max={0.95}
                  step={0.05}
                  value={settings.wordConfidenceThreshold}
                  onChange={(value) => update('wordConfidenceThreshold', value)}
                />
              )}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-5">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
              Display and audio
            </h3>
            <div className="mt-4 space-y-4">
              {(
                [
                  ['Mirror webcam view', 'mirrorView'],
                  ['Show hand landmarks', 'showLandmarks'],
                  ['Enable speech synthesis', 'voiceEnabled'],
                  ...(DEV_TOOLS
                    ? ([['Show debug metrics', 'showDebug']] as const)
                    : []),
                ] as const
              ).map(([label, key]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 text-sm text-[var(--ink)]"
                >
                  <span>{label}</span>
                  <Toggle
                    label={label}
                    checked={settings[key]}
                    onChange={(value) => update(key, value)}
                  />
                </div>
              ))}

              <label
                htmlFor="setting-voice-lang"
                className="block space-y-2 pt-1 text-sm text-[var(--ink)]"
              >
                <span>Speech voice language</span>
                <select
                  id="setting-voice-lang"
                  value={settings.voiceLang}
                  onChange={(event) => update('voiceLang', event.target.value)}
                  className="w-full rounded-[var(--radius-input)] border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2 text-sm text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  {VOICE_LANG_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </section>

        <Button
          variant="secondary"
          className="w-full"
          onClick={() => onChange({ ...DEFAULT_SETTINGS })}
        >
          Reset defaults
        </Button>
      </div>
    </Modal>
  )
}
