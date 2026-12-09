import { motion, useReducedMotion } from 'framer-motion'
import {
  Clipboard,
  Copy,
  Delete,
  Mic2,
  Space,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { springSoft } from '../../../design/motion'
import { Button, GlassCard, Kbd, Toast, ToastRegion, Tooltip } from '../../../components/ui'

interface SentenceBarProps {
  sentence: string
  voiceEnabled?: boolean
  voiceLang?: string
  onSpace: () => void
  onBackspace: () => void
  onClear: () => void
}

export function SentenceBar({
  sentence,
  voiceEnabled = true,
  voiceLang = 'en-IN',
  onSpace,
  onBackspace,
  onClear,
}: SentenceBarProps) {
  const [speaking, setSpeaking] = useState(false)
  const [toast, setToast] = useState('')
  const reducedMotion = useReducedMotion()
  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window

  const handleSpeak = useCallback(() => {
    if (!speechSupported || !voiceEnabled || !sentence.trim()) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(sentence.trim())
    utterance.lang = voiceLang
    utterance.rate = 0.95
    utterance.onstart = () => setSpeaking(true)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    window.speechSynthesis.speak(utterance)
  }, [sentence, speechSupported, voiceEnabled, voiceLang])

  const handleCopy = useCallback(async () => {
    if (!sentence) return
    try {
      await navigator.clipboard.writeText(sentence)
      setToast('Output copied to clipboard')
    } catch (error) {
      console.error('Unable to copy output text:', error)
      setToast('Clipboard access failed. Check browser permissions.')
    }
  }, [sentence])

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (!event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        handleSpeak()
      } else if (key === 'c') {
        event.preventDefault()
        void handleCopy()
      } else if (key === ' ') {
        event.preventDefault()
        onSpace()
      } else if (key === 'backspace' && event.shiftKey) {
        event.preventDefault()
        onClear()
      } else if (key === 'backspace') {
        event.preventDefault()
        onBackspace()
      }
    }
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [handleCopy, handleSpeak, onBackspace, onClear, onSpace])

  return (
    <GlassCard className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-neutral-100">Output text</h2>
          <p className="mt-1 text-[11px] text-neutral-500">Build a phrase from recognized signs</p>
        </div>
        <span className="rounded-full border border-white/[0.07] bg-black/20 px-2.5 py-1 font-mono text-[11px] text-neutral-400">
          {sentence.length} {sentence.length === 1 ? 'character' : 'characters'}
        </span>
      </div>

      <div
        aria-live="polite"
        aria-atomic="true"
        className="min-h-[76px] rounded-xl border border-white/[0.07] bg-black/25 px-4 py-3.5"
      >
        {sentence ? (
          <p aria-label={sentence} className="break-words text-lg leading-relaxed tracking-wide text-neutral-100 sm:text-xl">
            {Array.from(sentence).map((character, index) => (
              <motion.span
                key={`${index}-${character}`}
                aria-hidden="true"
                initial={reducedMotion ? false : { opacity: 0, y: 7 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...springSoft, delay: reducedMotion ? 0 : Math.min(index * 0.012, 0.18) }}
                className="inline-block"
              >
                {character === ' ' ? '\u00a0' : character}
              </motion.span>
            ))}
            <span className="ml-1 inline-block h-5 w-px animate-pulse bg-violet-300 align-middle" aria-hidden="true" />
          </p>
        ) : (
          <div className="flex min-h-12 items-center gap-3 text-sm text-neutral-500">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.06] bg-white/[0.025] text-neutral-500">
              <Clipboard size={15} />
            </span>
            <span>Hold a sign steadily to begin your message.</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tooltip content="Insert a space · Alt + Space">
            <Button size="sm" onClick={onSpace} icon={<Space size={14} />}>
              Space <Kbd>Alt ␠</Kbd>
            </Button>
          </Tooltip>
          <Tooltip content="Remove the last character · Alt + Backspace">
            <Button size="sm" onClick={onBackspace} disabled={!sentence} icon={<Delete size={14} />}>
              Backspace <Kbd>Alt ⌫</Kbd>
            </Button>
          </Tooltip>
          <Tooltip content="Clear the message · Alt + Shift + Backspace">
            <Button size="sm" onClick={onClear} disabled={!sentence} icon={<Trash2 size={14} />}>
              Clear <Kbd>Alt ⇧⌫</Kbd>
            </Button>
          </Tooltip>
          <Tooltip content="Copy output · Alt + C">
            <Button size="sm" onClick={() => void handleCopy()} disabled={!sentence} icon={<Copy size={14} />}>
              Copy <Kbd>Alt C</Kbd>
            </Button>
          </Tooltip>
        </div>
        <Tooltip content="Read the message aloud · Alt + S">
          <Button
            variant="primary"
            size="sm"
            onClick={handleSpeak}
            disabled={!speechSupported || !voiceEnabled || !sentence.trim()}
            icon={<Mic2 size={14} />}
          >
            {!voiceEnabled ? 'Voice off' : speaking ? 'Speaking…' : 'Speak'}
            <Kbd>Alt S</Kbd>
          </Button>
        </Tooltip>
      </div>

      <ToastRegion>
        {toast && <Toast key={toast} message={toast} onClose={() => setToast('')} />}
      </ToastRegion>
    </GlassCard>
  )
}
