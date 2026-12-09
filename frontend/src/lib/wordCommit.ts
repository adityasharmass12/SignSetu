export interface WordCommitTickState {
  committedWord: string | null
  candidateWord: string | null
  streak: number
  requiredHits: number
  progress: number
  inCooldown: boolean
}

export class WordCommitController {
  private requiredHits: number
  private cooldownMs: number
  private idleLabel: string
  private consecutiveWord: string | null = null
  private consecutiveCount = 0
  private lastCommittedWord: string | null = null
  private cooldownUntil = 0

  constructor(options?: {
    requiredHits?: number
    cooldownMs?: number
    idleLabel?: string
  }) {
    this.requiredHits = options?.requiredHits ?? 3
    this.cooldownMs = options?.cooldownMs ?? 1500
    this.idleLabel = options?.idleLabel ?? 'idle'
  }

  reset() {
    this.consecutiveWord = null
    this.consecutiveCount = 0
    this.lastCommittedWord = null
    this.cooldownUntil = 0
  }

  update(
    nowMs: number,
    topLabel: string | null,
    confidence: number,
    threshold: number
  ): WordCommitTickState {
    const inCooldownForLast =
      this.lastCommittedWord !== null && nowMs < this.cooldownUntil

    if (
      !topLabel ||
      topLabel === this.idleLabel ||
      confidence < threshold
    ) {
      this.consecutiveWord = null
      this.consecutiveCount = 0
      return {
        committedWord: null,
        candidateWord: topLabel,
        streak: 0,
        requiredHits: this.requiredHits,
        progress: 0,
        inCooldown: inCooldownForLast,
      }
    }

    if (topLabel === this.lastCommittedWord && nowMs < this.cooldownUntil) {
      this.consecutiveWord = null
      this.consecutiveCount = 0
      return {
        committedWord: null,
        candidateWord: topLabel,
        streak: 0,
        requiredHits: this.requiredHits,
        progress: 0,
        inCooldown: true,
      }
    }

    if (this.consecutiveWord === topLabel) {
      this.consecutiveCount += 1
    } else {
      this.consecutiveWord = topLabel
      this.consecutiveCount = 1
    }

    const progress = Math.min(1, this.consecutiveCount / this.requiredHits)
    if (this.consecutiveCount >= this.requiredHits) {
      this.lastCommittedWord = topLabel
      this.cooldownUntil = nowMs + this.cooldownMs
      this.consecutiveWord = null
      this.consecutiveCount = 0
      return {
        committedWord: topLabel,
        candidateWord: topLabel,
        streak: this.requiredHits,
        requiredHits: this.requiredHits,
        progress: 1,
        inCooldown: false,
      }
    }

    return {
      committedWord: null,
      candidateWord: this.consecutiveWord,
      streak: this.consecutiveCount,
      requiredHits: this.requiredHits,
      progress,
      inCooldown: false,
    }
  }
}
