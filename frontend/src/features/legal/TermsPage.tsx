import { Chip } from '../../components/ui'

export function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-8 py-4 text-[var(--ink)]">
      <header className="space-y-3 border-b border-[var(--line)] pb-6">
        <Chip>Terms</Chip>
        <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
          Terms of use
        </h1>
        <p className="text-base text-[var(--ink-2)]">
          SignSetu is an educational and assistive prototype for Indian Sign Language recognition in the browser.
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-semibold">1. Assistive prototype, not a certified interpreter</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Recognition accuracy varies across lighting, camera angle, background contrast, and signing style. SignSetu is not a substitute for a qualified human ISL interpreter and must not be relied upon for medical, legal, financial, emergency, or safety-critical communication.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-semibold">2. Open-source licence and warranty</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Unless specified otherwise for third-party dependencies or external datasets, the software is provided as-is under the MIT License without warranty of any kind, express or implied. External reference datasets used during model research keep their own source terms.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-semibold">3. Contributed landmark recordings</h2>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          If you export CSV recordings from the Collect page or configure your own backend server, you control where those numeric landmark files are stored and how they are shared.
        </p>
      </section>

      <footer className="border-t border-[var(--line)] pt-5 text-xs text-[var(--muted)]">
        Maintained by [Team or Organization Name].
      </footer>
    </article>
  )
}
