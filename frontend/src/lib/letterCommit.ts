export interface CommitTickState {
  committedLetter: string | null
  candidateLabel: string | null
  holdProgress: number
  lockedLabel: string | null
}

export class LetterCommitController {
  private holdMs: number
  private candidateLabel: string | null = null
  private candidateSince: number | null = null
  private lockedLabel: string | null = null

  constructor(holdMs = 700) {
    this.holdMs = holdMs
  }

  setHoldMs(holdMs: number) {
    this.holdMs = holdMs
  }

  reset() {
    this.candidateLabel = null
    this.candidateSince = null
    this.lockedLabel = null
  }

  update(
    nowMs: number,
    handsDetected: number,
    stableLabel: string | null
  ): CommitTickState {
    if (handsDetected === 0) {
      this.candidateLabel = null
      this.candidateSince = null
      this.lockedLabel = null
      return {
        committedLetter: null,
        candidateLabel: null,
        holdProgress: 0,
        lockedLabel: null,
      }
    }

    if (!stableLabel) {
      this.candidateLabel = null
      this.candidateSince = null
      return {
        committedLetter: null,
        candidateLabel: null,
        holdProgress: 0,
        lockedLabel: this.lockedLabel,
      }
    }

    if (stableLabel === this.lockedLabel) {
      return {
        committedLetter: null,
        candidateLabel: null,
        holdProgress: 1,
        lockedLabel: this.lockedLabel,
      }
    }

    if (this.lockedLabel !== null && stableLabel !== this.lockedLabel) {
      this.lockedLabel = null
    }

    if (this.candidateLabel !== stableLabel || this.candidateSince === null) {
      this.candidateLabel = stableLabel
      this.candidateSince = nowMs
      return {
        committedLetter: null,
        candidateLabel: stableLabel,
        holdProgress: 0,
        lockedLabel: null,
      }
    }

    const elapsed = nowMs - this.candidateSince
    const holdProgress = Math.min(1, elapsed / this.holdMs)

    if (elapsed >= this.holdMs) {
      this.lockedLabel = stableLabel
      this.candidateLabel = null
      this.candidateSince = null
      return {
        committedLetter: stableLabel,
        candidateLabel: null,
        holdProgress: 1,
        lockedLabel: stableLabel,
      }
    }

    return {
      committedLetter: null,
      candidateLabel: stableLabel,
      holdProgress,
      lockedLabel: null,
    }
  }
}
