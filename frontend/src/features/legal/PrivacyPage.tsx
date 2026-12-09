import { Chip, Panel } from '../../components/ui'

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-10 py-4 text-[var(--ink)]">
      <header className="space-y-3 border-b border-[var(--line)] pb-6">
        <Chip>Privacy</Chip>
        <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
          What stays in your browser and what gets stored
        </h1>
        <p className="text-base text-[var(--ink-2)]">
          This page reflects exactly what the SignSetu frontend and optional backend code do today.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">1. Camera frames never leave your device</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Live recognition and data collection read your camera using <code className="font-mono text-xs">navigator.mediaDevices.getUserMedia</code> and run MediaPipe HandLandmarker WebAssembly and ONNX Runtime Web directly inside your browser tab. Raw video frames, images, and audio are never recorded, saved, or uploaded by this app.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">2. Live recognition and speech output</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          On the Live page, hand landmark arrays, prediction candidates, confidence charts, and your typed or signed output transcript remain in memory inside the browser tab. Pressing the Speak button passes the text string to your browser and operating system&apos;s built-in <code className="font-mono text-xs">window.speechSynthesis</code> interface. Live recognition does not automatically upload camera landmarks or transcripts to any server.
        </p>
      </section>

      <Panel surface="raised" className="space-y-4 p-6">
        <h2 className="font-display text-xl font-semibold">3. Local browser storage keys</h2>
        <p className="text-sm text-[var(--ink-2)]">
          The app writes small local preferences and unsaved collection buffers in standard browser storage:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--ink-2)]">
          <li>
            <code className="font-mono text-xs text-[var(--ink)]">localStorage</code>: <code className="font-mono text-xs">signsetu_settings_v1</code> (thresholds, hold duration, mirror toggle, voice settings, landmark visibility, debug toggle), <code className="font-mono text-xs">signsetu_onboarding_dismissed_v1</code>, and <code className="font-mono text-xs">signsetu.assetsCached.v1</code>.
          </li>
          <li>
            <code className="font-mono text-xs text-[var(--ink)]">sessionStorage</code> (cleared when the tab session ends): <code className="font-mono text-xs">signsetu_collect_samples_v1</code>, <code className="font-mono text-xs">signsetu_collect_session_v1</code>, <code className="font-mono text-xs">signsetu_word_takes_v1</code>, and <code className="font-mono text-xs">signsetu_word_session_v1</code>.
          </li>
        </ul>
      </Panel>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">4. What the Collect page extracts and exports</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          When you record samples on the Collect page, the browser extracts only numeric normalized hand-geometry arrays (<code className="font-mono text-xs">131</code> floats per static letter sample or <code className="font-mono text-xs">30 x 135</code> floats per dynamic word take) paired with the selected label or word, session name string, and detected hand or frame count. You can download these numbers locally as CSV files with no server involved.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">5. Optional Django backend storage</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          If a backend API URL is configured via <code className="font-mono text-xs">VITE_API_URL</code> (or <code className="font-mono text-xs">http://localhost:8000</code> during local development), the app checks <code className="font-mono text-xs">GET /api/health/</code>. The Collect page can upload collected numeric letter vectors (in batches of 50 or on flush) to <code className="font-mono text-xs">POST /api/samples/</code> and word takes when you click Send to backend to <code className="font-mono text-xs">POST /api/sequences/</code>. The Dashboard can read aggregate statistics from <code className="font-mono text-xs">GET /api/stats/</code>.
        </p>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          On the backend server, the Django database models (<code className="font-mono text-xs">Session</code>, <code className="font-mono text-xs">Prediction</code>, <code className="font-mono text-xs">Feedback</code>, <code className="font-mono text-xs">Sample</code>, and <code className="font-mono text-xs">SequenceSample</code>) store only generated UUIDs, labels, numeric confidence scores, timestamps, and normalized numeric feature arrays. No user accounts, emails, IP analytics trackers, or camera images exist in those models. In production (<code className="font-mono text-xs">DEBUG=False</code>), write and CSV export routes reject requests unless valid <code className="font-mono text-xs">WRITE_TOKEN</code> or <code className="font-mono text-xs">EXPORT_TOKEN</code> headers are provided.
        </p>
      </section>

      <footer className="border-t border-[var(--line)] pt-5 text-xs text-[var(--muted)]">
        Privacy questions: [privacy@signsetu.example]
      </footer>
    </article>
  )
}
