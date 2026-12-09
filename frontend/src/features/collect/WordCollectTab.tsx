import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { AlertCircle, Camera, Download, Play, Search, Trash2, Upload, X } from 'lucide-react'
import { Badge, Button, GlassCard, ProgressRing } from '../../components/ui'
import {
  apiCollectSequencesBulk,
  apiDeleteLastSequences,
  apiExportSequencesCSV,
  type SequencePayload,
} from '../../lib/api'
import { getCameraErrorMessage } from '../../lib/cameraError'
import { getHandLandmarker } from '../../lib/handLandmarker'
import { HAND_FEATURE_SIZE } from '../../lib/normalize'
import {
  extractFrameFeatures,
  FRAME_FEATURE_SIZE,
  IDLE_WORD_LABEL,
  SEQUENCE_FPS,
  SEQUENCE_LENGTH,
  WORD_LABELS,
} from '../../lib/sequenceFeatures'

const FRAME_INTERVAL_MS = 1000 / SEQUENCE_FPS
const MIN_HAND_COVERAGE_RATIO = 0.7
const BACKEND_BATCH_SIZE = 50
const TARGET_WORD_TAKES = 50
const STORAGE_TAKES_KEY = 'signsetu_word_takes_v1'
const STORAGE_WORD_SESSION_KEY = 'signsetu_word_session_v1'

interface StoredWordTake {
  id: number
  word: string
  session_name: string
  n_frames: number
  frame_dim: number
  frames: number[][]
  uploaded: boolean
}

interface PendingTake {
  word: string
  session_name: string
  frames: number[][]
  framesWithHand: number
}

type CapturePhase = 'idle' | 'countdown' | 'capturing' | 'review'

function loadStoredTakes(): StoredWordTake[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_TAKES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (t): t is StoredWordTake =>
        t &&
        typeof t.word === 'string' &&
        typeof t.session_name === 'string' &&
        t.n_frames === SEQUENCE_LENGTH &&
        t.frame_dim === FRAME_FEATURE_SIZE &&
        Array.isArray(t.frames) &&
        t.frames.length === SEQUENCE_LENGTH
    )
  } catch {
    return []
  }
}

function saveStoredTakes(takes: StoredWordTake[]): boolean {
  try {
    sessionStorage.setItem(STORAGE_TAKES_KEY, JSON.stringify(takes))
    return true
  } catch {
    return false
  }
}

function drawLiveOverlay(
  ctx: CanvasRenderingContext2D,
  hands: NormalizedLandmark[][],
  width: number,
  height: number
) {
  ctx.clearRect(0, 0, width, height)
  for (const landmarks of hands) {
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
      const a = landmarks[start]
      const b = landmarks[end]
      if (!a || !b) continue
      ctx.moveTo(a.x * width, a.y * height)
      ctx.lineTo(b.x * width, b.y * height)
    }
    ctx.stroke()

    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i]
      ctx.beginPath()
      ctx.arc(lm.x * width, lm.y * height, i === 0 ? 5 : 3.5, 0, Math.PI * 2)
      ctx.fillStyle = i === 0 ? '#c4b5fd' : '#7c3aed'
      ctx.fill()
    }
  }
}

