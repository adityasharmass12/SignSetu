import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import {
  Camera,
  DownloadSimple,
  MagnifyingGlass,
  Play,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { COLOR_TOKENS } from '../../design/tokens'
import { Button, Chip, Panel, ProgressRing } from '../../components/ui'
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
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const safe: StoredWordTake[] = []
    for (const t of parsed) {
      if (
        t &&
        typeof t === 'object' &&
        !Array.isArray(t) &&
        typeof (t as StoredWordTake).id === 'number' &&
        Number.isFinite((t as StoredWordTake).id) &&
        typeof (t as StoredWordTake).word === 'string' &&
        typeof (t as StoredWordTake).session_name === 'string' &&
        (t as StoredWordTake).n_frames === SEQUENCE_LENGTH &&
        (t as StoredWordTake).frame_dim === FRAME_FEATURE_SIZE &&
        typeof (t as StoredWordTake).uploaded === 'boolean' &&
        Array.isArray((t as StoredWordTake).frames) &&
        (t as StoredWordTake).frames.length === SEQUENCE_LENGTH &&
        (t as StoredWordTake).frames.every(
          (frame: unknown) =>
            Array.isArray(frame) &&
            frame.length === FRAME_FEATURE_SIZE &&
            frame.every((v: unknown) => typeof v === 'number' && Number.isFinite(v))
        )
      ) {
        const item = t as StoredWordTake
        safe.push({
          id: item.id,
          word: item.word,
          session_name: item.session_name,
          n_frames: item.n_frames,
          frame_dim: item.frame_dim,
          frames: item.frames.map((frame) => [...frame]),
          uploaded: item.uploaded,
        })
      }
    }
    return safe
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
  const tones = [COLOR_TOKENS.accent, COLOR_TOKENS.paper]

  for (const [handIdx, landmarks] of hands.entries()) {
    const tone = tones[handIdx % tones.length]
    ctx.strokeStyle = tone
    ctx.fillStyle = tone
    ctx.lineWidth = 1.5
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
      ctx.arc(lm.x * width, lm.y * height, i === 0 ? 3.5 : 2.25, 0, Math.PI * 2)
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
  ctx.fillStyle = COLOR_TOKENS.stage
  ctx.fillRect(0, 0, width, height)

  const scalePx = Math.min(width, height) * 0.22
  const trajOffset = HAND_FEATURE_SIZE * 2 + 5
  const tones = [COLOR_TOKENS.accent, COLOR_TOKENS.paper]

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

    const tone = tones[slot]
    ctx.strokeStyle = tone
    ctx.fillStyle = tone
    ctx.lineWidth = 1.5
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
      ctx.arc(pts[i].x, pts[i].y, i === 0 ? 3.5 : 2.25, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function escapeCsvCell(value: string): string {
  const formulaSafe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replaceAll('"', '""')}"`
  }
  return formulaSafe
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
  const [cameraRetryCount, setCameraRetryCount] = useState<number>(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('Ready to record takes')
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const replayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const animFrameRef = useRef<number>(0)
  const takesRef = useRef<StoredWordTake[]>(takes)
  const overlayClearRef = useRef<boolean>(true)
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

  useEffect(() => {
    let active = true
    let stream: MediaStream | null = null
    let lastVideoTime = -1
    let stoppedByHidden = false
    let failed = false

    const stopMediaTracks = () => {
      cancelAnimationFrame(animFrameRef.current)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        stream = null
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
    }

    async function init() {
      if (!navigator.mediaDevices?.getUserMedia) {
        failed = true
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
              overlayClearRef.current = true
            }

            const now = performance.now()
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime
              const results = landmarker.detectForVideo(video, now)
              const ctx = canvas.getContext('2d')
              if (ctx) {
                if (results.landmarks.length > 0) {
                  drawLiveOverlay(ctx, results.landmarks, canvas.width, canvas.height)
                  overlayClearRef.current = false
                } else if (!overlayClearRef.current) {
                  ctx.clearRect(0, 0, canvas.width, canvas.height)
                  overlayClearRef.current = true
                }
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
        failed = true
        stopMediaTracks()
        setLastError(getCameraErrorMessage(err))
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (active && !failed) {
          active = false
          stoppedByHidden = true
          if (phaseRef.current === 'countdown' || phaseRef.current === 'capturing') {
            captureFramesRef.current = []
            captureHandsRef.current = 0
            setCapturedCount(0)
            phaseRef.current = 'idle'
            setPhase('idle')
          }
          setCameraReady(false)
          stopMediaTracks()
        }
      } else if (stoppedByHidden) {
        stoppedByHidden = false
        setCameraRetryCount((c) => c + 1)
      }
    }

    const onPageHide = () => {
      active = false
      stopMediaTracks()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)

    if (document.hidden) {
      stoppedByHidden = true
    } else {
      void init()
    }

    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      stopMediaTracks()
    }
  }, [cameraRetryCount])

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
        setStatusMessage(`Capturing ${SEQUENCE_LENGTH} frames at ${SEQUENCE_FPS} fps`)
      } else {
        setCountdown((c) => c - 1)
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [phase, countdown])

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
    () =>
      WORD_LABELS.filter((word) =>
        word.toLowerCase().includes(wordSearch.trim().toLowerCase())
      ),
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
    <div className="space-y-6">
      {/* Step 2: Word labels */}
      <Panel surface="paper" className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--line)] pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
              Step 2 · Choose a word label
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-2)]">
              Takes collected in session{' '}
              <span className="font-mono text-[var(--ink)]">{activeSessionName}</span>.
            </p>
          </div>
          <label className="relative block sm:w-60">
            <MagnifyingGlass
              size={15}
              weight="regular"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={wordSearch}
              onChange={(event) => setWordSearch(event.target.value)}
              placeholder="Search words"
              aria-label="Search word labels"
              className="min-h-9 w-full rounded-[var(--radius-input)] border border-[var(--line)] bg-[var(--paper-2)] pl-9 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            />
          </label>
        </div>

        {visibleWords.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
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
                  className={`cursor-pointer rounded-[var(--radius-chip)] border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50 ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--paper-2)] ring-1 ring-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--paper)] hover:border-[var(--ink)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        isSelected ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {w}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
                      {count}/{TARGET_WORD_TAKES}
                    </span>
                  </div>
                  <div className="mt-2 h-0.5 w-full overflow-hidden bg-[var(--line)]">
                    <div
                      className="h-full bg-[var(--accent)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              )
            })}
          </div>
        ) : (
          <p
            className="border-y border-[var(--line)] py-6 text-center text-xs text-[var(--muted)]"
            role="status"
          >
            No word labels match &ldquo;{wordSearch}&rdquo;.
          </p>
        )}
      </Panel>

      {/* Step 3: Session ID + Record + Stage */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <Panel surface="paper" className="space-y-5 p-5 sm:p-6">
            <div className="border-b border-[var(--line)] pb-4">
              <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                Step 3 · Session ID and capture
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-2)]">
                Captures {SEQUENCE_LENGTH} frames at {SEQUENCE_FPS} fps ({FRAME_FEATURE_SIZE} features/frame) with skeleton replay.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="word-session-input"
                className="block text-xs font-medium text-[var(--ink)]"
              >
                Session ID
              </label>
              <input
                id="word-session-input"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                disabled={phase === 'countdown' || phase === 'capturing'}
                placeholder="train_words_s1"
                className="min-h-10 w-full rounded-[var(--radius-input)] border border-[var(--line)] bg-[var(--paper-2)] px-3 font-mono text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
              />
              <p className="text-xs text-[var(--muted)]">
                Use <code className="font-mono text-[var(--ink)]">train_*</code>,{' '}
                <code className="font-mono text-[var(--ink)]">val_*</code>, or{' '}
                <code className="font-mono text-[var(--ink)]">test_*</code> prefixes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 border-y border-[var(--line)] py-4">
              <ProgressRing
                value={Math.min(1, selectedWordCount / TARGET_WORD_TAKES)}
                size={68}
                stroke={4}
                tone="accent"
                label={`Take target for ${selectedWord}`}
              >
                {selectedWordCount}/{TARGET_WORD_TAKES}
              </ProgressRing>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="accent">Selected: {selectedWord}</Chip>
                <Chip>
                  {selectedWord === IDLE_WORD_LABEL ? 'Rest / idle' : 'Dynamic sign'}
                </Chip>
              </div>
            </div>

            <dl className="grid grid-cols-3 gap-4">
              <div>
                <dt className="text-xs text-[var(--muted)]">Live n_hands</dt>
                <dd className="font-mono mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
                  {nHands}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Session takes</dt>
                <dd className="font-mono mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
                  {sessionTakes.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Unsent</dt>
                <dd className="font-mono mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
                  {unsentTakes.length}
                </dd>
              </div>
            </dl>

            {lastError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[var(--radius-chip)] border border-[var(--err)] bg-[var(--paper-2)] px-3.5 py-2.5 text-xs text-[var(--err)]"
              >
                <WarningCircle size={15} weight="regular" aria-hidden="true" />
                <span>{lastError}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {phase === 'idle' && (
                <Button
                  disabled={!cameraReady}
                  onClick={handleStartRecord}
                  variant="primary"
                  icon={<Play size={15} weight="regular" />}
                >
                  Start take
                </Button>
              )}
              {(phase === 'countdown' || phase === 'capturing') && (
                <Button
                  onClick={handleCancelCapture}
                  variant="danger"
                  icon={<X size={15} weight="regular" />}
                >
                  Stop
                </Button>
              )}

              <Button
                variant="secondary"
                onClick={() => void handleDownloadCSV()}
                icon={<DownloadSimple size={15} weight="regular" />}
              >
                Download CSV
              </Button>

              <Button
                variant="secondary"
                onClick={() => void handleSendToBackend()}
                disabled={unsentTakes.length === 0 || uploadProgress !== null}
                icon={<UploadSimple size={15} weight="regular" />}
              >
                {uploadProgress || `Send (${unsentTakes.length})`}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleDeleteLastTakes(1)}
                disabled={sessionTakes.length === 0 || phase !== 'idle'}
                icon={<Trash size={14} weight="regular" />}
              >
                Delete 1
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleDeleteLastTakes(10)}
                disabled={sessionTakes.length === 0 || phase !== 'idle'}
                icon={<Trash size={14} weight="regular" />}
              >
                Delete 10
              </Button>
            </div>
          </Panel>
        </div>

        <div className="space-y-3 lg:col-span-6">
          {phase === 'review' && pendingTake ? (
            <Panel surface="paper" className="space-y-4 p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  Replay: &ldquo;{pendingTake.word}&rdquo;
                </span>
                <span className="font-mono tabular-nums text-[var(--muted)]">
                  Frame {replayFrameIdx}/{SEQUENCE_LENGTH} · Hands: {pendingTake.framesWithHand}/{SEQUENCE_LENGTH}
                </span>
              </div>

              <canvas
                ref={replayCanvasRef}
                width={640}
                height={360}
                className="aspect-video w-full border border-[var(--line)] bg-[var(--stage)]"
                style={{ transform: 'scaleX(-1)' }}
              />

              {lowHandCoverage && (
                <p className="rounded-[var(--radius-chip)] border border-[var(--err)] bg-[var(--paper-2)] px-3 py-2 text-xs text-[var(--err)]">
                  Only {pendingTake.framesWithHand}/{SEQUENCE_LENGTH} frames detected a hand. Consider discarding.
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={handleDiscardTake}>
                  Discard
                </Button>
                <Button size="sm" variant="primary" onClick={handleKeepTake}>
                  Keep take
                </Button>
              </div>
            </Panel>
          ) : (
            <div className="border border-[var(--line)] bg-[var(--stage)]">
              <div className="relative aspect-video w-full overflow-hidden bg-[var(--stage)]">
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
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--paper)] text-xs text-[var(--ink)]">
                    <Camera size={22} weight="regular" aria-hidden="true" />
                    <span>Initializing camera and hand landmarker...</span>
                  </div>
                )}

                {phase === 'countdown' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#121110]/80">
                    <span className="font-mono text-xs uppercase tracking-widest text-[var(--line)]">
                      Recording &ldquo;{selectedWord}&rdquo; in
                    </span>
                    <span className="font-mono text-6xl font-semibold tabular-nums text-[var(--paper)]">
                      {countdown}
                    </span>
                  </div>
                )}

                {phase === 'capturing' && (
                  <div className="absolute left-3 right-3 top-3 flex items-center justify-between border border-[var(--accent)] bg-[var(--stage)] px-3 py-1.5 font-mono text-xs text-[var(--paper)]">
                    <span className="text-[var(--accent)]">REC · {selectedWord}</span>
                    <span>
                      {capturedCount}/{SEQUENCE_LENGTH} frames
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ink-2)] bg-[var(--stage)] px-4 py-2.5 font-mono text-xs tabular-nums text-[var(--paper)]">
                <span>Hands: {nHands}</span>
                <span className="text-[var(--line)]">{statusMessage}</span>
              </div>
            </div>
          )}

          {phase === 'review' && (
            <video ref={videoRef} className="hidden" muted playsInline />
          )}
          {phase === 'review' && <canvas ref={canvasRef} className="hidden" />}
        </div>
      </div>
    </div>
  )
}
