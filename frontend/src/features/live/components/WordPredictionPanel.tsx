import { motion, useReducedMotion } from 'framer-motion'
import { Activity } from 'lucide-react'
import type { Prediction } from '../../../lib/classifier'
import type { WordClassifierMetadata } from '../../../lib/wordClassifier'
import { springSnappy } from '../../../design/motion'
import { Chip, Panel, ProgressBar, ProgressRing, Slider } from '../../../components/ui'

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
  const reducedMotion = useReducedMotion()
  const gatePassed = framesWithHand >= minHandFrames
  const activeTop = gatePassed ? top3[0] : undefined
  const isIdle = activeTop?.label === idleLabel
  const displayWord = !gatePassed ? '--' : activeTop?.label ?? '--'
  const displayConf = !gatePassed ? 0 : activeTop?.confidence ?? 0
  const progress = streak / requiredHits

  let statusNote = `Need hands in ${minHandFrames} of ${seqLength} frames`
  if (modelStatus === 'loading') {
    statusNote = 'Loading word sequence model…'
  } else if (modelStatus === 'error') {
    statusNote = modelError || 'Word model unavailable'
  } else if (gatePassed) {
    if (inCooldown) {
      statusNote = 'Brief cooldown before this word can repeat'
    } else if (isIdle) {
      statusNote = 'Idle motion is ignored'
    } else if (streak > 0 && activeTop) {
      statusNote = `Confirming “${activeTop.label}” · ${streak}/${requiredHits}`
    } else if (activeTop) {
      statusNote = 'Waiting for a confident word'
    }
  }

  return (
    <Panel className="flex h-full flex-col gap-6 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight text-white">Word recognition</h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">{statusNote}</p>
        </div>
        <Chip
          tone={modelStatus === 'ready' ? 'ok' : modelStatus === 'error' ? 'err' : 'neutral'}
          className="shrink-0"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${modelStatus === 'ready' ? 'bg-[var(--ok)]' : modelStatus === 'error' ? 'bg-[var(--err)]' : 'bg-[var(--muted)]'}`} />
          {modelStatus === 'ready' && metadata
            ? `${metadata.numClasses} words`
            : modelStatus === 'error'
              ? 'Model error'
              : 'Loading'}
        </Chip>
      </div>

      <div className="flex items-center gap-4">
        <motion.div
          key={displayWord}
          initial={reducedMotion ? false : { opacity: 0.5, scale: 0.88, y: 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={springSnappy}
          aria-live="polite"
          className={`font-display flex min-h-24 min-w-28 max-w-[48%] items-center justify-center rounded-[1.4rem] border px-4 text-center text-xl font-semibold tracking-tight ${
            gatePassed && activeTop && !isIdle && displayConf >= threshold
              ? 'border-violet-300/25 bg-gradient-to-br from-violet-400/20 to-cyan-300/[0.07] text-white shadow-[0_0_40px_rgb(139_92_246/13%)]'
              : 'border-white/[0.08] bg-black/20 text-neutral-400'
          }`}
        >
          {displayWord}
        </motion.div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-400">Confidence</span>
            <span className="font-mono text-neutral-100">{(displayConf * 100).toFixed(1)}%</span>
          </div>
          <div className="relative">
            <ProgressBar
              value={displayConf * 100}
              tone={displayConf >= threshold && !isIdle ? 'accent' : 'muted'}
            />
            <span className="absolute -top-1.5 h-5 w-px bg-white/70" style={{ left: `${threshold * 100}%` }} title={`Threshold: ${Math.round(threshold * 100)}%`} />
          </div>
          <div className="flex items-center gap-2 text-[11px] text-neutral-500">
            <Activity size={13} className="text-violet-300" />
            {gatePassed ? `${framesWithHand}/${seqLength} frames contain hands` : `Filling sequence · ${bufferFill}/${seqLength}`}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Top words</h3>
          <span className="text-[10px] text-neutral-600">Live ranking</span>
        </div>
        {gatePassed && top3.length ? (
          <div className="space-y-3" aria-live="polite">
            {top3.map((item, index) => (
              <motion.div
                key={item.label}
                layout={!reducedMotion}
                initial={reducedMotion ? false : { opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...springSnappy, delay: reducedMotion ? 0 : index * 0.035 }}
                className="space-y-1.5"
              >
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className={index === 0 && item.label !== idleLabel ? 'font-medium text-neutral-100' : 'text-neutral-400'}>
                    <span className="mr-2 font-mono text-neutral-600">0{index + 1}</span>{item.label}
                  </span>
                  <span className="font-mono text-neutral-300">{(item.confidence * 100).toFixed(1)}%</span>
                </div>
                <ProgressBar
                  value={item.confidence * 100}
                  className="h-1.5"
                  tone={index === 0 && item.label !== idleLabel ? 'accent' : 'muted'}
                />
              </motion.div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-white/[0.08] px-3 py-4 text-xs text-neutral-500">
            {modelStatus === 'error'
              ? 'Train the sequence model to enable live word predictions.'
              : 'Hold your hands in view while the sequence buffer fills.'}
          </p>
        )}
      </div>

      <div className="mt-auto flex items-center gap-4 border-t border-white/[0.07] pt-5">
        <ProgressRing value={progress} size={62} stroke={4} label="Word confirmation progress">
          <span className="font-mono text-[10px] text-neutral-200">{Math.round(progress * 100)}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-neutral-200">Confirm word</p>
          <p className="mt-1 text-[11px] text-neutral-500">A confident prediction needs {requiredHits} consistent checks.</p>
        </div>
        <div className="w-[38%] min-w-28">
          <Slider
            label="Word threshold"
            min={0.5}
            max={0.95}
            step={0.05}
            value={threshold}
            onChange={onThresholdChange}
          />
        </div>
      </div>

      {showDebug && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.07] bg-black/20 p-3 font-mono text-[10px] text-neutral-400">
          <span>Buffer fill</span><span className="text-right text-neutral-200">{bufferFill} / {seqLength} ({framesWithHand} hand)</span>
          <span>Sequence input</span><span className="text-right text-neutral-200">1 × {metadata?.seqLength ?? seqLength} × {metadata?.frameDim ?? 135}</span>
          <span>Inference</span><span className="text-right text-neutral-200">{inferenceMs.toFixed(2)} ms</span>
        </div>
      )}
    </Panel>
  )
}
