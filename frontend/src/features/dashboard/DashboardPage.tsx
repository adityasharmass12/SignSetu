import { useEffect, useMemo, useState } from 'react'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { AlertCircle, ArrowRight, BarChart3, Database } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useNavigate } from 'react-router'
import { ConfusionMatrixGrid } from './ConfusionMatrixGrid'
import { Button, Chip, EmptyState, Modal, Panel } from '../../components/ui'
import { WordsMetricsSection } from './WordsMetricsSection'
import {
  loadFigures,
  loadSequenceMetrics,
  loadStats,
  type FigureItem,
  type MetricsData,
  type SequenceMetricsData,
} from '../../lib/statsApi'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready'
      data: MetricsData
      source: 'api' | 'static'
    }

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading evaluation dashboard" role="status">
      <div className="h-24 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)]" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="h-28 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)]" />
        ))}
      </div>
      <div className="h-80 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)]" />
      <div className="h-80 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)]" />
    </div>
  )
}

function AnimatedMetric({
  value,
  format = (number) => Math.round(number).toLocaleString(),
}: {
  value: number
  format?: (value: number) => string
}) {
  const reducedMotion = useReducedMotion()
  const valueMotion = useMotionValue(reducedMotion ? value : 0)
  const spring = useSpring(valueMotion, { stiffness: 90, damping: 24 })
  const display = useTransform(spring, (number) => format(number))

  useEffect(() => {
    valueMotion.set(value)
  }, [value, valueMotion])

  return <motion.span>{reducedMotion ? format(value) : display}</motion.span>
}

