import { useEffect, useMemo, useState } from 'react'
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion'
import {
  ArrowRight,
  ChartBar,
  Database,
  WarningCircle,
} from '@phosphor-icons/react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useNavigate } from 'react-router'
import {
  Button,
  Chip,
  ClickablePanel,
  EmptyState,
  Modal,
  ProgressBar,
} from '../../components/ui'
import { DURATION_SLOW } from '../../design/motion'
import {
  COLOR_TOKENS,
  FONT_STACKS,
  OVERLAY_SHADOW,
  RADIUS_SCALE,
} from '../../design/tokens'
import {
  loadFigures,
  loadSequenceMetrics,
  loadStats,
  resolveSplitEvaluation,
  type FigureItem,
  type MetricsData,
  type SequenceMetricsData,
} from '../../lib/statsApi'
import { ConfusionMatrixGrid } from './ConfusionMatrixGrid'
import { WordsMetricsSection } from './WordsMetricsSection'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready'
      data: MetricsData
      source: 'api' | 'static'
    }

const SKELETON_BAR_WIDTHS = [
  'w-[58%]',
  'w-[66%]',
  'w-[72%]',
  'w-[79%]',
  'w-[85%]',
  'w-[91%]',
  'w-[94%]',
  'w-[97%]',
]

