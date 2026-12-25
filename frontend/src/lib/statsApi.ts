import { apiGetStats, type PerLetterErrorRate, type MostUsedLetter } from "./api"

export interface FigureItem {
  id: string
  title: string
  caption: string
  filename: string
  url?: string
}

export const FIGURE_CATALOG: FigureItem[] = [
  { id: 'cm', title: 'Confusion Matrix', caption: 'Model prediction accuracy per class', filename: 'confusion_matrix.png' },
]

export async function loadLabelMap(): Promise<string[]> {
  const base = import.meta.env.BASE_URL
  const res = await fetch(`${base}model/label_map.json`)
  if (!res.ok) return []
  const raw = await res.json()
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw === 'object' && raw !== null) {
    return Object.entries(raw as Record<string, unknown>)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, val]) => String(val))
  }
  return []
}

export interface EvalSummary {
  accuracy: number
  macro_f1?: number
  test_samples: number
  mean_confidence_correct?: number
  mean_confidence_wrong?: number
  label?: string
}

export interface SplitDetails {
  mode?: string
  val_session?: string
  test_sessions?: string[]
  label?: string
}

export interface PerClassMetric {
  precision: number
  recall: number
  f1: number
  support: number
}

export interface ConfusedPair {
  true: string
  predicted: string
  count: number
}

export interface SampleSplit {
  public: number
  own: number
}

export interface MetricsData {
  evaluation_status?: string
  evaluation_label?: string
  evaluation_mode?: string
  has_own_webcam_test?: boolean
  is_optimistic?: boolean
  split_details?: SplitDetails
  samples_per_source?: Record<string, number>
  min_hands_filter?: number
  input_size?: number
  classes?: string[]
  public_samples_total?: number
  own_samples_total?: number
  train_samples_raw: number
  train_samples_augmented?: number
  test_samples: number
  epochs_trained?: number
  models: {
    random_forest?: { accuracy: number; macro_f1?: number }
    hist_gradient_boosting?: { accuracy: number; macro_f1?: number }
    sklearn_mlp?: { accuracy: number; macro_f1?: number }
    keras_mlp?: {
      accuracy: number
      macro_f1?: number
      mean_confidence_correct?: number
      mean_confidence_wrong?: number
    }
  }
  public_metrics?: EvalSummary | null
  own_metrics?: EvalSummary | null
  samples_per_class?: Record<string, SampleSplit>
  per_class: Record<string, PerClassMetric>
  confusion_matrix?: number[][]
  weak_letters_f1_below_0_75?: { label: string; f1: number; support: number }[]
  top_confused_pairs?: ConfusedPair[]

  // Extra fields for API stats representation
  total_sessions?: number
  total_committed_letters?: number
  average_confidence?: number
  most_used_letters?: MostUsedLetter[]
  per_letter_error_rate?: PerLetterErrorRate[]
  feedback_count?: number
  sample_counts_per_label?: { label: string; count: number }[]
}

export interface ApiStats {
  total_sessions: number
  total_committed_letters: number
  average_confidence: number
  most_used_letters: MostUsedLetter[]
  per_letter_error_rate: PerLetterErrorRate[]
  feedback_count: number
  sample_counts_per_label: { label: string; count: number }[]
}

export function validateMetricsPayload(data: unknown): data is MetricsData {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return false
  }
  const d = data as Record<string, unknown>
  return (
    typeof d.train_samples_raw === 'number' &&
    Number.isFinite(d.train_samples_raw) &&
    typeof d.test_samples === 'number' &&
    Number.isFinite(d.test_samples) &&
    d.models !== null &&
    typeof d.models === 'object' &&
    !Array.isArray(d.models) &&
    d.per_class !== null &&
    typeof d.per_class === 'object' &&
    !Array.isArray(d.per_class)
  )
}

export type LoadStatsResult =
  | { status: 'ok'; data: MetricsData; classes: string[]; source: 'api' | 'static' }
  | { status: 'missing'; classes: string[]; source: 'static' }
  | { status: 'error'; message: string; classes: string[]; source: 'static' }

