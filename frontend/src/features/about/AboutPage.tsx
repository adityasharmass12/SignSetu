import { Logo, Panel } from '../../components/ui'

export function AboutPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-10 py-4 text-[var(--ink)]">
      <header className="space-y-6 border-b border-[var(--line)] pb-8">
        <Logo variant="logo" size="lg" clearSpace />
        <div className="space-y-3">
          <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
            About SignSetu
          </h1>
          <p className="text-base leading-relaxed text-[var(--ink-2)]">
            Setu means bridge. The five hangers of the mark represent the five fingers of a signing hand. SignSetu recognizes static Indian Sign Language letters from a webcam in real time and turns steady signs into readable text and optional speech.
          </p>
        </div>
      </header>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">How to use it</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Keep one or both hands in clear view about 50 cm from the camera in even lighting against an uncluttered background. Hold a letter sign steady until the progress ring fills to add it to the output bar.
        </p>
      </section>

      <Panel surface="raised" className="space-y-3 p-6">
        <h2 className="font-display text-xl font-semibold">What it supports and limits</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--ink-2)]">
          <li>
            Recognizes static Indian Sign Language letters (<code className="font-mono text-xs text-[var(--ink)]">A</code> to <code className="font-mono text-xs text-[var(--ink)]">Z</code>) and a resting <code className="font-mono text-xs text-[var(--ink)]">No sign</code> state. Dynamic motion signs and words are not enabled in this release.
          </li>
          <li>
            Recognition accuracy depends on lighting, camera clarity, hand framing, and overlapping fingers.
          </li>
          <li>
            SignSetu is an assistive prototype and is not a replacement for a qualified human interpreter.
          </li>
        </ul>
      </Panel>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-semibold">Privacy</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Video stays in the browser; webcam frames are processed locally on your device and never uploaded.
        </p>
      </section>

      <footer className="border-t border-[var(--line)] pt-5 text-xs leading-relaxed text-[var(--muted)]">
        Credits: Powered by MediaPipe HandLandmarker and ONNX Runtime Web, with reference datasets from public Indian Sign Language image collections (including the Indian Sign Language dataset by Prathum Arikeri) and local SignSetu reference recordings.
      </footer>
    </article>
  )
}
