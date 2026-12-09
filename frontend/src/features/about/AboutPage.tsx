import { useEffect, useState } from 'react'
import { Chip, Logo, Panel } from '../../components/ui'
import { loadStats, type MetricsData } from '../../lib/statsApi'

const DATASET_ROWS = [
  {
    name: 'Base static dataset (base)',
    source: 'Public ISL image dataset (702 static 128x128 JPGs, 23 classes)',
    licence: 'TODO (Source and licence)',
    classes: '19 letters (A-Z excluding H, J, Y and excluded C, I, O, U)',
    used: '478 detected / 323 kept after letters.json and exclusions',
  },
  {
    name: 'Indian Sign Language (ISL) (kaggle_prathum)',
    source: 'Prathum Arikeri (kaggle.com/datasets/prathumarikeri/indian-sign-language-isl)',
    licence: 'TODO (Verify Kaggle dataset licence)',
    classes: '26 letters (A-Z; digits 1-9 skipped; exact 128x128 capped at 400/class)',
    used: '10,400 sampled / 10,057 kept after filter (stored outside git)',
  },
  {
    name: 'Own webcam letters (own)',
    source: 'Recorded in Collect page (train_s1 session)',
    licence: 'Project data',
    classes: '27 classes (A-Z plus NONE)',
    used: '3,424 usable samples (0 held-out val_* or test_* sessions yet)',
  },
  {
    name: 'Own webcam words (own_sequences)',
    source: 'Collect page Words tab',
    licence: 'Project data',
    classes: '9 configurable word labels (including idle)',
    used: '0 takes recorded yet',
  },
] as const

export function AboutPage() {
  const [metrics, setMetrics] = useState<MetricsData | null>(null)

  useEffect(() => {
    let active = true
    loadStats()
      .then((res) => {
        if (active && res.status === 'ok' && res.source === 'static') {
          setMetrics(res.data)
        }
      })
      .catch(() => {
        // Fallback displays static report summary below
      })
    return () => {
      active = false
    }
  }, [])

  const acc = metrics?.own_metrics?.accuracy ?? metrics?.models?.keras_mlp?.accuracy ?? 0.9735
  const macroF1Values = metrics ? Object.values(metrics.per_class).map((m) => m.f1) : []
  const macroF1 = macroF1Values.length
    ? macroF1Values.reduce((sum, val) => sum + val, 0) / macroF1Values.length
    : 0.9727
  const testSamples = metrics?.own_metrics?.test_samples ?? metrics?.test_samples ?? 528
  const classCount = metrics?.classes?.length ?? 27
  const splitLabel =
    metrics?.evaluation_status ??
    'same-session contiguous split, optimistic, not a real held-out test'

  return (
    <article className="mx-auto max-w-4xl space-y-12 py-4 text-[var(--ink)]">
      <header className="space-y-6 border-b border-[var(--line)] pb-8">
        <Logo variant="logo" size="lg" clearSpace />
        <div className="space-y-3">
          <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
            About SignSetu
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-[var(--ink-2)]">
            Setu means bridge. The five vertical hangers of the bridge mark stand for the five fingers of a signing hand, connecting Indian Sign Language hand gestures directly to readable text and speech in the browser.
          </p>
        </div>
      </header>

      {/* Honest evaluation summary */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-2xl font-semibold">Honest model evaluation</h2>
          <Chip tone="accent">Not yet held-out across sessions</Chip>
        </div>
        <Panel surface="raised" className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
                Letters MLP accuracy
              </p>
              <p className="font-mono mt-1 text-3xl font-semibold tabular-nums text-[var(--accent)]">
                {(acc * 100).toFixed(2)}%
              </p>
              <p className="mt-1 text-xs text-[var(--ink-2)]">
                {splitLabel}
              </p>
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
                Macro F1
              </p>
              <p className="font-mono mt-1 text-3xl font-semibold tabular-nums text-[var(--ink)]">
                {macroF1.toFixed(4)}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-2)]">
                {classCount} classes (A-Z + NONE), {testSamples} test samples from end of train_s1
              </p>
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
                Words sequence model
              </p>
              <p className="font-mono mt-1 text-3xl font-semibold tabular-nums text-[var(--muted)]">
                Pending
              </p>
              <p className="mt-1 text-xs text-[var(--ink-2)]">
                Words mode is coming soon; sequence model has not been trained yet.
              </p>
            </div>
          </div>
          <p className="border-t border-[var(--line)] pt-4 text-sm leading-relaxed text-[var(--ink-2)]">
            These numbers come strictly from <code className="font-mono text-xs">ml/reports/metrics.json</code> using a same-session contiguous split (70% train / 15% val / 15% test from <code className="font-mono text-xs">train_s1</code>). Because contiguous webcam frames share lighting and framing, true cross-session held-out webcam accuracy remains unmeasured until separate <code className="font-mono text-xs">val_s1</code> and <code className="font-mono text-xs">test_*</code> sessions are recorded.
          </p>
        </Panel>
      </section>

      {/* Dataset sources table */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold">Dataset sources</h2>
        <div className="overflow-x-auto border border-[var(--line)] bg-[var(--paper)]">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[var(--paper-2)] font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
                <th scope="col" className="px-4 py-3">Dataset</th>
                <th scope="col" className="px-4 py-3">Source</th>
                <th scope="col" className="px-4 py-3">Licence</th>
                <th scope="col" className="px-4 py-3">Coverage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {DATASET_ROWS.map((row) => (
                <tr key={row.name}>
                  <th scope="row" className="px-4 py-3 align-top font-medium text-[var(--ink)]">
                    {row.name}
                  </th>
                  <td className="px-4 py-3 align-top text-[var(--ink-2)]">{row.source}</td>
                  <td className="px-4 py-3 align-top font-mono text-xs text-[var(--accent)]">
                    {row.licence}
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-[var(--ink-2)]">
                    <span className="block font-medium text-[var(--ink)]">{row.classes}</span>
                    <span className="mt-1 block">{row.used}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Team placeholders */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold">Team</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { role: 'Project Lead and ML Training', name: '[Member 1 Name]' },
            { role: 'Browser Tracking and Frontend UI', name: '[Member 2 Name]' },
            { role: 'ISL Review and Accessibility Testing', name: '[Member 3 Name]' },
          ].map((member) => (
            <Panel key={member.role} surface="paper" className="space-y-1 p-5">
              <p className="font-mono text-xs text-[var(--muted)]">{member.role}</p>
              <p className="font-display text-lg font-semibold text-[var(--ink)]">{member.name}</p>
            </Panel>
          ))}
        </div>
      </section>
    </article>
  )
}
