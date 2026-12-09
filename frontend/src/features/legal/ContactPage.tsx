import { Chip, Panel } from '../../components/ui'

export function ContactPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-8 py-4 text-[var(--ink)]">
      <header className="space-y-3 border-b border-[var(--line)] pb-6">
        <Chip>Contact</Chip>
        <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
          Get in touch
        </h1>
        <p className="text-base text-[var(--ink-2)]">
          Feedback from deaf and hard-of-hearing signers, teachers, and judges helps improve recognition quality and sign coverage.
        </p>
      </header>

      <Panel surface="raised" className="space-y-4 p-6">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Maintainer</dt>
            <dd className="mt-1 text-sm font-medium text-[var(--ink)]">[Maintainer Name]</dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Team</dt>
            <dd className="mt-1 text-sm font-medium text-[var(--ink)]">[Team or Project Group Name]</dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Email</dt>
            <dd className="mt-1 font-mono text-sm text-[var(--ink)]">[contact@signsetu.example]</dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Source repository</dt>
            <dd className="mt-1 font-mono text-sm text-[var(--ink)]">[https://github.com/org/signsetu]</dd>
          </div>
        </dl>
      </Panel>

      <p className="text-xs text-[var(--muted)]">
        Replace the bracketed placeholder entries above before public release.
      </p>
    </article>
  )
}
