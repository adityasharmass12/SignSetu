import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { Bug } from '@phosphor-icons/react'
import { useSearchParams } from 'react-router'
import {
  LiveSessionPanel,
  type ConfidencePoint,
  type SessionCommitEntry,
} from './components/LiveSessionPanel'
import { PredictionPanel } from './components/PredictionPanel'
import { SentenceBar } from './components/SentenceBar'
import { SettingsDrawer } from './components/SettingsDrawer'
import { WebcamView } from './components/WebcamView'
import { DEV_TOOLS, ENABLE_WORDS } from '../../config/flags'
import { Button, Chip, Panel, Tabs, Tooltip } from '../../components/ui'
import {
  classifyFeatures,
  initClassifier,
  type ClassifierMetadata,
  type Prediction,
} from '../../lib/classifier'
import { LetterCommitController } from '../../lib/letterCommit'
import { isNoneLetter, requiresStrictTwoHands } from '../../lib/lettersConfig'
import {
  buildSequence,
  extractFrameFeatures,
  frameHasHand,
  IDLE_WORD_LABEL,
  SEQUENCE_FPS,
  SEQUENCE_LENGTH,
} from '../../lib/sequenceFeatures'
import {
  loadOnboardingDismissed,
  loadSettings,
  saveOnboardingDismissed,
  saveSettings,
  type AppSettings,
} from '../../lib/settings'
import { PredictionSmoother, type StablePrediction } from '../../lib/smoothing'
import type { WordClassifierMetadata } from '../../lib/wordClassifier'
import { WordCommitController } from '../../lib/wordCommit'

const WordPredictionPanel =
  import.meta.env.VITE_ENABLE_WORDS === 'true' && ENABLE_WORDS
    ? lazy(() =>
        import('./components/WordPredictionPanel').then((m) => ({
          default: m.WordPredictionPanel,
        }))
      )
    : null

const FIRST_LOAD_CACHE_KEY = 'signsetu.assetsCached.v1'

function readFirstLoadFlag(): boolean {
  try {
    return window.localStorage.getItem(FIRST_LOAD_CACHE_KEY) !== '1'
  } catch {
    return true
  }
}

const MIN_INFERENCE_INTERVAL_MS = 66
const WORD_SAMPLE_INTERVAL_MS = 1000 / SEQUENCE_FPS
const WORD_INFERENCE_STRIDE = 5
const WORD_REQUIRED_HITS = 3
const WORD_COOLDOWN_MS = 1500
const CHART_SYNC_INTERVAL_MS = 200
const ROLLING_WINDOW_MS = 10_000
const NO_HAND_RESET_STREAK = 5

