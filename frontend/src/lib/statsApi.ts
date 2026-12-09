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
  test_samples: number
  mean_confidence_correct?: number
  mean_confidence_wrong?: number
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
  has_own_webcam_test?: boolean
  is_optimistic?: boolean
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
    random_forest?: { accuracy: number }
    hist_gradient_boosting?: { accuracy: number }
    sklearn_mlp?: { accuracy: number }
    keras_mlp?: {
      accuracy: number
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
  const d = data as MetricsData
  return (
    d !== null &&
    typeof d === 'object' &&
    'train_samples_raw' in d &&
    'test_samples' in d &&
    'models' in d &&
    'per_class' in d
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