function drawFrameReplay(
  ctx: CanvasRenderingContext2D,
  frame: number[],
  width: number,
  height: number
) {
  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, width, height)

  const scalePx = Math.min(width, height) * 0.22
  const trajOffset = HAND_FEATURE_SIZE * 2 + 5

  for (let slot = 0; slot < 2; slot++) {
    const base = slot * HAND_FEATURE_SIZE
    let normSq = 0
    for (let i = 0; i < HAND_FEATURE_SIZE; i++) {
      const v = frame[base + i] ?? 0
      normSq += v * v
    }
    if (normSq <= 1e-8) continue

    const wx = (frame[trajOffset + slot * 2] || (slot === 0 ? 0.35 : 0.65)) * width
    const wy = (frame[trajOffset + slot * 2 + 1] || 0.6) * height

    const pts: Array<{ x: number; y: number }> = []
    for (let i = 0; i < 21; i++) {
      const x = wx + (frame[base + i * 3] ?? 0) * scalePx
      const y = wy + (frame[base + i * 3 + 1] ?? 0) * scalePx
      pts.push({ x, y })
    }

    ctx.strokeStyle = slot === 0 ? 'rgba(167, 139, 250, 0.9)' : 'rgba(34, 211, 238, 0.9)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
      const a = pts[start]
      const b = pts[end]
      if (!a || !b) continue
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    ctx.stroke()

    for (let i = 0; i < pts.length; i++) {
      ctx.beginPath()
      ctx.arc(pts[i].x, pts[i].y, i === 0 ? 5 : 3, 0, Math.PI * 2)
      ctx.fillStyle = slot === 0 ? '#a78bfa' : '#22d3ee'
      ctx.fill()
    }
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

export function WordCollectTab() {
  const [sessionName, setSessionName] = useState<string>(() => {
    try {
      return sessionStorage.getItem(STORAGE_WORD_SESSION_KEY) || 'words_s1'
    } catch {
      return 'words_s1'
    }
  })
  const [selectedWord, setSelectedWord] = useState<string>(WORD_LABELS[0] ?? 'hello')
  const [wordSearch, setWordSearch] = useState<string>('')
  const [takes, setTakes] = useState<StoredWordTake[]>(() => loadStoredTakes())
  const [phase, setPhase] = useState<CapturePhase>('idle')
  const [countdown, setCountdown] = useState<number>(3)
  const [capturedCount, setCapturedCount] = useState<number>(0)
  const [pendingTake, setPendingTake] = useState<PendingTake | null>(null)
  const [replayFrameIdx, setReplayFrameIdx] = useState<number>(0)
  const [nHands, setNHands] = useState<number>(0)
  const [cameraReady, setCameraReady] = useState<boolean>(false)
  const [lastError, setLastError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('Ready to record takes')
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const replayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const animFrameRef = useRef<number>(0)
  const takesRef = useRef<StoredWordTake[]>(takes)
  const nextIdRef = useRef<number>(
    takes.reduce((max, t) => Math.max(max, t.id), 0) + 1
  )

  const phaseRef = useRef<CapturePhase>('idle')
  const captureFramesRef = useRef<number[][]>([])
  const captureHandsRef = useRef<number>(0)
  const lastCaptureAtRef = useRef<number>(0)
  const selectedWordRef = useRef<string>(selectedWord)
  const sessionNameRef = useRef<string>(sessionName)

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    selectedWordRef.current = selectedWord
  }, [selectedWord])

  useEffect(() => {
    sessionNameRef.current = sessionName
    try {
      sessionStorage.setItem(STORAGE_WORD_SESSION_KEY, sessionName)
    } catch {
      // ignore
    }
  }, [sessionName])

  const updateTakes = useCallback(
    (updater: (prev: StoredWordTake[]) => StoredWordTake[]) => {
      setTakes((prev) => {
        const next = updater(prev)
        takesRef.current = next
        const ok = saveStoredTakes(next)
        if (!ok) {
          setLastError('sessionStorage quota reached; keeping takes in memory.')
        }
        return next
      })
    },
    []
  )

  // Camera + live MediaPipe detection loop
  useEffect(() => {
    let active = true
    let stream: MediaStream | null = null
    let lastVideoTime = -1

    async function init() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setLastError('Camera API is not supported in this browser or context.')
        return
      }

      try {
        const [landmarker, mediaStream] = await Promise.all([
          getHandLandmarker(),
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          }),
        ])

        if (!active) {
          mediaStream.getTracks().forEach((t) => t.stop())
          return
        }

        stream = mediaStream
        const video = videoRef.current
        if (!video) return
        video.srcObject = mediaStream
        await video.play()
        if (!active) return
        setCameraReady(true)

        const loop = () => {
          if (!active) return
          const canvas = canvasRef.current
          if (video.readyState >= 2 && canvas) {
            if (
              canvas.width !== video.videoWidth ||
              canvas.height !== video.videoHeight
            ) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
            }

            const now = performance.now()
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime
              const results = landmarker.detectForVideo(video, now)
              const ctx = canvas.getContext('2d')
              if (ctx) {
                drawLiveOverlay(ctx, results.landmarks, canvas.width, canvas.height)
              }

              const detected = Math.min(results.landmarks.length, 2)
              setNHands(detected)

              if (
                phaseRef.current === 'capturing' &&
                now - lastCaptureAtRef.current >= FRAME_INTERVAL_MS
              ) {
                lastCaptureAtRef.current = now
                const frameVec = extractFrameFeatures(results.landmarks)
                const rounded = Array.from(
                  frameVec,
                  (v) => Math.round(v * 1e6) / 1e6
                )
                captureFramesRef.current.push(rounded)
                if (detected > 0) {
                  captureHandsRef.current += 1
                }

                const collected = captureFramesRef.current.length
                setCapturedCount(collected)

                if (collected >= SEQUENCE_LENGTH) {
                  const completedFrames = captureFramesRef.current.slice(
                    0,
                    SEQUENCE_LENGTH
                  )
                  const handsFrames = captureHandsRef.current
                  phaseRef.current = 'review'
                  setPhase('review')
                  setPendingTake({
                    word: selectedWordRef.current,
                    session_name:
                      sessionNameRef.current.trim() || 'words_s1',
                    frames: completedFrames,
                    framesWithHand: handsFrames,
                  })
                  setStatusMessage('Review take: Keep or Discard')
                }
              }
            }
          }
          animFrameRef.current = requestAnimationFrame(loop)
        }

        animFrameRef.current = requestAnimationFrame(loop)
      } catch (err) {
        if (!active) return
        setLastError(getCameraErrorMessage(err))
      }
    }

    init()

    return () => {
      active = false
      cancelAnimationFrame(animFrameRef.current)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [])

  // 3-2-1 countdown timer
  useEffect(() => {
    if (phase !== 'countdown') return
    const timer = window.setTimeout(() => {
      if (countdown <= 1) {
        captureFramesRef.current = []
        captureHandsRef.current = 0
        lastCaptureAtRef.current = 0
        setCapturedCount(0)
        phaseRef.current = 'capturing'
        setPhase('capturing')
        setStatusMessage(`Capturing ${SEQUENCE_LENGTH} frames at ${SEQUENCE_FPS} fps...`)
      } else {
        setCountdown((c) => c - 1)
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [phase, countdown])

  // Skeleton replay loop during review
  useEffect(() => {
    if (phase !== 'review' || !pendingTake) return
    let idx = 0
    const interval = window.setInterval(() => {
      const canvas = replayCanvasRef.current
      if (canvas && pendingTake.frames.length > 0) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          drawFrameReplay(
            ctx,
            pendingTake.frames[idx],
            canvas.width,
            canvas.height
          )
        }
        setReplayFrameIdx(idx + 1)
        idx = (idx + 1) % pendingTake.frames.length
      }
    }, FRAME_INTERVAL_MS)
    return () => window.clearInterval(interval)
  }, [phase, pendingTake])

  const activeSessionName = sessionName.trim() || 'words_s1'

  const sessionTakes = useMemo(
    () => takes.filter((t) => t.session_name === activeSessionName),
    [takes, activeSessionName]
  )

  const unsentTakes = useMemo(
    () => sessionTakes.filter((t) => !t.uploaded),
    [sessionTakes]
  )

  const perWordCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const w of WORD_LABELS) counts[w] = 0
    for (const t of sessionTakes) {
      counts[t.word] = (counts[t.word] ?? 0) + 1
    }
    return counts
  }, [sessionTakes])

  const visibleWords = useMemo(
    () => WORD_LABELS.filter((word) => word.toLowerCase().includes(wordSearch.trim().toLowerCase())),
    [wordSearch]
  )

  const handleStartRecord = useCallback(() => {
    if (!cameraReady || phase !== 'idle') return
    setLastError(null)
    setCountdown(3)
    phaseRef.current = 'countdown'
    setPhase('countdown')
    setStatusMessage('Get ready...')
  }, [cameraReady, phase])

  const handleCancelCapture = useCallback(() => {
    captureFramesRef.current = []
    captureHandsRef.current = 0
    setCapturedCount(0)
    setPendingTake(null)
    phaseRef.current = 'idle'
    setPhase('idle')
    setStatusMessage('Cancelled')
  }, [])

  const handleKeepTake = useCallback(() => {
    if (!pendingTake) return
    const newTake: StoredWordTake = {
      id: nextIdRef.current++,
      word: pendingTake.word,
      session_name: pendingTake.session_name,
      n_frames: SEQUENCE_LENGTH,
      frame_dim: FRAME_FEATURE_SIZE,
      frames: pendingTake.frames,
      uploaded: false,
    }
    updateTakes((prev) => [...prev, newTake])
    setPendingTake(null)
    phaseRef.current = 'idle'
    setPhase('idle')
    setStatusMessage(`Kept take for "${newTake.word}"`)
  }, [pendingTake, updateTakes])

  const handleDiscardTake = useCallback(() => {
    setPendingTake(null)
    phaseRef.current = 'idle'
    setPhase('idle')
    setStatusMessage('Take discarded')
  }, [])

  const handleDeleteLastTakes = useCallback(
    async (countToDelete: number) => {
      const matching = takesRef.current.filter(
        (t) => t.session_name === activeSessionName
      )
      if (matching.length === 0) {
        setStatusMessage('No takes in current session to delete.')
        return
      }

      const toRemove = matching.slice(-countToDelete)
      const removeIds = new Set(toRemove.map((t) => t.id))
      const uploadedRemoved = toRemove.filter((t) => t.uploaded).length

      updateTakes((prev) => prev.filter((t) => !removeIds.has(t.id)))

      if (uploadedRemoved > 0) {
        const res = await apiDeleteLastSequences(
          uploadedRemoved,
          activeSessionName
        )
        if (res === null) {
          setStatusMessage(
            `Deleted ${toRemove.length} local take(s) (backend offline).`
          )
          return
        }
        setStatusMessage(
          `Deleted ${toRemove.length} local take(s) and ${res.deleted} backend take(s).`
        )
        return
      }

      setStatusMessage(`Deleted ${toRemove.length} local take(s).`)
    },
    [activeSessionName, updateTakes]
  )

  const handleDownloadCSV = useCallback(async () => {
    const localRows = takesRef.current.filter(
      (t) => t.session_name === activeSessionName
    )

    if (localRows.length > 0) {
      const totalCols = SEQUENCE_LENGTH * FRAME_FEATURE_SIZE
      const featureCols = Array.from({ length: totalCols }, (_, i) => `f${i}`)
      const header = ['word', 'session_id', 'n_frames', ...featureCols].join(',')
      const lines = [header]

      for (const take of localRows) {
        const flat: string[] = []
        for (const frame of take.frames) {
          for (const val of frame) {
            flat.push(String(val))
          }
        }
        lines.push(
          [
            escapeCsvCell(take.word),
            escapeCsvCell(activeSessionName),
            String(take.n_frames),
            ...flat,
          ].join(',')
        )
      }

      const blob = new Blob([lines.join('\n') + '\n'], {
        type: 'text/csv;charset=utf-8;',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `word_sequences_${activeSessionName}_${Date.now()}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setStatusMessage(
        `Downloaded ${localRows.length} takes (${SEQUENCE_LENGTH}x${FRAME_FEATURE_SIZE}) offline CSV.`
      )
      return
    }

    const remoteCsv = await apiExportSequencesCSV()
    if (!remoteCsv) {
      setStatusMessage(
        `No local takes for "${activeSessionName}" and backend is offline.`
      )
      return
    }

    const blob = new Blob([remoteCsv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sequences_export_${Date.now()}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    setStatusMessage('Downloaded sequence CSV from backend.')
  }, [activeSessionName])

  const handleSendToBackend = useCallback(async () => {
    const pending = takesRef.current.filter(
      (t) => t.session_name === activeSessionName && !t.uploaded
    )
    if (pending.length === 0) {
      setStatusMessage('All takes in this session are already synced.')
      return
    }

    let sentTotal = 0
    const total = pending.length

    for (let i = 0; i < pending.length; i += BACKEND_BATCH_SIZE) {
      const batch = pending.slice(i, i + BACKEND_BATCH_SIZE)
      setUploadProgress(
        `Sending ${Math.min(i + batch.length, total)} / ${total}...`
      )
      const payload: SequencePayload[] = batch.map((t) => ({
        word: t.word,
        session_name: t.session_name,
        n_frames: t.n_frames,
        frame_dim: t.frame_dim,
        frames: t.frames,
      }))
      const res = await apiCollectSequencesBulk(payload)
      if (!res) {
        setUploadProgress(null)
        setStatusMessage(
          sentTotal > 0
            ? `Sent ${sentTotal}/${total} takes before backend went offline. Retry anytime.`
            : 'Backend offline; takes stay saved locally for retry or CSV download.'
        )
        return
      }

      const uploadedIds = new Set(batch.map((b) => b.id))
      updateTakes((prev) =>
        prev.map((t) => (uploadedIds.has(t.id) ? { ...t, uploaded: true } : t))
      )
      sentTotal += res.created
    }

    setUploadProgress(null)
    setStatusMessage(`Sent ${sentTotal} take(s) to backend.`)
  }, [activeSessionName, updateTakes])

  const lowHandCoverage =
    pendingTake !== null &&
    pendingTake.word !== IDLE_WORD_LABEL &&
    pendingTake.framesWithHand < Math.ceil(SEQUENCE_LENGTH * MIN_HAND_COVERAGE_RATIO)
  const selectedWordCount = perWordCounts[selectedWord] ?? 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-neutral-100">
            Word sequence takes
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            Captures {SEQUENCE_LENGTH} frames at {SEQUENCE_FPS} fps ({FRAME_FEATURE_SIZE} features/frame) with skeleton replay
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <Badge tone={nHands > 0 ? 'success' : 'neutral'}>Hands: {nHands}</Badge>
          <Badge>Total takes: {sessionTakes.length}</Badge>
        </div>
      </div>

      <GlassCard className="p-4 sm:p-5">
        <div className="grid gap-4 xl:grid-cols-[minmax(12rem,1fr)_minmax(11rem,0.8fr)_auto_auto] xl:items-end">
          <div className="flex flex-col gap-1.5">
          <label
            htmlFor="word-session-input"
            className="text-[11px] font-medium text-neutral-200"
          >
            Step 2 · Session ID
          </label>
          <input
            id="word-session-input"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            disabled={phase === 'countdown' || phase === 'capturing'}
            placeholder="train_words_s1"
            className="min-h-10 rounded-xl border border-white/10 bg-black/25 px-3 text-sm text-neutral-100 placeholder:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 disabled:opacity-50"
          />
          <span className="text-[11px] text-neutral-500">Use train_*, val_*, or test_* to identify the split.</span>
        </div>

        <div className="flex min-h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2">
          <span className="text-[11px] text-neutral-500">Selected word</span>
          <span className="font-display text-lg font-semibold text-violet-200">{selectedWord}</span>
          <span className="text-[11px] text-neutral-400">{selectedWord === IDLE_WORD_LABEL ? 'rest / non-sign' : 'dynamic sign'}</span>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2">
          <ProgressRing value={Math.min(1, selectedWordCount / TARGET_WORD_TAKES)} size={48} stroke={4} label={`Session take goal for ${selectedWord}`}>
            <span className="font-mono text-[10px] text-neutral-200">{selectedWordCount}/{TARGET_WORD_TAKES}</span>
          </ProgressRing>
          <div>
            <div className="text-[11px] font-medium text-neutral-200">Session goal</div>
            <div className="mt-0.5 text-[10px] text-neutral-500">Display only · no auto-stop</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {phase === 'idle' && (
            <Button
              disabled={!cameraReady}
              onClick={handleStartRecord}
              variant="primary"
              icon={<Play size={14} />}
            >
              Record take
            </Button>
          )}
          {(phase === 'countdown' || phase === 'capturing') && (
            <Button
              onClick={handleCancelCapture}
              variant="danger"
              icon={<X size={14} />}
            >
              Cancel
            </Button>
          )}

          <Button
            onClick={() => void handleDeleteLastTakes(1)}
            disabled={sessionTakes.length === 0 || phase !== 'idle'}
            icon={<Trash2 size={14} />}
            size="sm"
          >
            Delete one
          </Button>

          <Button
            onClick={() => void handleDeleteLastTakes(10)}
            disabled={sessionTakes.length === 0 || phase !== 'idle'}
            icon={<Trash2 size={14} />}
            size="sm"
          >
            Delete 10
          </Button>

          <Button
            onClick={() => void handleDownloadCSV()}
            icon={<Download size={14} />}
            size="sm"
          >
            Download CSV
          </Button>

          <Button
            onClick={() => void handleSendToBackend()}
            disabled={unsentTakes.length === 0 || uploadProgress !== null}
            variant="primary"
            icon={<Upload size={14} />}
            size="sm"
          >
            {uploadProgress || `Send to backend (${unsentTakes.length})`}
          </Button>
        </div>
        </div>
      </GlassCard>

      {lastError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-300/20 bg-rose-500/[0.08] px-4 py-3 text-sm text-rose-100">
          <AlertCircle size={16} aria-hidden="true" />
          {lastError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-3">
          {phase === 'review' && pendingTake ? (
            <div className="glass-surface rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-violet-200">
                  Replay Take: &quot;{pendingTake.word}&quot;
                </span>
                <span className="font-mono text-neutral-400">
                  Frame {replayFrameIdx} / {SEQUENCE_LENGTH} | Hands:{' '}
                  {pendingTake.framesWithHand}/{SEQUENCE_LENGTH}
                </span>
              </div>

              <canvas
                ref={replayCanvasRef}
                width={640}
                height={360}
                className="w-full aspect-video rounded-xl border border-neutral-800 bg-neutral-950"
                style={{ transform: 'scaleX(-1)' }}
              />

              {lowHandCoverage && (
                <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Warning: Only {pendingTake.framesWithHand}/{SEQUENCE_LENGTH} frames (
                  {Math.round((pendingTake.framesWithHand / SEQUENCE_LENGTH) * 100)}%)
                  detected a hand (&lt; 70%). Consider discarding and re-recording.
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleDiscardTake}
                  className="px-4 py-1.5 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleKeepTake}
                  className="px-4 py-1.5 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
                >
                  Keep
                </button>
              </div>
            </div>
          ) : (
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
              <video
                ref={videoRef}
                className="h-full w-full object-cover"
                style={{ transform: 'scaleX(-1)' }}
                muted
                playsInline
              />
              <canvas
                ref={canvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                style={{ transform: 'scaleX(-1)' }}
              />

              {!cameraReady && !lastError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/80 text-xs text-neutral-300">
                  <Camera size={22} className="text-violet-200" aria-hidden="true" />
                  <span>Initializing camera and hand landmarker…</span>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-300 border-r-transparent" />
                </div>
              )}

              {phase === 'countdown' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-950/65 backdrop-blur-xs gap-2">
                  <span className="text-xs uppercase tracking-widest text-violet-300">
                    Recording &quot;{selectedWord}&quot; in
                  </span>
                  <span className="text-6xl font-bold font-mono text-white">
                    {countdown}
                  </span>
                </div>
              )}

              {phase === 'capturing' && (
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between rounded-lg bg-neutral-950/80 border border-red-500/50 px-3 py-1.5 text-xs">
                  <span className="font-medium text-red-300">
                    REC &quot;{selectedWord}&quot;
                  </span>
                  <span className="font-mono text-neutral-100">
                    {capturedCount} / {SEQUENCE_LENGTH} frames
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Keep hidden video alive while reviewing so camera doesn't restart */}
          {phase === 'review' && (
            <video
              ref={videoRef}
              className="hidden"
              muted
              playsInline
            />
          )}
          {phase === 'review' && <canvas ref={canvasRef} className="hidden" />}

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="glass-surface rounded-xl p-3">
              <div className="text-[11px] text-neutral-400">Session Takes</div>
              <div className="text-xl font-bold font-mono text-violet-300 mt-0.5">
                {sessionTakes.length}
              </div>
            </div>
            <div className="glass-surface rounded-xl p-3">
              <div className="text-[11px] text-neutral-400">Unsent Takes</div>
              <div className="text-xl font-bold font-mono text-neutral-100 mt-0.5">
                {unsentTakes.length}
              </div>
            </div>
            <div className="glass-surface rounded-xl p-3">
              <div className="text-[11px] text-neutral-400">Status</div>
              <div className="text-xs font-medium text-neutral-200 mt-1.5 truncate">
                {statusMessage}
              </div>
            </div>
          </div>
        </div>

        <GlassCard className="lg:col-span-6 space-y-4 p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-medium text-neutral-100">Step 2 · Choose a word</h3>
              <p className="mt-1 text-xs text-neutral-500">Takes in this session: {sessionTakes.length}</p>
            </div>
            <label className="relative block sm:w-56">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
              <input
                type="search"
                value={wordSearch}
                onChange={(event) => setWordSearch(event.target.value)}
                placeholder="Search words"
                aria-label="Search word labels"
                className="min-h-9 w-full rounded-lg border border-white/10 bg-black/25 pl-9 pr-3 text-xs text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80"
              />
            </label>
          </div>

          {visibleWords.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {visibleWords.map((w) => {
              const count = perWordCounts[w] ?? 0
              const pct = Math.min(100, Math.round((count / TARGET_WORD_TAKES) * 100))
              const isSelected = w === selectedWord
              return (
                <button
                  key={w}
                  type="button"
                  disabled={phase === 'countdown' || phase === 'capturing'}
                  onClick={() => setSelectedWord(w)}
                  aria-pressed={isSelected}
                  aria-label={`${w}, ${count} takes${isSelected ? ', selected' : ''}`}
                  className={`rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 cursor-pointer disabled:opacity-60 ${
                    isSelected
                      ? 'border-violet-300/40 bg-violet-400/[0.12]'
                      : 'border-white/[0.07] bg-black/20 hover:border-white/20 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-neutral-100">
                      {w}
                    </span>
                    <span className="text-xs font-mono text-violet-200">
                      {count} / {TARGET_WORD_TAKES}
                    </span>
                  </div>
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              )
            })}
            </div>
          ) : (
            <p className="rounded-xl border border-white/[0.07] bg-black/15 px-4 py-6 text-center text-xs text-neutral-400" role="status">
              No word labels match “{wordSearch}”.
            </p>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