function DashboardSkeleton() {
  return (
    <div
      className="space-y-8"
      aria-label="Loading evaluation dashboard"
      aria-busy="true"
      role="status"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-6 sm:flex-row sm:items-end">
        <div className="space-y-2.5">
          <div className="h-3 w-28 bg-[var(--paper-2)]" />
          <div className="h-10 w-56 bg-[var(--paper-2)]" />
          <div className="h-4 w-80 max-w-full bg-[var(--paper-2)]" />
        </div>
        <div className="h-6 w-36 rounded-[var(--radius-chip)] border border-[var(--line)] bg-[var(--paper-2)]" />
      </div>

      <div className="grid grid-cols-1 border-y border-[var(--line)] divide-y divide-[var(--line)] lg:grid-cols-12 lg:divide-y-0 lg:divide-x">
        <div className="space-y-2 py-6 lg:col-span-4 lg:pr-6">
          <div className="h-3 w-24 bg-[var(--paper-2)]" />
          <div className="h-12 w-40 bg-[var(--paper-2)]" />
          <div className="h-3 w-48 bg-[var(--paper-2)]" />
        </div>
        <div className="space-y-2 py-6 lg:col-span-3 lg:px-6">
          <div className="h-3 w-20 bg-[var(--paper-2)]" />
          <div className="h-12 w-32 bg-[var(--paper-2)]" />
          <div className="h-3 w-36 bg-[var(--paper-2)]" />
        </div>
        <div className="grid grid-cols-2 gap-4 py-6 lg:col-span-5 lg:pl-6">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="h-3 w-20 bg-[var(--paper-2)]" />
              <div className="h-7 w-16 bg-[var(--paper-2)]" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 border border-[var(--line)] bg-[var(--paper)] p-5">
        <div className="h-5 w-48 bg-[var(--paper-2)]" />
        <div className="space-y-2.5 pt-2">
          {SKELETON_BAR_WIDTHS.map((widthClass, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <div className="h-4 w-8 bg-[var(--paper-2)]" />
              <div className={`h-4 ${widthClass} bg-[var(--paper-2)]`} />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-2 border-y border-[var(--line)] py-4 lg:col-span-7">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-7 w-full bg-[var(--paper-2)]" />
          ))}
        </div>
        <div className="space-y-3 border-y border-[var(--line)] py-4 lg:col-span-5">
          <div className="h-5 w-40 bg-[var(--paper-2)]" />
          <div className="h-3 w-full bg-[var(--paper-2)]" />
          <div className="h-3 w-4/5 bg-[var(--paper-2)]" />
        </div>
      </div>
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
  const display = useTransform(valueMotion, (number) => format(number))

  useEffect(() => {
    if (reducedMotion) {
      valueMotion.set(value)
      return
    }
    const controls = animate(valueMotion, value, {
      duration: DURATION_SLOW,
      ease: [0.22, 1, 0.36, 1],
    })
    return () => controls.stop()
  }, [value, valueMotion, reducedMotion])

  return <motion.span>{reducedMotion ? format(value) : display}</motion.span>
}

export function DashboardPage() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [seqMetrics, setSeqMetrics] = useState<SequenceMetricsData | null>(null)
  const [figures, setFigures] = useState<FigureItem[]>([])
  const [figuresLoading, setFiguresLoading] = useState<boolean>(true)
  const [activeFigure, setActiveFigure] = useState<FigureItem | null>(null)
  const navigate = useNavigate()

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
    const classes =
      state.data.classes ?? Object.keys(state.data.per_class).sort()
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
      <div className="py-8">
        <EmptyState
          icon={<Database size={22} weight="regular" />}
          title="Evaluation metrics not found"
          description="Run the training script and copy metrics.json to frontend/public/reports/metrics.json to inspect model quality here."
        />
      </div>
    )
  }

  if (state.kind === 'error') {
    return (
      <div className="py-8">
        <EmptyState
          icon={<WarningCircle size={22} weight="regular" />}
          title="Metrics could not be loaded"
          description={state.message}
        />
      </div>
    )
  }

  const { data, source } = state

  const totalSessions = data.total_sessions ?? 0
  const totalCommittedLetters = data.total_committed_letters ?? 0
  const averageConfidence = data.average_confidence ?? 0
  const mostUsedLetters = data.most_used_letters ?? []
  const feedbackCount = data.feedback_count ?? 0

  const rfAcc = data.models?.random_forest?.accuracy
  const hgbAcc = data.models?.hist_gradient_boosting?.accuracy
  const skAcc = data.models?.sklearn_mlp?.accuracy

  const splitEval = resolveSplitEvaluation(data)

  const isSameSessionDemo =
    source === 'static' &&
    !splitEval.hasHeldOutTest &&
    Boolean(data.own_metrics)

  const isPublicOnly =
    source === 'static' &&
    !splitEval.hasHeldOutTest &&
    !isSameSessionDemo &&
    (data.has_own_webcam_test === false || !data.own_metrics)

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
  const accuracyValue = splitEval.primaryAccuracy
  const macroF1 = splitEval.primaryMacroF1 ?? 0
  const hasEvaluationMetrics = source === 'static' && splitEval.primaryMacroF1 !== undefined
  const metricsAreOptimistic = splitEval.isOptimistic

  const datasetSourceRows = data.samples_per_class
    ? [
        {
          source: 'Public dataset',
          samples: sampleChartData.reduce((sum, row) => sum + row.publicCount, 0),
          description: 'Public ISL image dataset samples kept after hand filter',
        },
        {
          source: 'Own webcam',
          samples: sampleChartData.reduce((sum, row) => sum + row.ownCount, 0),
          description: 'Collected webcam recordings from Collect mode',
        },
      ]
    : [
        {
          source: source === 'api' ? 'Live feedback support' : 'Evaluation support',
          samples: sampleChartData.reduce((sum, row) => sum + row.publicCount, 0),
          description:
            source === 'api'
              ? 'Backend per-label feedback counts'
              : 'Per-class report support counts',
        },
      ]

  const f1ChartHeight = Math.max(320, f1ChartData.length * 26 + 48)
  const classCount = data.classes?.length ?? Object.keys(data.per_class).length

  return (
    <div className="space-y-10">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--muted)]">
            Evaluation studio
          </p>
          <h1 className="font-display mt-2 text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)] sm:text-[44px]">
            Model quality
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ink-2)]">
            Accuracy, per-class F1 scores, confusion patterns, and dataset coverage for the current classifier.
          </p>
        </div>
        <Chip tone="neutral">
          Source: {source === 'api' ? 'Backend API' : 'Static report files'}
        </Chip>
      </header>

      {isSameSessionDemo && (
        <div
          role="status"
          className="border-y border-[var(--accent)] bg-[var(--paper-2)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)]"
        >
          <strong className="font-semibold">
            {splitEval.primarySplitLabel}:
          </strong>{' '}
          No session starting with <code className="font-mono text-xs">test</code>{' '}
          is present in <code className="font-mono text-xs">metrics.json</code>
          {splitEval.testSessions.length > 0
            ? ` (${splitEval.testSessions.join(', ')})`
            : ''}
          . Record separate <code className="font-mono text-xs">val_s1</code>{' '}
          and <code className="font-mono text-xs">test_*</code> sessions for a
          real held-out accuracy measurement.
        </div>
      )}

      {isPublicOnly && (
        <div
          role="status"
          className="border-y border-[var(--accent)] bg-[var(--paper-2)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)]"
        >
          <strong className="font-semibold">
            {splitEval.primarySplitLabel}:
          </strong>{' '}
          No held-out own webcam recordings were included in this evaluation.
        </div>
      )}

      {/* 1. Headline row of numbers (ruled editorial band) */}
      <section
        aria-label="Overall model metrics"
        className="grid grid-cols-1 border-y border-[var(--ink)] divide-y divide-[var(--line)] lg:grid-cols-12 lg:divide-y-0 lg:divide-x"
      >
        <div className="flex flex-col justify-between py-6 lg:col-span-4 lg:pr-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.05em] text-[var(--muted)]">
              {splitEval.hasHeldOutTest ? 'Held-out accuracy' : 'Overall accuracy'}
            </p>
            <p className="mt-2 font-mono text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--accent)]">
              {accuracyValue !== undefined ? (
                <AnimatedMetric
                  value={accuracyValue * 100}
                  format={(number) => `${number.toFixed(2)}%`}
                />
              ) : (
                '--'
              )}
            </p>
            <p
              className={`mt-2.5 text-xs leading-snug ${
                metricsAreOptimistic
                  ? 'font-medium text-[var(--accent)]'
                  : 'text-[var(--ink-2)]'
              }`}
            >
              {accuracyValue === undefined
                ? 'Not provided by live stats API'
                : `Split: ${splitEval.primarySplitLabel}`}
            </p>
            {splitEval.splitMode && accuracyValue !== undefined && (
              <p className="mt-0.5 font-mono text-[11px] text-[var(--muted)]">
                Mode: {splitEval.splitMode}
              </p>
            )}
          </div>

          {(rfAcc !== undefined || hgbAcc !== undefined || skAcc !== undefined) && (
            <p className="mt-4 border-t border-[var(--line)] pt-2.5 font-mono text-xs tabular-nums text-[var(--muted)]">
              Baselines ({splitEval.baselineSplitLabel}): RF{' '}
              {rfAcc !== undefined ? `${(rfAcc * 100).toFixed(1)}%` : '--'} |{' '}
              {hgbAcc !== undefined
                ? `HGB ${(hgbAcc * 100).toFixed(1)}%`
                : `MLP ${skAcc !== undefined ? `${(skAcc * 100).toFixed(1)}%` : '--'}`}
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between py-6 lg:col-span-3 lg:px-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.05em] text-[var(--muted)]">
              Macro F1
            </p>
            <p className="mt-2 font-mono text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--ink)]">
              {hasEvaluationMetrics ? (
                <AnimatedMetric
                  value={macroF1 * 100}
                  format={(number) => `${number.toFixed(2)}%`}
                />
              ) : (
                '--'
              )}
            </p>
            <p className="mt-2.5 text-xs text-[var(--ink-2)]">
              {hasEvaluationMetrics
                ? `Mean across classes (${splitEval.primarySplitLabel})`
                : 'Not provided by live stats API'}
            </p>
          </div>

          {hasEvaluationMetrics && (
            <p className="mt-4 border-t border-[var(--line)] pt-2.5 font-mono text-xs tabular-nums text-[var(--muted)]">
              Test samples: {splitEval.primaryTestSamples.toLocaleString()}
            </p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 py-6 lg:col-span-5 lg:pl-6">
          <div>
            <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
              Classes
            </dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
              <AnimatedMetric value={classCount} />
            </dd>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              From report and label map
            </p>
          </div>

          <div>
            <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
              {source === 'api' ? 'Committed letters' : 'Training samples'}
            </dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
              <AnimatedMetric
                value={
                  source === 'api'
                    ? totalCommittedLetters
                    : data.train_samples_raw
                }
              />
            </dd>
            <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
              {source === 'api'
                ? 'Live backend sessions'
                : data.train_samples_augmented
                  ? `${data.train_samples_augmented.toLocaleString()} after augmentation`
                  : `Test split: ${data.test_samples}`}
            </p>
          </div>

          <div>
            <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
              Own webcam
            </dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
              {source === 'api' ? '--' : <AnimatedMetric value={ownSampleCount} />}
            </dd>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {source === 'api'
                ? 'Not in live stats API'
                : ownSampleCount === 0
                  ? 'None recorded yet'
                  : 'From own_samples.csv'}
            </p>
          </div>

          <div>
            <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
              Input size
            </dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
              {data.input_size !== undefined ? (
                <AnimatedMetric value={data.input_size} />
              ) : (
                '--'
              )}
            </dd>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Normalized features
            </p>
          </div>
        </dl>
      </section>

      {/* 2. Per-class F1 horizontal bar chart in one colour */}
      <section aria-label="Per-class F1 scores" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
              Per-class F1 score (weakest first)
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-2)]">
              Sorted ascending by F1 score with a 0.75 reference line.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
            Reference: 0.75
          </span>
        </div>

        {f1ChartData.length > 0 ? (
          <div
            className="w-full border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5"
            style={{ height: `${f1ChartHeight}px` }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={f1ChartData}
                margin={{ top: 16, right: 24, left: 4, bottom: 8 }}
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
                  tickFormatter={(value: number) => value.toFixed(2)}
                  tick={{
                    fill: COLOR_TOKENS.muted,
                    fontSize: 11,
                    fontFamily: FONT_STACKS.mono,
                  }}
                  stroke={COLOR_TOKENS.line}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={56}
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
                    const row = item?.payload as
                      | (typeof f1ChartData)[number]
                      | undefined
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
                  label={{
                    value: '0.75',
                    position: 'top',
                    fill: COLOR_TOKENS.muted,
                    fontSize: 11,
                    fontFamily: FONT_STACKS.mono,
                  }}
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
            title="Per-class F1 is unavailable"
            description="The live stats API reports activity and feedback counts, without per-class F1 evaluation."
          />
        )}
      </section>

      {/* 3. Confusion Matrix */}
      <section
        aria-label="Confusion matrix section"
        className="space-y-4 border-t border-[var(--line)] pt-8"
      >
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Confusion matrix
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            Rows are true labels and columns are predicted labels.
          </p>
        </div>

        <ConfusionMatrixGrid
          classes={data.classes ?? Object.keys(data.per_class).sort()}
          matrix={data.confusion_matrix ?? []}
        />
      </section>

      {/* 4. Top confused pairs (ruled list) + Confidence calibration / Usage */}
      <section
        aria-label="Errors and confidence calibration"
        className="grid grid-cols-1 gap-8 border-t border-[var(--line)] pt-8 lg:grid-cols-12"
      >
        <div className="space-y-4 lg:col-span-7">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
              Top confused pairs
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-2)]">
              Most frequent misclassifications on the evaluation split.
            </p>
          </div>

          {data.top_confused_pairs && data.top_confused_pairs.length > 0 ? (
            <ol className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
              {data.top_confused_pairs.map((pair, idx) => (
                <li
                  key={`${pair.true}-${pair.predicted}-${idx}`}
                  className="flex items-center justify-between gap-4 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-6 font-mono text-xs tabular-nums text-[var(--muted)]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="inline-flex items-center gap-2 font-mono">
                      <span className="font-semibold text-[var(--ink)]">
                        {pair.true}
                      </span>
                      <ArrowRight
                        size={14}
                        weight="regular"
                        className="text-[var(--muted)]"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[var(--accent)]">
                        {pair.predicted}
                      </span>
                    </span>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-2)]">
                    {pair.count} {pair.count === 1 ? 'sample' : 'samples'}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="border-y border-[var(--line)] py-4 text-sm text-[var(--muted)]">
              No confused pairs recorded in metrics.json.
            </p>
          )}
        </div>

        <div className="space-y-6 lg:col-span-5">
          {meanCorrect !== undefined && meanWrong !== undefined && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
                  Confidence calibration
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-2)]">
                  Mean predicted probability for correct versus wrong samples.
                </p>
              </div>

              <div className="space-y-4 border-y border-[var(--line)] py-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--ink)]">Correct predictions</span>
                    <span className="font-mono font-medium tabular-nums text-[var(--accent)]">
                      {(meanCorrect * 100).toFixed(1)}%
                    </span>
                  </div>
                  <ProgressBar
                    value={meanCorrect * 100}
                    tone="accent"
                    label="Mean confidence on correct predictions"
                    className="h-2"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--ink)]">Wrong predictions</span>
                    <span className="font-mono font-medium tabular-nums text-[var(--ink-2)]">
                      {(meanWrong * 100).toFixed(1)}%
                    </span>
                  </div>
                  <ProgressBar
                    value={meanWrong * 100}
                    tone="ink"
                    label="Mean confidence on wrong predictions"
                    className="h-2"
                  />
                </div>

                <p className="border-t border-[var(--line)] pt-3 text-xs leading-relaxed text-[var(--ink-2)]">
                  Separation gap:{' '}
                  <span className="font-mono font-medium tabular-nums text-[var(--ink)]">
                    {((meanCorrect - meanWrong) * 100).toFixed(1)} percentage points
                  </span>
                  . Live recognition starts with a 0.80 stability threshold.
                </p>
              </div>
            </div>
          )}

          {source === 'api' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
                  Usage analytics
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-2)]">
                  Aggregate counters reported by the backend API.
                </p>
              </div>

              <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-sm">
                <div className="flex justify-between py-2.5">
                  <dt className="text-[var(--ink-2)]">Sessions</dt>
                  <dd className="font-mono font-medium tabular-nums text-[var(--ink)]">
                    {totalSessions}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-[var(--ink-2)]">Committed letters</dt>
                  <dd className="font-mono font-medium tabular-nums text-[var(--ink)]">
                    {totalCommittedLetters}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-[var(--ink-2)]">Average confidence</dt>
                  <dd className="font-mono font-medium tabular-nums text-[var(--ink)]">
                    {averageConfidence > 0
                      ? `${(averageConfidence * 100).toFixed(1)}%`
                      : 'N/A'}
                  </dd>
                </div>
                {mostUsedLetters.length > 0 && (
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[var(--ink-2)]">Most used letters</dt>
                    <dd className="font-mono font-medium text-[var(--accent)]">
                      {mostUsedLetters
                        .slice(0, 3)
                        .map((m) => m.label)
                        .join(', ') || 'N/A'}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between py-2.5">
                  <dt className="text-[var(--ink-2)]">Feedback count</dt>
                  <dd className="font-mono font-medium tabular-nums text-[var(--ink)]">
                    {feedbackCount}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </section>

      {/* 5. Dataset sources table + per-class coverage */}
      <section
        aria-label="Dataset sources and sample coverage"
        className="space-y-6 border-t border-[var(--line)] pt-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
              Dataset sources and class coverage
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-2)]">
              {data.samples_per_class
                ? 'Public dataset versus own webcam samples per class.'
                : 'Evaluation support counts per class.'}
            </p>
          </div>
          <Button
            onClick={() => navigate('/collect')}
            variant="primary"
            size="sm"
            icon={<ArrowRight size={14} weight="regular" />}
          >
            Go to Collect
          </Button>
        </div>

        <div className="overflow-x-auto border-y border-[var(--ink)] bg-[var(--paper)]">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--ink)] bg-[var(--paper-2)] font-mono text-xs uppercase tracking-[0.04em] text-[var(--ink-2)]">
                <th scope="col" className="px-4 py-2.5">
                  Source
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  Samples
                </th>
                <th scope="col" className="px-4 py-2.5">
                  Description
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {datasetSourceRows.map((row) => (
                <tr key={row.source}>
                  <th
                    scope="row"
                    className="px-4 py-2.5 font-medium text-[var(--ink)]"
                  >
                    {row.source}
                  </th>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink)]">
                    <AnimatedMetric value={row.samples} />
                  </td>
                  <td className="px-4 py-2.5 text-[var(--ink-2)]">
                    {row.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="h-64 w-full border border-[var(--line)] bg-[var(--paper)] p-4">
          {sampleChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sampleChartData}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={COLOR_TOKENS.line}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{
                    fill: COLOR_TOKENS.ink,
                    fontSize: 11,
                    fontFamily: FONT_STACKS.mono,
                  }}
                  stroke={COLOR_TOKENS.line}
                />
                <YAxis
                  width={44}
                  tick={{
                    fill: COLOR_TOKENS.muted,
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
                />
                <Legend
                  wrapperStyle={{
                    fontSize: '12px',
                    fontFamily: FONT_STACKS.body,
                    color: COLOR_TOKENS.ink,
                  }}
                />
                <Bar
                  dataKey="publicCount"
                  name={data.samples_per_class ? 'Public' : 'Evaluation support'}
                  stackId="samples"
                  fill={COLOR_TOKENS.ink}
                  radius={[0, 0, 0, 0]}
                />
                {hasOwnSamples && (
                  <Bar
                    dataKey="ownCount"
                    name="Own webcam"
                    stackId="samples"
                    fill={COLOR_TOKENS.accent}
                    radius={[2, 2, 0, 0]}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState
              icon={<ChartBar size={22} weight="regular" />}
              title="Sample counts unavailable"
              description="Dataset source counts will appear here when the metrics report includes them."
            />
          )}
        </div>
      </section>

      {/* Secondary benchmark: separate public-only baseline (not the deployed model) */}
      {data.public_metrics && (
        <section
          aria-label="Secondary public images baseline"
          className="space-y-4 border-t border-[var(--line)] pt-8"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.05em] text-[var(--muted)]">
                Secondary reference benchmark
              </p>
              <h2 className="font-display mt-1 text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
                Public images baseline (not the deployed model)
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-[var(--ink-2)]">
                This figure measures a separate 1-seed baseline trained only on grouped public dataset images (`base` + `kaggle_prathum`) across 26 classes. It is not the deployed browser model.
              </p>
            </div>
            <Chip tone="neutral">Not deployed model</Chip>
          </div>

          <dl className="grid grid-cols-1 border-y border-[var(--line)] divide-y divide-[var(--line)] sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
            <div className="py-4 sm:pr-5">
              <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
                Grouped public baseline accuracy
              </dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {(data.public_metrics.accuracy * 100).toFixed(2)}%
              </dd>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Split: {data.public_metrics.label ?? 'Public dataset grouped split'}
              </p>
            </div>
            <div className="py-4 sm:px-5">
              <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
                Baseline macro F1
              </dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {data.public_metrics.macro_f1 !== undefined
                  ? `${(data.public_metrics.macro_f1 * 100).toFixed(2)}%`
                  : '--'}
              </dd>
              <p className="mt-1 text-xs text-[var(--muted)]">
                1-seed baseline_128_64 (public only)
              </p>
            </div>
            <div className="py-4 sm:pl-5">
              <dt className="font-mono text-xs uppercase tracking-[0.04em] text-[var(--muted)]">
                Grouped test samples
              </dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {data.public_metrics.test_samples.toLocaleString()}
              </dd>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Near-duplicate folds grouped by landmarks
              </p>
            </div>
          </dl>
        </section>
      )}

      {/* 6. Figures Gallery */}
      <section
        aria-label="Evaluation figures"
        className="space-y-4 border-t border-[var(--line)] pt-8"
      >
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Report figures
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            Select a generated figure to inspect it at full size.
          </p>
        </div>

        {figuresLoading ? (
          <p className="font-mono text-xs text-[var(--muted)]" role="status">
            Checking for report figures...
          </p>
        ) : figures.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {figures.map((fig) => (
              <ClickablePanel
                key={fig.id}
                surface="paper"
                radius="square"
                onClick={() => setActiveFigure(fig)}
                aria-haspopup="dialog"
                aria-label={`Open ${fig.title} figure`}
                className="overflow-hidden"
              >
                <div className="aspect-[16/10] overflow-hidden bg-[var(--paper-2)] p-2">
                  <img
                    src={fig.url}
                    alt={fig.title}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="space-y-1 border-t border-[var(--line)] px-4 py-3">
                  <p className="text-sm font-medium text-[var(--ink)]">
                    {fig.title}
                  </p>
                  <p className="text-xs text-[var(--ink-2)]">{fig.caption}</p>
                </div>
              </ClickablePanel>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<ChartBar size={22} weight="regular" />}
            title="No report figures found"
            description="Add evaluation figure files under frontend/public/reports/figures/ to browse them here."
          />
        )}
      </section>

      {seqMetrics && <WordsMetricsSection metrics={seqMetrics} />}

      <Modal
        open={activeFigure !== null}
        onClose={() => setActiveFigure(null)}
        title={activeFigure?.title ?? 'Evaluation figure'}
      >
        {activeFigure && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--ink-2)]">{activeFigure.caption}</p>
            <div className="flex max-h-[75vh] items-center justify-center overflow-auto border border-[var(--line)] bg-[var(--paper-2)] p-3">
              <img
                src={activeFigure.url}
                alt={activeFigure.title}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