function formatTime(tsMs: number): string {
  const d = new Date(tsMs)
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function LivePage() {
  const [mode, setMode] = useState<'letters' | 'words'>('letters')
  const [searchParams, setSearchParams] = useSearchParams()
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [settingsOpen, setSettingsOpen] = useState<boolean>(
    () => searchParams.get('settings') === '1'
  )
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() =>
    loadOnboardingDismissed()
  )

  // Letters state
  const [modelStatus, setModelStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  )
  const [modelError, setModelError] = useState<string>('')
  const [modelRetryCount, setModelRetryCount] = useState<number>(0)
  const [metadata, setMetadata] = useState<ClassifierMetadata | null>(null)
  const [handsDetected, setHandsDetected] = useState<number>(0)
  const [top3, setTop3] = useState<Prediction[]>([])
  const [stable, setStable] = useState<StablePrediction | null>(null)
  const [holdProgress, setHoldProgress] = useState<number>(0)
  const [lockedLabel, setLockedLabel] = useState<string | null>(null)
  const [inferenceMs, setInferenceMs] = useState<number>(0)
  const [featureLength, setFeatureLength] = useState<number>(0)
  const [smootherCount, setSmootherCount] = useState<number>(0)

  // Words state
  const [wordModelStatus, setWordModelStatus] = useState<
    'loading' | 'ready' | 'error'
  >('loading')
  const [wordModelError, setWordModelError] = useState<string>('')
  const [wordMeta, setWordMeta] = useState<WordClassifierMetadata | null>(null)
  const [wordBufferFill, setWordBufferFill] = useState<number>(0)
  const [wordHandFrames, setWordHandFrames] = useState<number>(0)
  const [wordTop3, setWordTop3] = useState<Prediction[]>([])
  const [wordStreak, setWordStreak] = useState<number>(0)
  const [wordInCooldown, setWordInCooldown] = useState<boolean>(false)
  const [wordInferenceMs, setWordInferenceMs] = useState<number>(0)
  const [trackerStatus, setTrackerStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  )
  const [isFirstLoad] = useState<boolean>(() => readFirstLoadFlag())

  useEffect(() => {
    const openFromQuery = searchParams.get('settings') === '1'
    if (openFromQuery) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('settings')
      setSearchParams(nextParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  useEffect(() => {
    const openSettings = () => setSettingsOpen(true)
    window.addEventListener('signsetu:open-settings', openSettings)
    return () => window.removeEventListener('signsetu:open-settings', openSettings)
  }, [])

  // Shared sentence & session monitor state
  const [sentence, setSentence] = useState<string>('')
  const [confidenceSeries, setConfidenceSeries] = useState<ConfidencePoint[]>(
    []
  )
  const [sessionHistory, setSessionHistory] = useState<SessionCommitEntry[]>([])
  const [avgInferenceMs, setAvgInferenceMs] = useState<number>(0)

  const modeRef = useRef<'letters' | 'words'>(mode)
  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  const smootherRef = useRef(
    new PredictionSmoother({
      windowSize: 12,
      confidenceThreshold: settings.letterConfidenceThreshold,
      minSamples: 5,
    })
  )
  const commitRef = useRef(new LetterCommitController(settings.letterHoldMs))
  const inFlightRef = useRef(false)
  const lastInferenceAtRef = useRef(0)
  const noHandStreakRef = useRef(0)
  const modelReadyRef = useRef(false)

  // Words refs
  const wordClassifierModuleRef = useRef<typeof import('../../lib/wordClassifier') | null>(
    null
  )
  const wordModelReadyRef = useRef(false)
  const wordModelUnavailableRef = useRef(false)
  const wordInFlightRef = useRef(false)
  const wordBufferRef = useRef<Float32Array[]>([])
  const wordLastSampleAtRef = useRef(0)
  const wordSampleStepRef = useRef(0)
  const wordCommitRef = useRef(
    new WordCommitController({
      requiredHits: WORD_REQUIRED_HITS,
      cooldownMs: WORD_COOLDOWN_MS,
      idleLabel: IDLE_WORD_LABEL,
    })
  )
  const wordThresholdRef = useRef(settings.wordConfidenceThreshold)

  useEffect(() => {
    smootherRef.current.setConfidenceThreshold(settings.letterConfidenceThreshold)
    commitRef.current.setHoldMs(settings.letterHoldMs)
    wordThresholdRef.current = settings.wordConfidenceThreshold
    saveSettings(settings)
  }, [settings])

  const confidenceBufferRef = useRef<ConfidencePoint[]>([])
  const displayedHandsRef = useRef(0)
  const displayedFeatureLengthRef = useRef(0)
  const displayedWordBufferFillRef = useRef(0)
  const displayedWordHandFramesRef = useRef(0)
  const lastChartSyncRef = useRef(0)
  const inferenceSumRef = useRef(0)
  const inferenceCountRef = useRef(0)
  const commitIdRef = useRef(1)

  useEffect(() => {
    let mounted = true
    initClassifier()
      .then((meta) => {
        if (!mounted) return
        setMetadata(meta)
        setModelStatus('ready')
        setModelError('')
        modelReadyRef.current = true
      })
      .catch((err) => {
        if (!mounted) return
        setModelStatus('error')
        setModelError(
          err instanceof Error ? err.message : 'Failed to load ONNX model'
        )
      })
    return () => {
      mounted = false
    }
  }, [modelRetryCount])

  useEffect(() => {
    if (modelStatus === 'ready' && trackerStatus === 'ready') {
      try {
        window.localStorage.setItem(FIRST_LOAD_CACHE_KEY, '1')
      } catch {
        // Ignore storage errors in restricted environments.
      }
    }
  }, [modelStatus, trackerStatus])

  useEffect(() => {
    if (
      import.meta.env.VITE_ENABLE_WORDS !== 'true' ||
      !ENABLE_WORDS ||
      mode !== 'words' ||
      wordModelReadyRef.current ||
      wordModelUnavailableRef.current
    ) {
      return
    }
    let mounted = true
    import('../../lib/wordClassifier')
      .then(async (mod) => {
        wordClassifierModuleRef.current = mod
        const meta = await mod.initWordClassifier()
        if (!mounted) return
        setWordMeta(meta)
        setWordModelStatus('ready')
        wordModelReadyRef.current = true
      })
      .catch((err) => {
        if (!mounted) return
        wordModelUnavailableRef.current = true
        setWordModelStatus('error')
        setWordModelError(
          err instanceof Error ? err.message : 'Failed to load word model'
        )
      })
    return () => {
      mounted = false
    }
  }, [mode])

  const handleRetryModel = useCallback(() => {
    modelReadyRef.current = false
    setModelStatus('loading')
    setModelError('')
    setModelRetryCount((c) => c + 1)
  }, [])

  const recordChartPoint = useCallback(
    (label: string, confidence: number, infMs: number) => {
      inferenceSumRef.current += infMs
      inferenceCountRef.current += 1
      const nowWall = Date.now()
      confidenceBufferRef.current.push({
        timeMs: nowWall,
        timeLabel: formatTime(nowWall),
        confidencePct: Math.round(confidence * 1000) / 10,
        label,
      })
      const cutoff = nowWall - ROLLING_WINDOW_MS
      confidenceBufferRef.current = confidenceBufferRef.current.filter(
        (pt) => pt.timeMs >= cutoff
      )

      if (nowWall - lastChartSyncRef.current >= CHART_SYNC_INTERVAL_MS) {
        lastChartSyncRef.current = nowWall
        setConfidenceSeries([...confidenceBufferRef.current])
        if (inferenceCountRef.current > 0) {
          setAvgInferenceMs(inferenceSumRef.current / inferenceCountRef.current)
        }
      }
    },
    []
  )

  const handleLetterThresholdChange = useCallback((value: number) => {
    setSettings((prev) => ({ ...prev, letterConfidenceThreshold: value }))
  }, [])

  const handleWordThresholdChange = useCallback((value: number) => {
    setSettings((prev) => ({ ...prev, wordConfidenceThreshold: value }))
  }, [])

  const handleToggleDebug = useCallback(() => {
    setSettings((prev) => ({ ...prev, showDebug: !prev.showDebug }))
  }, [])

  const handleDismissOnboarding = useCallback(() => {
    setOnboardingDismissed(true)
    saveOnboardingDismissed(true)
  }, [])

  const handleFeatures = useCallback(
    (features: Float32Array, detected: number) => {
      if (modeRef.current !== 'letters') return

      const previousHands = displayedHandsRef.current
      if (displayedHandsRef.current !== detected) {
        displayedHandsRef.current = detected
        setHandsDetected(detected)
      }
      if (displayedFeatureLengthRef.current !== features.length) {
        displayedFeatureLengthRef.current = features.length
        setFeatureLength(features.length)
      }

      if (detected === 0) {
        noHandStreakRef.current += 1
        if (noHandStreakRef.current === NO_HAND_RESET_STREAK) {
          smootherRef.current.reset()
          setSmootherCount(0)
        }
        if (previousHands > 0) {
          const commitState = commitRef.current.update(performance.now(), 0, null)
          setTop3([])
          setStable(null)
          setHoldProgress(commitState.holdProgress)
          setLockedLabel(commitState.lockedLabel)
        }
        return
      }

      noHandStreakRef.current = 0
      if (!modelReadyRef.current || inFlightRef.current) return

      const nowPerf = performance.now()
      if (nowPerf - lastInferenceAtRef.current < MIN_INFERENCE_INTERVAL_MS) return

      lastInferenceAtRef.current = nowPerf
      inFlightRef.current = true
      const featuresCopy = new Float32Array(features)

      classifyFeatures(featuresCopy)
        .then((res) => {
          if (modeRef.current !== 'letters') return
          setTop3(res.top3)
          setInferenceMs(res.inferenceMs)

          const top = res.top3[0]
          const isTopNone = Boolean(top && isNoneLetter(top.label))
          if (top) {
            smootherRef.current.push(top.label, top.confidence)
            recordChartPoint(top.label, top.confidence, res.inferenceMs)
          }

          const nextStable = isTopNone
            ? null
            : smootherRef.current.getStablePrediction()
          const safeStable =
            nextStable && !isNoneLetter(nextStable.label) ? nextStable : null
          setStable(safeStable)
          setSmootherCount(smootherRef.current.getWindowCount())

          const candidateLabel = safeStable?.label ?? null
          const blockedTwoHand =
            detected === 1 &&
            candidateLabel !== null &&
            requiresStrictTwoHands(candidateLabel)

          const commitState = commitRef.current.update(
            performance.now(),
            detected,
            isTopNone || blockedTwoHand ? null : candidateLabel
          )
          setHoldProgress(commitState.holdProgress)
          setLockedLabel(commitState.lockedLabel)

          if (
            commitState.committedLetter &&
            !isNoneLetter(commitState.committedLetter)
          ) {
            const committedConf = safeStable?.confidence ?? top?.confidence ?? 0
            setSentence((prev) => prev + commitState.committedLetter)
            setSessionHistory((prev) => [
              {
                id: commitIdRef.current++,
                label: commitState.committedLetter!,
                confidence: committedConf,
                timeLabel: formatTime(Date.now()),
              },
              ...prev,
            ])
          }
        })
        .catch(() => {})
        .finally(() => {
          inFlightRef.current = false
        })
    },
    [recordChartPoint]
  )

  const handleLandmarks = useCallback(
    (landmarks: NormalizedLandmark[][], detected: number) => {
      if (
        !ENABLE_WORDS ||
        modeRef.current !== 'words' ||
        wordModelUnavailableRef.current
      ) {
        return
      }
      if (displayedHandsRef.current !== detected) {
        displayedHandsRef.current = detected
        setHandsDetected(detected)
      }

      const nowPerf = performance.now()
      if (nowPerf - wordLastSampleAtRef.current < WORD_SAMPLE_INTERVAL_MS) return
      wordLastSampleAtRef.current = nowPerf

      const seqLen = wordMeta?.seqLength ?? SEQUENCE_LENGTH
      const minHandFrames = Math.ceil(seqLen * 0.5)

      const frameVec = extractFrameFeatures(landmarks)
      const buf = wordBufferRef.current
      buf.push(frameVec)
      if (buf.length > seqLen) {
        buf.shift()
      }

      let handsCount = 0
      for (const f of buf) {
        if (frameHasHand(f)) handsCount += 1
      }
      if (displayedWordBufferFillRef.current !== buf.length) {
        displayedWordBufferFillRef.current = buf.length
        setWordBufferFill(buf.length)
      }
      if (displayedWordHandFramesRef.current !== handsCount) {
        displayedWordHandFramesRef.current = handsCount
        setWordHandFrames(handsCount)
      }

      wordSampleStepRef.current += 1
      if (wordSampleStepRef.current % WORD_INFERENCE_STRIDE !== 0) return

      if (handsCount < minHandFrames) {
        wordCommitRef.current.update(nowPerf, null, 0, wordThresholdRef.current)
        setWordTop3((prev) => (prev.length === 0 ? prev : []))
        setWordStreak(0)
        return
      }

      const wordClassifier = wordClassifierModuleRef.current
      if (!wordModelReadyRef.current || wordInFlightRef.current || !wordClassifier) {
        return
      }

      const built = buildSequence(buf, seqLen)
      wordInFlightRef.current = true

      wordClassifier
        .classifyWordSequence(built.data)
        .then((res) => {
          if (modeRef.current !== 'words') return
          setWordTop3(res.top3)
          setWordInferenceMs(res.inferenceMs)

          const top = res.top3[0]
          if (top) {
            recordChartPoint(top.label, top.confidence, res.inferenceMs)
          }

          const state = wordCommitRef.current.update(
            performance.now(),
            top?.label ?? null,
            top?.confidence ?? 0,
            wordThresholdRef.current
          )
          setWordStreak(state.streak)
          setWordInCooldown(state.inCooldown)

          if (state.committedWord) {
            const committedConf = top?.confidence ?? 0
            setSentence((prev) => {
              const trimmed = prev.trimEnd()
              return trimmed
                ? `${trimmed} ${state.committedWord}`
                : state.committedWord!
            })
            setSessionHistory((prev) => [
              {
                id: commitIdRef.current++,
                label: state.committedWord!,
                confidence: committedConf,
                timeLabel: formatTime(Date.now()),
              },
              ...prev,
            ])
          }
        })
        .catch(() => {})
        .finally(() => {
          wordInFlightRef.current = false
        })
    },
    [recordChartPoint, wordMeta]
  )

  const handleSpace = useCallback(() => {
    setSentence((prev) => (prev.endsWith(' ') || prev === '' ? prev : prev + ' '))
  }, [])

  const handleBackspace = useCallback(() => {
    setSentence((prev) => prev.slice(0, -1))
  }, [])

  const handleClear = useCallback(() => {
    setSentence('')
    commitRef.current.reset()
    smootherRef.current.reset()
    wordCommitRef.current.reset()
    setSmootherCount(0)
    setHoldProgress(0)
    setLockedLabel(null)
    setWordStreak(0)
  }, [])

  const handleClearSession = useCallback(() => {
    confidenceBufferRef.current = []
    inferenceSumRef.current = 0
    inferenceCountRef.current = 0
    setConfidenceSeries([])
    setSessionHistory([])
    setAvgInferenceMs(0)
  }, [])

  const activeSeqLen = wordMeta?.seqLength ?? SEQUENCE_LENGTH
  const activeMinHandFrames = Math.ceil(activeSeqLen * 0.5)

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-6 md:flex-row md:items-end">
        <div className="space-y-2">
          <Chip>On-device webcam recognition</Chip>
          <h1 className="font-display text-3xl font-semibold text-[var(--ink)] sm:text-4xl">
            Live sign recognition
          </h1>
          <p className="max-w-xl text-sm text-[var(--ink-2)]">
            Hold a static Indian Sign Language sign in frame. All video processing runs in your browser.
          </p>
        </div>

        {(ENABLE_WORDS || DEV_TOOLS) && (
          <div className="flex flex-wrap items-center gap-3">
            {ENABLE_WORDS && (
              <Tabs<'letters' | 'words'>
                label="Recognition mode"
                value={mode}
                onChange={(nextMode) => setMode(nextMode)}
                items={[
                  { id: 'letters', label: 'Letters' },
                  { id: 'words', label: 'Words' },
                ]}
              />
            )}
            {DEV_TOOLS && (
              <Tooltip
                align="end"
                content={
                  settings.showDebug
                    ? 'Hide diagnostic readout'
                    : 'Show diagnostic readout'
                }
              >
                <Button
                  size="sm"
                  variant="secondary"
                  active={settings.showDebug}
                  onClick={handleToggleDebug}
                  aria-pressed={settings.showDebug}
                  icon={<Bug size={15} weight="regular" />}
                >
                  Debug
                </Button>
              </Tooltip>
            )}
          </div>
        )}
      </section>

      {!onboardingDismissed && (
        <Panel
          surface="raised"
          role="region"
          aria-label="Quick start guide"
          className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
        >
          <p className="text-xs leading-relaxed text-[var(--ink-2)]">
            Keep hands about 50 cm from the camera with even lighting. Hold a sign steady to commit a letter. Video never leaves your browser.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleDismissOnboarding}
            className="shrink-0 self-start sm:self-center"
          >
            Dismiss
          </Button>
        </Panel>
      )}

      {/* Desktop: 7-column camera stage left, 5-column reading panel right */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <WebcamView
            onFeatures={handleFeatures}
            onLandmarks={handleLandmarks}
            onStatusChange={setTrackerStatus}
            mirrorView={settings.mirrorView}
            showLandmarks={settings.showLandmarks}
            committing={holdProgress >= 0.92}
            modelStatus={modelStatus}
            isFirstLoad={isFirstLoad}
          />
        </div>
        <div className="lg:col-span-5">
          {!ENABLE_WORDS || mode === 'letters' || !WordPredictionPanel ? (
            <PredictionPanel
              modelStatus={modelStatus}
              modelError={modelError}
              onRetryModel={handleRetryModel}
              metadata={metadata}
              handsDetected={handsDetected}
              top3={top3}
              stable={stable}
              holdProgress={holdProgress}
              holdMs={settings.letterHoldMs}
              lockedLabel={lockedLabel}
              threshold={settings.letterConfidenceThreshold}
              onThresholdChange={handleLetterThresholdChange}
              showDebug={DEV_TOOLS && settings.showDebug}
              inferenceMs={inferenceMs}
              featureLength={featureLength}
              smootherCount={smootherCount}
            />
          ) : (
            <Suspense
              fallback={
                <Panel surface="paper" className="flex h-full items-center justify-center p-6">
                  <p className="text-sm text-[var(--muted)]">Loading...</p>
                </Panel>
              }
            >
              <WordPredictionPanel
                modelStatus={wordModelStatus}
                modelError={wordModelError}
                metadata={wordMeta}
                bufferFill={wordBufferFill}
                seqLength={activeSeqLen}
                framesWithHand={wordHandFrames}
                minHandFrames={activeMinHandFrames}
                top3={wordTop3}
                streak={wordStreak}
                requiredHits={WORD_REQUIRED_HITS}
                inCooldown={wordInCooldown}
                idleLabel={IDLE_WORD_LABEL}
                threshold={settings.wordConfidenceThreshold}
                onThresholdChange={handleWordThresholdChange}
                showDebug={DEV_TOOLS && settings.showDebug}
                inferenceMs={wordInferenceMs}
              />
            </Suspense>
          )}
        </div>
      </div>

      <SentenceBar
        sentence={sentence}
        voiceEnabled={settings.voiceEnabled}
        voiceLang={settings.voiceLang}
        onSpace={handleSpace}
        onBackspace={handleBackspace}
        onClear={handleClear}
      />

      <LiveSessionPanel
        confidenceSeries={confidenceSeries}
        threshold={
          mode === 'letters'
            ? settings.letterConfidenceThreshold
            : settings.wordConfidenceThreshold
        }
        history={sessionHistory}
        avgInferenceMs={avgInferenceMs}
        onClearSession={handleClearSession}
      />

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  )
}
