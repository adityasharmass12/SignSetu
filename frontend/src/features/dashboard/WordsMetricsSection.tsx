import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ArrowRight, ChartBar } from '@phosphor-icons/react'
import { Chip, EmptyState } from '../../components/ui'
import {
  COLOR_TOKENS,
  FONT_STACKS,
  OVERLAY_SHADOW,
  RADIUS_SCALE,
} from '../../design/tokens'
import type { SequenceMetricsData } from '../../lib/statsApi'
import { ConfusionMatrixGrid } from './ConfusionMatrixGrid'

interface WordsMetricsSectionProps {
  metrics: SequenceMetricsData
}

export function WordsMetricsSection({ metrics }: WordsMetricsSectionProps) {
  const f1Data = useMemo(
    () =>
      Object.entries(metrics.per_class)
        .map(([word, m]) => ({
          word,
          f1: Number(m.f1.toFixed(4)),
          precision: Number(m.precision.toFixed(4)),
          recall: Number(m.recall.toFixed(4)),
          support: m.support,
        }))
        .sort((a, b) => a.f1 - b.f1 || a.word.localeCompare(b.word)),
    [metrics.per_class]
  )

  const displayAcc =
    metrics.has_held_out_test && metrics.held_out_accuracy !== null
      ? metrics.held_out_accuracy
      : metrics.accuracy

  const chartHeight = Math.max(280, f1Data.length * 30 + 48)

  return (
    <section
      aria-label="Word sequence evaluation"
      className="space-y-8 border-t border-[var(--ink)] pt-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--muted)]">
            Sequence pipeline
          </p>
          <h2 className="font-display mt-1 text-2xl font-semibold tracking-[-0.025em] text-[var(--ink)]">
            Word sequence evaluation
          </h2>
          <p className="mt-1 font-mono text-xs text-[var(--muted)] tabular-nums">
            Architecture: {metrics.selected_model.toUpperCase()} | Input shape:{' '}
            {metrics.input_shape[0]} x {metrics.input_shape[1]}
          </p>
        </div>
        <Chip tone={metrics.has_held_out_test ? 'ok' : 'accent'}>
          {metrics.has_held_out_test ? 'Held-out test' : 'Validation only'}
        </Chip>
      </div>

      {(metrics.is_optimistic || !metrics.has_held_out_test) && (
        <div
          role="status"
          className="border-y border-[var(--accent)] bg-[var(--paper-2)] px-4 py-3 text-sm text-[var(--ink)]"
        >
          <strong className="font-semibold">Optimistic word metrics:</strong> No
          held-out <code className="font-mono text-xs">test*</code> session was found in{' '}
          <code className="font-mono text-xs">own_sequences.csv</code>. Record a dedicated test
          session for unbiased evaluation.
        </div>
      )}

      <div className="grid grid-cols-1 border-y border-[var(--line)] divide-y divide-[var(--line)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="py-4 sm:pr-5">
          <p className="text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
            {metrics.has_held_out_test
              ? 'Held-out accuracy'
              : 'Validation accuracy (optimistic)'}
          </p>
          <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[var(--accent)]">
            {(displayAcc * 100).toFixed(2)}%
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">
            {metrics.test_sessions?.length
              ? `Sessions: ${metrics.test_sessions.join(', ')}`
              : metrics.evaluation_status}
          </p>
        </div>

        <div className="py-4 sm:px-5">
          <p className="text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
            Model comparison ({metrics.has_held_out_test ? 'held-out test' : 'validation split'})
          </p>
          <p className="mt-2 font-mono text-sm tabular-nums text-[var(--ink)]">
            1D-CNN:{' '}
            {metrics.models?.conv1d
              ? `${(metrics.models.conv1d.accuracy * 100).toFixed(1)}%`
              : '--'}
          </p>
          <p className="font-mono text-sm tabular-nums text-[var(--muted)]">
            GRU:{' '}
            {metrics.models?.gru
              ? `${(metrics.models.gru.accuracy * 100).toFixed(1)}%`
              : '--'}
          </p>
        </div>

        <div className="py-4 sm:px-5">
          <p className="text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
            Takes (Train / Test)
          </p>
          <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[var(--ink)]">
            {metrics.train_takes} / {metrics.test_takes}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {metrics.train_takes_augmented
              ? `${metrics.train_takes_augmented} augmented training takes`
              : `${metrics.classes.length} word classes`}
          </p>
        </div>

        <div className="py-4 lg:pl-5">
          <p className="text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
            Confidence (Correct / Wrong)
          </p>
          <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[var(--ink)]">
            {metrics.mean_confidence_correct !== undefined
              ? `${(metrics.mean_confidence_correct * 100).toFixed(1)}%`
              : '--'}{' '}
            /{' '}
            {metrics.mean_confidence_wrong !== undefined
              ? `${(metrics.mean_confidence_wrong * 100).toFixed(1)}%`
              : '--'}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
            Per-word F1 score
          </h3>
          <p className="text-xs text-[var(--muted)]">
            Sorted ascending with a 0.75 reference line
          </p>
        </div>
        {f1Data.length > 0 ? (
          <div
            className="w-full border border-[var(--line)] bg-[var(--paper)] p-4"
            style={{ height: `${chartHeight}px` }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={f1Data}
                margin={{ top: 12, right: 24, left: 8, bottom: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={COLOR_TOKENS.line}
                  horizontal={false}
                  vertical
                />
                <XAxis
                  type="number"
                  domain={[0, 1]}
                  tick={{
                    fill: COLOR_TOKENS.muted,
                    fontSize: 11,
                    fontFamily: FONT_STACKS.mono,
                  }}
                  stroke={COLOR_TOKENS.line}
                />
                <YAxis
                  type="category"
                  dataKey="word"
                  width={92}
                  tick={{
                    fill: COLOR_TOKENS.ink,
                    fontSize: 11,
                    fontFamily: FONT_STACKS.mono,
                  }}
                  stroke={COLOR_TOKENS.line}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(23, 20, 15, 0.06)' }}
                  contentStyle={{
                    backgroundColor: COLOR_TOKENS.paper,
                    border: `1px solid ${COLOR_TOKENS.line}`,
                    borderRadius: RADIUS_SCALE.button,
                    boxShadow: OVERLAY_SHADOW,
                    color: COLOR_TOKENS.ink,
                    fontSize: '12px',
                    fontFamily: FONT_STACKS.mono,
                  }}
                  itemStyle={{ color: COLOR_TOKENS.ink }}
                  labelStyle={{ color: COLOR_TOKENS.ink, fontWeight: 600 }}
                  formatter={(value, _name, item) => {
                    const row = item?.payload as (typeof f1Data)[number] | undefined
                    const v = typeof value === 'number' ? value.toFixed(3) : value
                    return [
                      `${v} (P: ${row?.precision.toFixed(2)}, R: ${row?.recall.toFixed(2)}, n=${row?.support})`,
                      'F1',
                    ]
                  }}
                />
                <ReferenceLine
                  x={0.75}
                  stroke={COLOR_TOKENS.ink}
                  strokeDasharray="4 4"
                />
                <Bar
                  dataKey="f1"
                  fill={COLOR_TOKENS.accent}
                  radius={[0, 2, 2, 0]}
                  barSize={16}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState
            icon={<ChartBar size={22} weight="regular" />}
            title="Word-class metrics unavailable"
            description="Per-word F1 scores will appear when sequence evaluation metrics include class-level results."
          />
        )}
      </div>

      <div className="space-y-3">
        <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
          Words confusion matrix
        </h3>
        <ConfusionMatrixGrid
          classes={metrics.classes}
          matrix={metrics.confusion_matrix ?? []}
        />
      </div>

      {metrics.top_confused_pairs && metrics.top_confused_pairs.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
            Top confused word pairs
          </h3>
          <ol className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {metrics.top_confused_pairs.map((p, idx) => (
              <li
                key={`${p.true}-${p.predicted}-${idx}`}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
              >
                <span className="inline-flex items-center gap-2 font-mono">
                  <span className="font-semibold text-[var(--ink)]">{p.true}</span>
                  <ArrowRight
                    size={14}
                    weight="regular"
                    className="text-[var(--muted)]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[var(--accent)]">
                    {p.predicted}
                  </span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--ink-2)]">
                  {p.count} {p.count === 1 ? 'sample' : 'samples'}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}
