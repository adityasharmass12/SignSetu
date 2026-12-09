import { motion, useReducedMotion } from 'framer-motion'
import { Clock } from '@phosphor-icons/react'
import { useNavigate } from 'react-router'
import { springSnappy } from '../../../design/motion'
import type { Prediction } from '../../../lib/classifier'
import type { WordClassifierMetadata } from '../../../lib/wordClassifier'
import {
  Button,
  Chip,
  EmptyState,
  Panel,
  ProgressBar,
  ProgressRing,
  Slider,
} from '../../../components/ui'

interface WordPredictionPanelProps {
  modelStatus: 'loading' | 'ready' | 'error'
  modelError?: string
  metadata: WordClassifierMetadata | null
  bufferFill: number
  seqLength: number
  framesWithHand: number
  minHandFrames: number
  top3: Prediction[]
  streak: number
  requiredHits: number
  inCooldown: boolean
  idleLabel: string
  threshold: number
  onThresholdChange: (value: number) => void
  showDebug: boolean
  inferenceMs: number
}

export function WordPredictionPanel({
  modelStatus,
  modelError,
  metadata,
  bufferFill,
  seqLength,
  framesWithHand,
  minHandFrames,
  top3,
  streak,
  requiredHits,
  inCooldown,
  idleLabel,
  threshold,
  onThresholdChange,
  showDebug,
  inferenceMs,
}: WordPredictionPanelProps) {
  const navigate = useNavigate()
  const reducedMotion = useReducedMotion()

  if (modelStatus === 'loading') {
    return (
      <Panel surface="paper" className="flex h-full flex-col justify-center p-6">
        <EmptyState
          surface="raised"
          loading
          icon={<Clock size={22} weight="regular" />}
          title="Checking Words model"
          description="Looking for the word sequence classifier under /model_seq/."
        />
      </Panel>
    )
  }

  if (modelStatus === 'error') {
    return (
      <Panel surface="paper" className="flex h-full flex-col justify-center p-6">
        <EmptyState
          surface="raised"
          icon={<Clock size={22} weight="regular" />}
          title="Words mode is coming soon"
          description="Words mode is coming soon. The model has not been trained yet."
          action={
            <Button variant="secondary" onClick={() => navigate('/collect')}>
              Record word takes
            </Button>
          }
        />
        {showDebug && modelError && (
          <p className="mt-4 border-t border-[var(--line)] pt-3 font-mono text-[11px] text-[var(--muted)]">
            {modelError}
          </p>
        )}
      </Panel>
    )
  }

  const gatePassed = framesWithHand >= minHandFrames
  const activeTop = gatePassed ? top3[0] : undefined
  const isIdle = activeTop?.label === idleLabel
  const displayWord = !gatePassed ? '--' : (activeTop?.label ?? '--')
  const displayConf = !gatePassed ? 0 : (activeTop?.confidence ?? 0)
  const progress = streak / requiredHits

  let statusNote = `Need hands in ${minHandFrames} of ${seqLength} frames`
  if (gatePassed) {
    if (inCooldown) {
      statusNote = 'Cooldown active before next word'
    } else if (isIdle) {
      statusNote = 'Idle motion ignored'
    } else if (streak > 0 && activeTop) {
      statusNote = `Confirming "${activeTop.label}" (${streak}/${requiredHits})`
    } else if (activeTop) {
      statusNote = 'Waiting for steady sign'
    }
  }

  return (
    <Panel surface="paper" className="flex h-full flex-col gap-5 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
            Detected word
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-2)]">{statusNote}</p>
        </div>
        <Chip tone="ok" className="shrink-0">
          {metadata ? `${metadata.numClasses} words` : 'Ready'}
        </Chip>
      </div>

      <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
          <motion.span
            key={displayWord}
            initial={reducedMotion ? false : { opacity: 0.4, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : springSnappy}
            className={`block truncate font-serif text-5xl italic ${
              gatePassed && activeTop && !isIdle && displayConf >= threshold
                ? 'text-[var(--accent)]'
                : 'text-[var(--ink)]'
            }`}
          >
            {displayWord}
          </motion.span>
        </div>

        <ProgressRing
          value={progress}
          size={64}
          stroke={4}
          tone="accent"
          label="Word confirmation progress"
        >
          {Math.round(progress * 100)}%
        </ProgressRing>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-medium text-[var(--ink-2)]">Confidence</span>
          <span className="font-mono text-sm font-medium tabular-nums text-[var(--ink)]">
            {(displayConf * 100).toFixed(1)}%
          </span>
        </div>
        <ProgressBar
          value={displayConf * 100}
          tone={displayConf >= threshold && !isIdle ? 'accent' : 'muted'}
        />
      </div>

      <div className="space-y-2">
        <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
          Top words
        </h3>
        {gatePassed && top3.length > 0 ? (
          <ol className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {top3.map((item, index) => (
              <li key={item.label} className="space-y-1.5 py-2">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={
                      index === 0 && item.label !== idleLabel
                        ? 'font-semibold text-[var(--ink)]'
                        : 'text-[var(--ink-2)]'
                    }
                  >
                    <span className="mr-2 font-mono text-[var(--muted)]">
                      0{index + 1}
                    </span>
                    {item.label}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--ink)]">
                    {(item.confidence * 100).toFixed(1)}%
                  </span>
                </div>
                <ProgressBar
                  value={item.confidence * 100}
                  tone={index === 0 && item.label !== idleLabel ? 'accent' : 'muted'}
                />
              </li>
            ))}
          </ol>
        ) : (
          <p className="border-y border-[var(--line)] py-4 text-xs text-[var(--muted)]">
            Buffer fill: {bufferFill}/{seqLength} ({framesWithHand} with hands).
          </p>
        )}
      </div>

      <div className="mt-auto border-t border-[var(--line)] pt-4">
        <Slider
          label="Word threshold"
          min={0.5}
          max={0.95}
          step={0.05}
          value={threshold}
          onChange={onThresholdChange}
        />
      </div>

      {showDebug && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-[var(--line)] pt-3 font-mono text-[11px] tabular-nums text-[var(--ink-2)]">
          <dt className="text-[var(--muted)]">Sequence shape</dt>
          <dd className="text-right">
            1 x {metadata?.seqLength ?? seqLength} x {metadata?.frameDim ?? 135}
          </dd>
          <dt className="text-[var(--muted)]">Inference</dt>
          <dd className="text-right">{inferenceMs.toFixed(2)} ms</dd>
        </dl>
      )}
    </Panel>
  )
}
