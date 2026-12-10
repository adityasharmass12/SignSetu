import { Chip, Panel } from '../../components/ui'

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-10 py-4 text-[var(--ink)]">
      <header className="space-y-3 border-b border-[var(--line)] pb-6">
        <Chip>Privacy</Chip>
        <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
          Privacy
        </h1>
        <p className="text-base text-[var(--ink-2)]">
          Camera video stays inside your browser and is never uploaded.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">
          1. In-browser camera processing
        </h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Live recognition accesses your camera through{' '}
          <code className="font-mono text-xs">navigator.mediaDevices.getUserMedia</code>{' '}
          and runs MediaPipe HandLandmarker WebAssembly and ONNX Runtime Web directly inside your browser tab. Raw video frames, images, and audio are never recorded, saved, or uploaded.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">
          2. No backend requests
        </h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          The deployed site does not talk to any backend server. Recognised characters stay only in the current page state. Pressing Speak sends your text to your browser&apos;s local{' '}
          <code className="font-mono text-xs">window.speechSynthesis</code> interface.
        </p>
      </section>

      <Panel surface="raised" className="space-y-3 p-6">
        <h2 className="font-display text-xl font-semibold">
          3. Local preferences
        </h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Nothing is stored except your browser settings in{' '}
          <code className="font-mono text-xs text-[var(--ink)]">localStorage</code>{' '}
          (<code className="font-mono text-xs">signsetu_settings_v1</code>,{' '}
          <code className="font-mono text-xs">signsetu_onboarding_dismissed_v1</code>, and{' '}
          <code className="font-mono text-xs">signsetu.assetsCached.v1</code>).
        </p>
      </Panel>
    </article>
  )
}