export async function loadStats(): Promise<LoadStatsResult> {
  // 1. Try API
  try {
    const apiData = await apiGetStats()
    if (apiData) {
      const classes = apiData.sample_counts_per_label?.map((s) => s.label) ?? []
      const perClass: Record<string, PerClassMetric> = {}
      apiData.per_letter_error_rate?.forEach((item) => {
        perClass[item.label] = {
          precision: 0,
          recall: 0,
          f1: 0,
          support: item.feedback_count,
        }
      })

      const metricsLike: MetricsData = {
        evaluation_status: 'api',
        train_samples_raw: apiData.total_committed_letters,
        test_samples: 0,
        models: {},
        per_class: perClass,
        total_sessions: apiData.total_sessions,
        total_committed_letters: apiData.total_committed_letters,
        average_confidence: apiData.average_confidence,
        most_used_letters: apiData.most_used_letters,
        per_letter_error_rate: apiData.per_letter_error_rate,
        feedback_count: apiData.feedback_count,
        sample_counts_per_label: apiData.sample_counts_per_label,
      }
      return { status: 'ok', data: metricsLike, classes, source: 'api' }
    }
  } catch {
    // ignore
  }

  // 2. Try static
  const base = import.meta.env.BASE_URL
  const res = await fetch(`${base}reports/metrics.json`)
  if (!res.ok) return { status: 'missing', classes: [], source: 'static' }
  const data = await res.json()
  if (!validateMetricsPayload(data)) {
    return { status: 'error', message: 'Invalid metrics format', classes: [], source: 'static' }
  }

  let classes = data.classes?.length ? data.classes : await loadLabelMap()
  if (!classes.length) classes = Object.keys(data.per_class).sort()

  return { status: 'ok', data, classes, source: 'static' }
}

export interface ResolvedSplitEvaluation {
  hasHeldOutTest: boolean
  isOptimistic: boolean
  primaryAccuracy: number | undefined
  primaryMacroF1: number | undefined
  primarySplitLabel: string
  primaryTestSamples: number
  splitMode: string | undefined
  testSessions: string[]
  secondaryEval: EvalSummary | null
  secondaryTitle: string
  baselineSplitLabel: string
}

const SAME_SESSION_FALLBACK_LABEL =
  'same-session split, optimistic, not a real held-out test'

/**
 * Resolves primary vs secondary evaluation metrics strictly from metrics.json.
 * Promotes held-out test metrics when test_* sessions exist; otherwise pairs
 * any same-session accuracy with its evaluation_mode/label field.
 */
