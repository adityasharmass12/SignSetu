import { motion, useReducedMotion } from 'framer-motion'
import { ArrowsClockwise, Hand, WarningCircle } from '@phosphor-icons/react'
import { springSnappy } from '../../../design/motion'
import type { ClassifierMetadata, Prediction } from '../../../lib/classifier'
import { isNoneLetter, requiresStrictTwoHands } from '../../../lib/lettersConfig'
import type { StablePrediction } from '../../../lib/smoothing'
import {
  Button,
  Chip,
  EmptyState,
  Panel,
  ProgressBar,
  ProgressRing,
  Slider,
} from '../../../components/ui'

interface PredictionPanelProps {
  modelStatus: 'loading' | 'ready' | 'error'
  modelError?: string
  onRetryModel?: () => void
  metadata: ClassifierMetadata | null
  handsDetected: number
  top3: Prediction[]
  stable: StablePrediction | null
  holdProgress: number
  holdMs?: number
  lockedLabel: string | null
  threshold: number
  onThresholdChange: (value: number) => void
  showDebug: boolean
  inferenceMs: number
  featureLength: number
  smootherCount: number
}

export function PredictionPanel({
  modelStatus,
  modelError,
  onRetryModel,
  metadata,
  handsDetected,
  top3,
  stable,
  holdProgress,
  holdMs = 700,
  lockedLabel,
  threshold,
  onThresholdChange,
  showDebug,
  inferenceMs,
  featureLength,
  smootherCount,
}: PredictionPanelProps) {
  const reducedMotion = useReducedMotion()
  const activeTop = handsDetected > 0 ? top3[0] : undefined
  const rawDisplayLabel =
    handsDetected === 0 ? '--' : (stable?.label ?? activeTop?.label ?? '--')
  const isNoSign = handsDetected > 0 && isNoneLetter(rawDisplayLabel)
  const displayLetter = isNoSign ? 'No sign' : rawDisplayLabel
  const displayConfidence =
    handsDetected === 0
      ? 0
      : (stable?.confidence ?? activeTop?.confidence ?? 0)
  const needsTwoHandsHint =
    handsDetected === 1 &&
    !isNoSign &&
    rawDisplayLabel !== '--' &&
    requiresStrictTwoHands(rawDisplayLabel)

  let statusNote = 'Show one or both hands to classify'
  if (modelStatus === 'loading') {
    statusNote = 'Loading classifier...'
  } else if (modelStatus === 'error') {
    statusNote = modelError || 'The recognition model failed to load.'
  } else if (handsDetected > 0) {
    if (isNoSign) {
      statusNote = 'No sign detected'
    } else if (needsTwoHandsHint) {
      statusNote = `Show both hands for "${displayLetter}"`
    } else if (lockedLabel && stable?.label === lockedLabel) {
      statusNote = `Committed "${lockedLabel}"`
    } else if (stable) {
      statusNote = `Holding "${stable.label}"`
    } else if (activeTop) {
      statusNote = 'Stabilizing sign'
    }
  }

  if (modelStatus === 'error') {
    return (
      <Panel surface="paper" className="flex h-full flex-col justify-center p-6">
        <EmptyState
          surface="raised"
          icon={<WarningCircle size={22} weight="regular" />}
          title="Classifier unavailable"
          description={modelError || 'Could not load the static letters ONNX model.'}
          action={
            onRetryModel && (
              <Button
                variant="primary"
                icon={<ArrowsClockwise size={15} weight="regular" />}
                onClick={onRetryModel}
              >
                Retry model load
              </Button>
            )
          }
        />
      </Panel>
    )
  }

  return (
    <Panel surface="paper" className="flex h-full flex-col gap-5 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
            Detected letter
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-2)]">{statusNote}</p>
        </div>
        <Chip tone={modelStatus === 'ready' ? 'ok' : 'neutral'} className="shrink-0">
          {modelStatus === 'ready' && metadata
            ? `${metadata.numClasses} classes`
            : 'Loading'}
        </Chip>
      </div>

      {/* (a) Detected letter (120px Instrument Serif italic) + (b) hold ring */}
      <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
          <motion.div
            key={displayLetter}
            initial={reducedMotion ? false : { opacity: 0.4, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : springSnappy}
          >
            {isNoSign ? (
              <span className="block font-sans text-2xl font-medium text-[var(--muted)]">
                No sign
              </span>
            ) : (
              <span
                className={`block font-serif italic leading-[0.88] tracking-[-0.03em] ${
                  stable
                    ? 'text-[var(--accent)]'
                    : rawDisplayLabel === '--'
                      ? 'text-[var(--muted)]'
                      : 'text-[var(--ink)]'
                }`}
                style={{ fontSize: 'clamp(4.75rem, 9vw, 7.5rem)' }}
              >
                {displayLetter}
              </span>
            )}
          </motion.div>
        </div>

        <div className="flex shrink-0 flex-col items-center gap-2 text-center">
          <ProgressRing
            value={isNoSign ? 0 : holdProgress}
            size={68}
            stroke={4}
            tone="accent"
            label="Hold to commit progress"
          >
            {Math.round((isNoSign ? 0 : holdProgress) * 100)}%
          </ProgressRing>
          <span className="text-[11px] text-[var(--muted)]">
            {isNoSign ? 'Hold reset' : `Hold ${(holdMs / 1000).toFixed(1)}s`}
          </span>
        </div>
      </div>

      {needsTwoHandsHint && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[var(--radius-chip)] border border-[var(--accent)] bg-[var(--paper-2)] px-3 py-2 text-xs text-[var(--ink)]"
        >
          <Hand size={15} weight="regular" className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span>Show both hands to confirm &ldquo;{displayLetter}&rdquo;.</span>
        </div>
      )}

      {/* (c) Confidence in Martian Mono + 2px bar */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-[var(--ink-2)]">Confidence</span>
          <span className="font-mono text-sm font-medium tabular-nums text-[var(--ink)]">
            {(displayConfidence * 100).toFixed(1)}%
          </span>
        </div>
        <div className="relative py-1">
          <ProgressBar
            value={displayConfidence * 100}
            tone={displayConfidence >= threshold ? 'accent' : 'muted'}
            label="Prediction confidence"
          />
          <span
            aria-hidden="true"
            className="absolute top-0 h-3 w-px bg-[var(--ink)]"
            style={{ left: `${threshold * 100}%` }}
            title={`Threshold: ${Math.round(threshold * 100)}%`}
          />
        </div>
      </div>

      {/* (d) Top 3 candidates as a plain ruled list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <h3 className="font-mono uppercase tracking-wider">Top candidates</h3>
          <span className="font-mono">Share</span>
        </div>
        {handsDetected > 0 && top3.length > 0 ? (
          <ol
            aria-live="polite"
            className="divide-y divide-[var(--line)] border-y border-[var(--line)]"
          >
            {top3.map((item, index) => {
              const name = isNoneLetter(item.label) ? 'No sign' : item.label
              return (
                <li key={item.label} className="space-y-1.5 py-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        index === 0
                          ? 'font-semibold text-[var(--ink)]'
                          : 'text-[var(--ink-2)]'
                      }
                    >
                      <span className="mr-2 font-mono text-[var(--muted)]">
                        0{index + 1}
                      </span>
                      {name}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--ink)]">
                      {(item.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                  <ProgressBar
                    value={item.confidence * 100}
                    tone={index === 0 ? 'accent' : 'muted'}
                  />
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="border-y border-[var(--line)] py-4 text-xs text-[var(--muted)]">
            Show a hand to rank live candidates.
          </p>
        )}
      </div>

      {/* (e) Stability threshold slider */}
      <div className="mt-auto border-t border-[var(--line)] pt-4">
        <Slider
          label="Stability threshold"
          value={threshold}
          min={0.5}
          max={0.95}
          step={0.05}
          onChange={onThresholdChange}
        />
      </div>

      {showDebug && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-[var(--line)] pt-3 font-mono text-[11px] tabular-nums text-[var(--ink-2)]">
          <dt className="text-[var(--muted)]">Feature length</dt>
          <dd className="text-right">{featureLength}</dd>
          <dt className="text-[var(--muted)]">Model input</dt>
          <dd className="text-right">{metadata?.inputSize ?? 'dynamic'}</dd>
          <dt className="text-[var(--muted)]">Inference</dt>
          <dd className="text-right">{inferenceMs.toFixed(2)} ms</dd>
          <dt className="text-[var(--muted)]">Smoothing window</dt>
          <dd className="text-right">{smootherCount} / 12</dd>
        </dl>
      )}
    </Panel>
  )
}
