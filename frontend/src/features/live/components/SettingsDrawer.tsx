import { DEFAULT_SETTINGS, type AppSettings } from '../../../lib/settings'
import { Button, Slider, Toggle } from '../../../components/ui'
import { Modal } from '../../../components/ui'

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
            <h3 className="text-xs font-semibold uppercase tracking-[0.15em] text-neutral-500">Recognition</h3>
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
              <Slider
                label="Word confidence threshold"
                min={0.5}
                max={0.95}
                step={0.05}
                value={settings.wordConfidenceThreshold}
                onChange={(value) => update('wordConfidenceThreshold', value)}
              />
            </div>
          </div>

          <div className="border-t border-white/[0.07] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.15em] text-neutral-500">Display & access</h3>
            <div className="mt-4 space-y-4">
              {([
                ['Mirror webcam view', 'mirrorView'],
                ['Show hand landmarks', 'showLandmarks'],
                ['Enable speech synthesis', 'voiceEnabled'],
                ['Show debug metrics', 'showDebug'],
              ] as const).map(([label, key]) => (
                <div key={key} className="flex items-center justify-between gap-4 text-sm text-neutral-200">
                  <span>{label}</span>
                  <Toggle
                    label={label}
                    checked={settings[key]}
                    onChange={(value) => update(key, value)}
                  />
                </div>
              ))}

              <label htmlFor="setting-voice-lang" className="block space-y-2 pt-1 text-sm text-neutral-200">
                <span>Speech voice language</span>
                <select
                  id="setting-voice-lang"
                  value={settings.voiceLang}
                  onChange={(event) => update('voiceLang', event.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  {VOICE_LANG_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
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
          Reset to defaults
        </Button>
      </div>
    </Modal>
  )
}