export function DashboardPage() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [seqMetrics, setSeqMetrics] = useState<SequenceMetricsData | null>(null)
  const [figures, setFigures] = useState<FigureItem[]>([])
  const [figuresLoading, setFiguresLoading] = useState<boolean>(true)
  const [activeFigure, setActiveFigure] = useState<FigureItem | null>(null)
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    let mounted = true

    loadStats().then((res) => {
      if (!mounted) return
      if (res.status === 'ok') {
        setState({
          kind: 'ready',
          data: res.data,
          source: res.source,
        })
      } else if (res.status === 'missing') {
        setState({ kind: 'missing' })
      } else {
        setState({ kind: 'error', message: res.message })
      }
    })

    loadFigures().then((items) => {
      if (!mounted) return
      setFigures(items)
      setFiguresLoading(false)
    })

    loadSequenceMetrics().then((res) => {
      if (!mounted) return
      if (res.status === 'ok') {
        setSeqMetrics(res.data)
      }
    })

    return () => {
      mounted = false
    }
  }, [])

  const f1ChartData = useMemo(() => {
    if (state.kind !== 'ready') return []
    if (state.source === 'api') return []
    return Object.entries(state.data.per_class)
      .map(([label, m]) => ({
        label,
        f1: Number(m.f1.toFixed(4)),
        precision: Number(m.precision.toFixed(4)),
        recall: Number(m.recall.toFixed(4)),
        support: m.support,
      }))
      .sort((a, b) => a.f1 - b.f1 || a.label.localeCompare(b.label))
  }, [state])

  const sampleChartData = useMemo(() => {
    if (state.kind !== 'ready') return []
    const spc = state.data.samples_per_class
    const classes = state.data.classes ?? Object.keys(state.data.per_class).sort()
    if (!spc) {
      return classes.map((lbl) => ({
        label: lbl,
        publicCount: state.data.per_class[lbl]?.support ?? 0,
        ownCount: 0,
      }))
    }
    return classes.map((lbl) => ({
      label: lbl,
      publicCount: spc[lbl]?.public ?? 0,
      ownCount: spc[lbl]?.own ?? 0,
    }))
  }, [state])

  if (state.kind === 'loading') {
    return <DashboardSkeleton />
  }

  if (state.kind === 'missing') {
    return (
      <Panel className="p-3 sm:p-8">
        <EmptyState
          icon={<Database size={22} />}
          title="Evaluation metrics not found"
          description="Run the ML training script and copy metrics.json to frontend/public/reports/metrics.json to inspect model performance here."
        />
      </Panel>
    )
  }

  if (state.kind === 'error') {
    return (
      <Panel className="p-3 sm:p-8">
        <EmptyState
          icon={<AlertCircle size={22} />}
          title="Metrics could not be loaded"
          description={state.message}
        />
      </Panel>
    )
  }

  const { data, source } = state

  // Backend stats structure
  const totalSessions = data.total_sessions ?? 0
  const totalCommittedLetters = data.total_committed_letters ?? 0
  const averageConfidence = data.average_confidence ?? 0.0

  // Most used letters
  const mostUsedLetters = data.most_used_letters ?? []

  // Feedback count
  const feedbackCount = data.feedback_count ?? 0

  // Backward-compatible metrics-like values from static backend
  const rfAcc = data.models?.random_forest?.accuracy
  const hgbAcc = data.models?.hist_gradient_boosting?.accuracy
  const skAcc = data.models?.sklearn_mlp?.accuracy

  const isSameSessionDemo =
    data.evaluation_status === 'same-session contiguous split, optimistic, not a real held-out test' ||
    Boolean(data.is_optimistic && data.own_metrics)

  const hasBothEvals = Boolean(data.public_metrics && data.own_metrics)
  const isPublicOnly =
    !isSameSessionDemo &&
    (data.has_own_webcam_test === false ||
      (Boolean(data.public_metrics) && !data.own_metrics))

  const testSetLabel = data.own_metrics?.label
    ? data.own_metrics.label
    : data.public_metrics?.label
      ? data.public_metrics.label
      : data.has_own_webcam_test
        ? 'Held-out own webcam sessions'
        : 'Public images grouped split (optimistic)'

  const meanCorrect =
    data.models.keras_mlp?.mean_confidence_correct ??
    data.own_metrics?.mean_confidence_correct ??
    data.public_metrics?.mean_confidence_correct
  const meanWrong =
    data.models.keras_mlp?.mean_confidence_wrong ??
    data.own_metrics?.mean_confidence_wrong ??
    data.public_metrics?.mean_confidence_wrong

  const ownSampleCount = data.own_samples_total ?? 0
  const hasOwnSamples = sampleChartData.some((d) => d.ownCount > 0)
  const accuracyValue =
    data.models.keras_mlp?.accuracy ??
    data.own_metrics?.accuracy ??
    data.public_metrics?.accuracy
  const macroF1Values = Object.values(data.per_class).map((metric) => metric.f1)
  const macroF1 = macroF1Values.length
    ? macroF1Values.reduce((sum, value) => sum + value, 0) / macroF1Values.length
    : 0
  const hasEvaluationMetrics = source === 'static'
  const metricsAreOptimistic = isSameSessionDemo || isPublicOnly || Boolean(data.is_optimistic)
  const datasetSourceRows = data.samples_per_class
    ? [
        {
          source: 'Public dataset',
          samples: sampleChartData.reduce((sum, row) => sum + row.publicCount, 0),
          description: 'Public image or evaluation samples',
        },
        {
          source: 'Own webcam',
          samples: sampleChartData.reduce((sum, row) => sum + row.ownCount, 0),
          description: 'Collected webcam examples',
        },
      ]
    : [
        {
          source: source === 'api' ? 'Live feedback support' : 'Evaluation support',
          samples: sampleChartData.reduce((sum, row) => sum + row.publicCount, 0),
          description: source === 'api' ? 'Backend per-label feedback counts' : 'Per-class report support',
        },
      ]

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.2 }}
      className="space-y-6"
    >
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Chip tone="accent">Evaluation studio</Chip>
          <h1 className="font-display mt-3 text-3xl font-semibold tracking-[-0.045em] text-white sm:text-4xl">
            Model quality
          </h1>
          <p className="mt-2 text-sm text-neutral-400">
            Model performance, class-level errors, and dataset coverage.
          </p>
        </div>
        <Chip>Source: {source === 'api' ? 'Backend API' : 'Static report files'}</Chip>
      </header>

      {isSameSessionDemo && (
        <div role="status" className="rounded-xl border border-amber-300/20 bg-amber-400/[0.07] px-4 py-3 text-sm text-amber-100">
          <strong className="font-semibold">
            Same-session contiguous split, optimistic, not a real held-out test:
          </strong>{' '}
          Evaluation blocks came from the end of a single session (
          <code>train_s1</code>). Record separate <code>val_s1</code> and{' '}
          <code>test_*</code> sessions for a real held-out accuracy measurement.
        </div>
      )}

      {isPublicOnly && (state.source !== 'api' || data.has_own_webcam_test === false || !data.own_metrics) && (
        <div role="status" className="rounded-xl border border-amber-300/20 bg-amber-400/[0.07] px-4 py-3 text-sm text-amber-100">
          <strong className="font-semibold">Optimistic public-only metrics:</strong>{' '}
          No held-out own webcam recordings were included in this evaluation. Numbers
          reflect a grouped split of the public ISL image dataset only and do not
          represent real-world webcam accuracy.
        </div>
      )}

      {hasBothEvals && data.public_metrics && data.own_metrics && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="glass-surface rounded-2xl border-amber-300/20 p-4 space-y-1">
            <span className="text-xs uppercase tracking-wider text-amber-300">
              Public Images Evaluation (Optimistic)
            </span>
            <p className="text-2xl font-bold font-mono text-neutral-100">
              {(data.public_metrics.accuracy * 100).toFixed(2)}%
            </p>
            <p className="text-xs text-neutral-400">
              {data.public_metrics.label ?? 'Public dataset split'} ({data.public_metrics.test_samples} samples)
            </p>
          </div>
          <div
            className={`glass-surface rounded-2xl border p-4 space-y-1 ${
              isSameSessionDemo ? 'border-amber-300/20' : 'border-violet-300/20'
            }`}
          >
            <span
              className={`text-xs uppercase tracking-wider ${
                isSameSessionDemo ? 'text-amber-300' : 'text-violet-300'
              }`}
            >
              {isSameSessionDemo
                ? 'Same-Session Contiguous Split (Optimistic)'
                : 'Own Webcam Held-Out Evaluation'}
            </span>
            <p className="text-2xl font-bold font-mono text-neutral-100">
              {(data.own_metrics.accuracy * 100).toFixed(2)}%
            </p>
            <p className="text-xs text-neutral-400">
              {data.own_metrics.label ?? 'Held-out webcam sessions'} ({data.own_metrics.test_samples} samples)
            </p>
          </div>
        </div>
      )}

      {/* 1. Summary Cards */}
      <section
        aria-label="Overall model metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)] p-4 space-y-1">
          <p className="text-xs text-neutral-400">Overall accuracy</p>
          <p className="font-display text-2xl font-semibold tracking-tight text-violet-200">
            {accuracyValue !== undefined
              ? <AnimatedMetric value={accuracyValue * 100} format={(number) => `${number.toFixed(2)}%`} />
              : '--'}
          </p>
          <p className="text-[11px] text-neutral-400">
            {accuracyValue === undefined
              ? 'Not provided by live stats API'
              : metricsAreOptimistic
                ? 'Optimistic split · not held-out'
                : testSetLabel}
          </p>
          {(rfAcc !== undefined || hgbAcc !== undefined || skAcc !== undefined) && (
            <p className="text-[11px] font-mono text-neutral-500 pt-1">
              RF: {rfAcc !== undefined ? `${(rfAcc * 100).toFixed(1)}%` : '--'} |{' '}
              {hgbAcc !== undefined
                ? `HGB: ${(hgbAcc * 100).toFixed(1)}%`
                : `MLP: ${skAcc !== undefined ? `${(skAcc * 100).toFixed(1)}%` : '--'}`}
            </p>
          )}
        </div>

        <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)] p-4 space-y-1">
          <p className="text-xs text-neutral-400">Macro F1</p>
          <p className="font-display text-2xl font-semibold tracking-tight text-cyan-200">
            {hasEvaluationMetrics && macroF1Values.length > 0
              ? <AnimatedMetric value={macroF1 * 100} format={(number) => `${number.toFixed(2)}%`} />
              : '--'}
          </p>
          <p className="text-[11px] text-neutral-500">
            {hasEvaluationMetrics ? 'Mean across reported classes' : 'Not provided by live stats API'}
          </p>
        </div>

        <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)] p-4 space-y-1">
          <p className="text-xs text-neutral-400">Number of Classes</p>
          <p className="font-display text-2xl font-semibold text-neutral-100">
            <AnimatedMetric value={data.classes?.length ?? Object.keys(data.per_class).length} />
          </p>
          <p className="text-[11px] text-neutral-500">
            Loaded from report and label map
          </p>
        </div>

        <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)] p-4 space-y-1">
          <p className="text-xs text-neutral-400">
            {source === 'api' ? 'Committed Letters' : 'Training Samples'}
          </p>
          <p className="font-display text-2xl font-semibold text-neutral-100">
            <AnimatedMetric value={source === 'api' ? totalCommittedLetters : data.train_samples_raw} />
          </p>
          <p className="text-[11px] text-neutral-500">
            {source === 'api'
              ? 'Recorded in live backend sessions'
              : data.train_samples_augmented
              ? `${data.train_samples_augmented} after augmentation`
              : `Test split: ${data.test_samples}`}
          </p>
        </div>

        <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)] p-4 space-y-1">
          <p className="text-xs text-neutral-400">Own-Webcam Samples</p>
          <p className="font-display text-2xl font-semibold text-neutral-100">
            {source === 'api' ? '--' : <AnimatedMetric value={ownSampleCount} />}
          </p>
          <p className="text-[11px] text-neutral-500">
            {source === 'api'
              ? 'Not provided by live stats API'
              : ownSampleCount === 0
              ? 'None recorded yet'
              : 'Included from own_samples.csv'}
          </p>
        </div>

        <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)] p-4 space-y-1">
          <p className="text-xs text-neutral-400">Model Input Size</p>
          <p className="font-display text-2xl font-semibold text-neutral-100">
            {data.input_size !== undefined ? <AnimatedMetric value={data.input_size} /> : '--'}
          </p>
          <p className="text-[11px] text-neutral-500">
            Normalized landmark features
          </p>
        </div>
      </section>

      {/* 2. Per-class F1 bar chart */}
      <Panel className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium text-neutral-200">
              Per-Class F1 Score (Weakest First)
            </h2>
            <p className="text-xs text-neutral-400">
              Classes sorted ascending by F1 score with a 0.75 threshold reference
            </p>
          </div>
          <span className="text-xs font-mono text-violet-300">
            Threshold: 0.75
          </span>
        </div>

        <div className="h-72 w-full">
          {f1ChartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={f1ChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
              <XAxis dataKey="label" tick={{ fill: '#d4d4d4', fontSize: 11 }} />
              <YAxis
                domain={[0, 1]}
                tick={{ fill: '#737373', fontSize: 11 }}
                width={36}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#171717',
                  borderColor: '#404040',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
                formatter={(value, _name, item) => {
                  const row = item?.payload as (typeof f1ChartData)[number] | undefined
                  const v = typeof value === 'number' ? value.toFixed(3) : value
                  return [
                    `${v} (P: ${row?.precision.toFixed(2)}, R: ${row?.recall.toFixed(2)}, n=${row?.support})`,
                    'F1',
                  ]
                }}
              />
              <ReferenceLine
                y={0.75}
                stroke="#f59e0b"
                strokeDasharray="4 4"
              />
              <Bar dataKey="f1" radius={[4, 4, 0, 0]}>
                {f1ChartData.map((entry) => (
                  <Cell
                    key={entry.label}
                    fill={entry.f1 < 0.75 ? '#a78bfa' : '#7c3aed'}
                    fillOpacity={entry.f1 < 0.75 ? 0.65 : 1}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          ) : (
            <EmptyState
              icon={<BarChart3 size={22} />}
              title="Per-class F1 is unavailable"
              description="The live stats API reports activity and feedback counts, but does not include evaluation F1 scores."
            />
          )}
        </div>
      </Panel>

      {/* 3. Confusion Matrix */}
      <Panel className="space-y-4 p-5">
        <div>
          <h2 className="text-sm font-medium text-neutral-200">
            Confusion Matrix
          </h2>
          <p className="text-xs text-neutral-400">
            Rows are true labels, columns are predicted labels
          </p>
        </div>

        <ConfusionMatrixGrid
          classes={data.classes ?? Object.keys(data.per_class).sort()}
          matrix={data.confusion_matrix ?? []}
        />
      </Panel>

      {/* 4 & 7: Top Confused Pairs + Confidence Calibration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="glass-surface lg:col-span-7 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-medium text-neutral-200">
              Top Confused Pairs
            </h2>
            <p className="text-xs text-neutral-400">
              Most frequent misclassifications on the evaluation split
            </p>
          </div>

          {data.top_confused_pairs && data.top_confused_pairs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-neutral-800 text-xs text-neutral-400 uppercase">
                    <th className="py-2 pr-4">True</th>
                    <th className="py-2 pr-4">Predicted</th>
                    <th className="py-2 text-right">Count</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/70">
                  {data.top_confused_pairs.map((pair, idx) => (
                    <tr key={`${pair.true}-${pair.predicted}-${idx}`}>
                      <td className="py-2 pr-4 font-mono font-semibold text-neutral-200">
                        {pair.true}
                      </td>
                      <td className="py-2 pr-4 font-mono text-violet-300">
                        {pair.predicted}
                      </td>
                      <td className="py-2 text-right font-mono text-neutral-300">
                        {pair.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-neutral-500 py-4">
              No confused pairs recorded in metrics.json.
            </p>
          )}
        </section>

        {meanCorrect !== undefined && meanWrong !== undefined && (
          <section className="glass-surface lg:col-span-5 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-medium text-neutral-200">
                Confidence Calibration
              </h2>
              <p className="text-xs text-neutral-400">
                Mean softmax confidence for correct vs wrong predictions
              </p>
            </div>

            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-300">Correct predictions</span>
                  <span className="font-mono text-violet-300">
                    {(meanCorrect * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-3 rounded-full bg-neutral-950 border border-neutral-800 overflow-hidden">
                  <div
                    className="h-full bg-violet-500 rounded-full"
                    style={{ width: `${Math.min(100, meanCorrect * 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-300">Wrong predictions</span>
                  <span className="font-mono text-neutral-300">
                    {(meanWrong * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-3 rounded-full bg-neutral-950 border border-neutral-800 overflow-hidden">
                  <div
                    className="h-full bg-neutral-500 rounded-full"
                    style={{ width: `${Math.min(100, meanWrong * 100)}%` }}
                  />
                </div>
              </div>

              <p className="text-xs text-neutral-400 pt-2 border-t border-neutral-800/80">
                Separation gap:{' '}
                <span className="font-mono text-neutral-200">
                  {((meanCorrect - meanWrong) * 100).toFixed(1)} percentage points
                </span>
                . The live app defaults to a 0.80 stability threshold between these
                averages.
              </p>
            </div>
          </section>
        )}

        {/* 6. Per-letter error rate and stats (backend-only) */}
        {source === 'api' && (
          <section className="glass-surface lg:col-span-5 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-medium text-neutral-200">
                Usage Analytics
              </h2>
              <p className="text-xs text-neutral-400">
                Stats computed from live backend data
              </p>
            </div>

            <div className="space-y-4 pt-2">
              {/* Sessions */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-300">Sessions</span>
                  <span className="font-mono text-violet-300">
                    {totalSessions}
                  </span>
                </div>
              </div>

              {/* Committed Letters */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-300">Committed Letters</span>
                  <span className="font-mono text-violet-300">
                    {totalCommittedLetters}
                  </span>
                </div>
              </div>

              {/* Average Confidence */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-300">Avg Confidence</span>
                  <span className="font-mono text-violet-300">
                    {averageConfidence > 0 ? (averageConfidence * 100).toFixed(1) + '%' : 'N/A'}
                  </span>
                </div>
              </div>

              {/* Most Used Letters */}
              {mostUsedLetters.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-neutral-300">Most Used Letters</span>
                    <span className="font-mono text-violet-300">
                      {mostUsedLetters.slice(0, 3).map((m: any) => m.label).join(', ') || 'N/A'}
                    </span>
                  </div>
                </div>
              )}

              {/* Feedback Count */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-300">Feedback Count</span>
                  <span className="font-mono text-violet-300">
                    {feedbackCount}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* 5. Samples per class */}
      <Panel className="space-y-4 p-5">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-sm font-medium text-neutral-200">
              Detected Samples per Class
            </h2>
            <p className="text-xs text-neutral-400">
              {data.samples_per_class
                ? 'Public dataset vs own webcam samples per class'
                : 'Evaluation support counts per class'}
            </p>
          </div>
          <Button
            onClick={() => navigate('/collect')}
            variant="primary"
            size="sm"
            icon={<ArrowRight size={14} />}
          >
            Go to Collect
          </Button>
        </div>

        <div className="h-64 w-full">
          {sampleChartData.length > 0 ? <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sampleChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
              <XAxis dataKey="label" tick={{ fill: '#d4d4d4', fontSize: 11 }} />
              <YAxis tick={{ fill: '#737373', fontSize: 11 }} width={36} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#171717',
                  borderColor: '#404040',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar
                dataKey="publicCount"
                name={data.samples_per_class ? 'Public' : 'Evaluation support'}
                stackId="samples"
                fill="#7c3aed"
                radius={hasOwnSamples ? [0, 0, 0, 0] : [4, 4, 0, 0]}
              />
              {hasOwnSamples && (
                <Bar
                  dataKey="ownCount"
                  name="Own Webcam"
                  stackId="samples"
                  fill="#06b6d4"
                  radius={[4, 4, 0, 0]}
                />
              )}
            </BarChart>
          </ResponsiveContainer> : (
            <EmptyState
              icon={<BarChart3 size={22} />}
              title="Sample counts unavailable"
              description="Dataset source counts will appear here when the metrics report includes them."
            />
          )}
        </div>

        <div className="overflow-x-auto border-t border-white/[0.07] pt-4">
          <table className="w-full min-w-[32rem] text-left text-xs">
            <caption className="mb-2 text-left font-medium text-neutral-300">Dataset sources</caption>
            <thead>
              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-neutral-500">
                <th scope="col" className="py-2 pr-4">Source</th>
                <th scope="col" className="py-2 pr-4 text-right">Samples</th>
                <th scope="col" className="py-2 pl-4">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {datasetSourceRows.map((row) => (
                <tr key={row.source} className="text-neutral-300">
                  <th scope="row" className="py-2 pr-4 font-medium">{row.source}</th>
                  <td className="py-2 pr-4 text-right font-mono text-neutral-100">
                    <AnimatedMetric value={row.samples} />
                  </td>
                  <td className="py-2 pl-4 text-neutral-500">{row.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* 6. Figures Gallery */}
      <Panel className="space-y-4 p-5">
        <div>
          <h2 className="text-sm font-medium text-neutral-200">
            EDA & Evaluation Figures
          </h2>
          <p className="text-xs text-neutral-400">
            Click any figure to enlarge
          </p>
        </div>

        {figuresLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-52 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper-2)]" />
            ))}
          </div>
        ) : figures.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {figures.map((fig) => (
              <button
                key={fig.id}
                type="button"
                onClick={() => setActiveFigure(fig)}
                aria-haspopup="dialog"
                aria-label={`Open ${fig.title} figure`}
                className="glass-surface group overflow-hidden rounded-xl text-left transition-colors hover:border-violet-300/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <div className="aspect-[16/10] bg-neutral-950 overflow-hidden">
                  <img
                    src={fig.url}
                    alt={fig.title}
                    className="h-full w-full object-contain group-hover:scale-[1.02] transition-transform"
                  />
                </div>
                <div className="p-3 space-y-1 border-t border-neutral-800/80">
                  <p className="text-xs font-medium text-neutral-200">
                    {fig.title}
                  </p>
                  <p className="text-[11px] text-neutral-400 line-clamp-2">
                    {fig.caption}
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<BarChart3 size={22} />}
            title="No report figures found"
            description="Add evaluation figure files under frontend/public/reports/figures/ to browse them here."
          />
        )}
      </Panel>

      {seqMetrics && <WordsMetricsSection metrics={seqMetrics} />}

      <Modal
        open={activeFigure !== null}
        onClose={() => setActiveFigure(null)}
        title={activeFigure?.title ?? 'Evaluation figure'}
      >
        {activeFigure && (
          <div className="space-y-3">
            <p className="text-sm text-neutral-400">{activeFigure.caption}</p>
            <div className="flex max-h-[75vh] items-center justify-center overflow-auto rounded-xl bg-black/30 p-2">
              <img
                src={activeFigure.url}
                alt={activeFigure.title}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
          </div>
        )}
      </Modal>
    </motion.div>
  )
}
