import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BarChart3 } from 'lucide-react'
import { Badge, EmptyState, GlassCard } from '../../components/ui'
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

  return (
    <section className="space-y-6 border-t border-white/[0.08] pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-neutral-100">
            Word sequence evaluation
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            Architecture: {metrics.selected_model.toUpperCase()} · Input shape:{' '}
            {metrics.input_shape[0]} x {metrics.input_shape[1]}
          </p>
        </div>
        <Badge tone={metrics.has_held_out_test ? 'success' : 'warning'}>
          {metrics.has_held_out_test ? 'Held-out test' : 'Validation only'}
        </Badge>
      </div>

      {(metrics.is_optimistic || !metrics.has_held_out_test) && (
        <div role="status" className="rounded-xl border border-amber-300/20 bg-amber-400/[0.07] px-4 py-3 text-sm text-amber-100">
          <strong className="font-semibold">Optimistic word metrics:</strong> No
          held-out <code>test*</code> session was found in{' '}
          <code>own_sequences.csv</code>. Record a dedicated test session for
          unbiased evaluation.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4 space-y-1">
          <p className="text-xs text-neutral-400">
            {metrics.has_held_out_test ? 'Held-out Accuracy' : 'Validation Accuracy (Optimistic)'}
          </p>
          <p className="text-2xl font-bold font-mono text-violet-300">
            {(displayAcc * 100).toFixed(2)}%
          </p>
          <p className="text-[11px] text-neutral-400">
            {metrics.test_sessions?.length
              ? `Sessions: ${metrics.test_sessions.join(', ')}`
              : metrics.evaluation_status}
          </p>
        </GlassCard>

        <GlassCard className="p-4 space-y-1">
          <p className="text-xs text-neutral-400">Model Comparison</p>
          <p className="text-sm font-mono text-neutral-200 mt-1">
            1D-CNN:{' '}
            {metrics.models?.conv1d
              ? `${(metrics.models.conv1d.accuracy * 100).toFixed(1)}%`
              : '--'}
          </p>
          <p className="text-sm font-mono text-neutral-400">
            GRU:{' '}
            {metrics.models?.gru
              ? `${(metrics.models.gru.accuracy * 100).toFixed(1)}%`
              : '--'}
          </p>
        </GlassCard>

        <GlassCard className="p-4 space-y-1">
          <p className="text-xs text-neutral-400">Takes (Train / Test)</p>
          <p className="text-2xl font-bold font-mono text-neutral-100">
            {metrics.train_takes} / {metrics.test_takes}
          </p>
          <p className="text-[11px] text-neutral-500">
            {metrics.train_takes_augmented
              ? `${metrics.train_takes_augmented} augmented training takes`
              : `${metrics.classes.length} word classes`}
          </p>
        </GlassCard>

        <GlassCard className="p-4 space-y-1">
          <p className="text-xs text-neutral-400">Confidence (Correct / Wrong)</p>
          <p className="text-lg font-bold font-mono text-neutral-100 mt-1">
            {metrics.mean_confidence_correct !== undefined
              ? `${(metrics.mean_confidence_correct * 100).toFixed(1)}%`
              : '--'}{' '}
            /{' '}
            {metrics.mean_confidence_wrong !== undefined
              ? `${(metrics.mean_confidence_wrong * 100).toFixed(1)}%`
              : '--'}
          </p>
        </GlassCard>
      </div>

      <GlassCard className="space-y-4 p-5">
        <div>
          <h3 className="text-sm font-medium text-neutral-200">
            Per-Word F1 Score
          </h3>
          <p className="text-xs text-neutral-400">
            Sorted ascending with 0.75 reference line
          </p>
        </div>
        {f1Data.length > 0 ? <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={f1Data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
              <XAxis dataKey="word" tick={{ fill: '#d4d4d4', fontSize: 11 }} />
              <YAxis domain={[0, 1]} tick={{ fill: '#737373', fontSize: 11 }} width={36} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#171717',
                  borderColor: '#404040',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
              />
              <ReferenceLine y={0.75} stroke="#f59e0b" strokeDasharray="4 4" />
              <Bar dataKey="f1" radius={[4, 4, 0, 0]}>
                {f1Data.map((entry) => (
                  <Cell
                    key={entry.word}
                    fill={entry.f1 < 0.75 ? '#a78bfa' : '#7c3aed'}
                    fillOpacity={entry.f1 < 0.75 ? 0.65 : 1}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div> : (
          <EmptyState
            icon={<BarChart3 size={22} />}
            title="Word-class metrics unavailable"
            description="Per-word F1 scores will appear when sequence evaluation metrics include class-level results."
          />
        )}
      </GlassCard>

      <GlassCard className="space-y-4 p-5">
        <div>
          <h3 className="text-sm font-medium text-neutral-200">
            Words Confusion Matrix
          </h3>
        </div>
        <ConfusionMatrixGrid
          classes={metrics.classes}
          matrix={metrics.confusion_matrix ?? []}
        />
      </GlassCard>

      {metrics.top_confused_pairs && metrics.top_confused_pairs.length > 0 && (
        <GlassCard className="space-y-3 p-5">
          <h3 className="text-sm font-medium text-neutral-200">
            Top Confused Word Pairs
          </h3>
          <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm text-left">
            <thead>
              <tr className="border-b border-neutral-800 text-xs text-neutral-400 uppercase">
                <th className="py-2 pr-4">True</th>
                <th className="py-2 pr-4">Predicted</th>
                <th className="py-2 text-right">Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70">
              {metrics.top_confused_pairs.map((p, idx) => (
                <tr key={`${p.true}-${p.predicted}-${idx}`}>
                  <td className="py-2 pr-4 font-mono text-neutral-200">{p.true}</td>
                  <td className="py-2 pr-4 font-mono text-violet-300">{p.predicted}</td>
                  <td className="py-2 text-right font-mono text-neutral-300">{p.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </GlassCard>
      )}
    </section>
  )
}
