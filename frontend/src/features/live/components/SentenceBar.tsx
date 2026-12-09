import { motion, useReducedMotion } from 'framer-motion'
import {
  Backspace,
  Copy,
  Minus,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
} from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { DURATION_FAST } from '../../../design/motion'
import { Button, Kbd, Panel, Toast, ToastRegion } from '../../../components/ui'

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
      setToast('Copied transcript to clipboard')
    } catch (error) {
      console.error('Unable to copy output text:', error)
      setToast('Clipboard permission denied')
    }
  }, [sentence])

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (!event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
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
    <Panel surface="raised" className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-[var(--ink)]">
          Output transcript
        </h2>
        <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
          {sentence.length} {sentence.length === 1 ? 'character' : 'characters'}
        </span>
      </div>

      <div
        aria-live="polite"
        aria-atomic="true"
        className="min-h-24 rounded-[var(--radius-chip)] border border-[var(--line)] bg-[var(--paper-2)] px-4 py-4"
      >
        {sentence ? (
          <p
            aria-label={sentence}
            className="break-words font-sans text-xl leading-relaxed text-[var(--ink)] sm:text-2xl"
          >
            {Array.from(sentence).map((character, index) => (
              <motion.span
                key={`${index}-${character}`}
                aria-hidden="true"
                initial={reducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: DURATION_FAST }}
              >
                {character === ' ' ? '\u00a0' : character}
              </motion.span>
            ))}
            <span
              aria-hidden="true"
              className={`ml-1 inline-block h-6 w-0.5 bg-[var(--accent)] align-middle ${
                reducedMotion ? '' : 'caret-blink'
              }`}
            />
          </p>
        ) : (
          <p className="flex min-h-14 items-center text-base text-[var(--muted)]">
            <span>Hold a steady sign to add characters here.</span>
            <span
              aria-hidden="true"
              className={`ml-2 inline-block h-5 w-0.5 bg-[var(--accent)] ${
                reducedMotion ? '' : 'caret-blink'
              }`}
            />
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={onSpace}
            icon={<Minus size={15} weight="regular" />}
          >
            <span>Space</span>
            <Kbd>Alt Space</Kbd>
          </Button>
          <Button
            size="sm"
            onClick={onBackspace}
            disabled={!sentence}
            icon={<Backspace size={15} weight="regular" />}
          >
            <span>Backspace</span>
            <Kbd disabled={!sentence}>Alt Backspace</Kbd>
          </Button>
          <Button
            size="sm"
            onClick={onClear}
            disabled={!sentence}
            icon={<Trash size={15} weight="regular" />}
          >
            <span>Clear</span>
            <Kbd disabled={!sentence}>Alt Shift Backspace</Kbd>
          </Button>
          <Button
            size="sm"
            onClick={() => void handleCopy()}
            disabled={!sentence}
            icon={<Copy size={15} weight="regular" />}
          >
            <span>Copy</span>
            <Kbd disabled={!sentence}>Alt C</Kbd>
          </Button>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={handleSpeak}
          disabled={!speechSupported || !voiceEnabled || !sentence.trim()}
          icon={
            voiceEnabled ? (
              <SpeakerHigh size={15} weight="regular" />
            ) : (
              <SpeakerSlash size={15} weight="regular" />
            )
          }
        >
          <span>{!voiceEnabled ? 'Voice off' : speaking ? 'Speaking' : 'Speak'}</span>
          <Kbd>Alt S</Kbd>
        </Button>
      </div>

      <ToastRegion>
        {toast && <Toast key={toast} message={toast} onClose={() => setToast('')} />}
      </ToastRegion>
    </Panel>
  )
}