export function resolveSplitEvaluation(
  data: MetricsData
): ResolvedSplitEvaluation {
  const testSessions = data.split_details?.test_sessions ?? []
  const hasTestSessionPrefix = testSessions.some((session) =>
    /^test/i.test(session.trim())
  )
  const hasInvalidMode =
    data.evaluation_mode === 'same_session_split_not_valid'
  const hasHeldOutTest =
    !hasInvalidMode &&
    (hasTestSessionPrefix ||
      Boolean(data.has_own_webcam_test && !data.is_optimistic))

  const modeLabelFromFile =
    data.evaluation_label ??
    data.split_details?.label ??
    data.evaluation_mode ??
    data.evaluation_status

  const macroF1Values = Object.values(data.per_class).map((m) => m.f1)
  const computedMacroF1 = macroF1Values.length
    ? macroF1Values.reduce((sum, val) => sum + val, 0) / macroF1Values.length
    : undefined

  if (hasHeldOutTest && data.own_metrics) {
    const primaryLabel =
      data.own_metrics.label ?? modeLabelFromFile ?? 'Held-out own webcam sessions'
    return {
      hasHeldOutTest: true,
      isOptimistic: Boolean(data.is_optimistic),
      primaryAccuracy:
        data.own_metrics.accuracy ?? data.models.keras_mlp?.accuracy,
      primaryMacroF1:
        data.own_metrics.macro_f1 ??
        data.models.keras_mlp?.macro_f1 ??
        computedMacroF1,
      primarySplitLabel: primaryLabel,
      primaryTestSamples: data.own_metrics.test_samples ?? data.test_samples,
      splitMode: data.split_details?.mode,
      testSessions,
      secondaryEval: data.public_metrics ?? null,
      secondaryTitle: 'Public dataset split (secondary)',
      baselineSplitLabel: primaryLabel,
    }
  }

  if (data.own_metrics) {
    const sameSessionLabel = modeLabelFromFile || SAME_SESSION_FALLBACK_LABEL
    return {
      hasHeldOutTest: false,
      isOptimistic: true,
      primaryAccuracy:
        data.own_metrics.accuracy ?? data.models.keras_mlp?.accuracy,
      primaryMacroF1:
        data.own_metrics.macro_f1 ??
        data.models.keras_mlp?.macro_f1 ??
        computedMacroF1,
      primarySplitLabel:
        data.own_metrics.label ?? sameSessionLabel,
      primaryTestSamples: data.own_metrics.test_samples ?? data.test_samples,
      splitMode: data.split_details?.mode,
      testSessions,
      secondaryEval: data.public_metrics ?? null,
      secondaryTitle: 'Public images baseline (not the deployed model)',
      baselineSplitLabel: sameSessionLabel,
    }
  }

  const fallbackLabel = hasHeldOutTest
    ? modeLabelFromFile ?? 'Held-out evaluation split'
    : modeLabelFromFile ?? SAME_SESSION_FALLBACK_LABEL

  return {
    hasHeldOutTest,
    isOptimistic: !hasHeldOutTest || Boolean(data.is_optimistic),
    primaryAccuracy: data.models.keras_mlp?.accuracy,
    primaryMacroF1: data.models.keras_mlp?.macro_f1 ?? computedMacroF1,
    primarySplitLabel: fallbackLabel,
    primaryTestSamples: data.test_samples,
    splitMode: data.split_details?.mode,
    testSessions,
    secondaryEval: data.public_metrics ?? null,
    secondaryTitle: 'Public images baseline (not the deployed model)',
    baselineSplitLabel: fallbackLabel,
  }
}

export async function loadFigures(): Promise<FigureItem[]> {
  const base = import.meta.env.BASE_URL
  const checks = await Promise.all(
    FIGURE_CATALOG.map(async (item): Promise<FigureItem | null> => {
      const url = `${base}reports/figures/${item.filename}`
      try {
        const res = await fetch(url, { method: 'HEAD' })
        return res.ok ? { ...item, url } : null
      } catch { return null }
    })
  )
  return checks.filter((item): item is FigureItem => item !== null)
}

export interface SequenceMetricsData {
  evaluation_status: string
  has_held_out_test: boolean
  is_optimistic: boolean
  test_sessions?: string[]
  selected_model: string
  input_shape: [number, number]
  classes: string[]
  idle_label?: string
  train_takes: number
  train_takes_augmented?: number
  test_takes: number
  models?: {
    conv1d?: { accuracy: number; epochs?: number }
    gru?: { accuracy: number; epochs?: number }
  }
  held_out_accuracy: number | null
  accuracy: number
  mean_confidence_correct?: number
  mean_confidence_wrong?: number
  takes_per_word?: Record<string, number>
  per_class: Record<string, PerClassMetric>
  confusion_matrix?: number[][]
  top_confused_pairs?: ConfusedPair[]
}

export type LoadSequenceMetricsResult =
  | { status: 'ok'; data: SequenceMetricsData }
  | { status: 'missing' }
  | { status: 'error'; message: string }

export async function loadSequenceMetrics(): Promise<LoadSequenceMetricsResult> {
  const base = import.meta.env.BASE_URL
  try {
    const res = await fetch(`${base}reports/sequence_metrics.json`)
    if (!res.ok) return { status: 'missing' }
    const ct = res.headers.get('content-type') ?? ''
    if (ct.includes('text/html')) return { status: 'missing' }
    const text = await res.text()
    if (text.trimStart().startsWith('<')) return { status: 'missing' }
    const parsed = JSON.parse(text) as SequenceMetricsData
    if (!parsed || typeof parsed !== 'object' || !parsed.per_class || !Array.isArray(parsed.classes)) {
      return { status: 'error', message: 'Invalid sequence_metrics.json structure' }
    }
    return { status: 'ok', data: parsed }
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Failed to load sequence_metrics.json',
    }
  }
}
