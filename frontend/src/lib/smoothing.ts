export interface PredictionSample {
  label: string
  confidence: number
}

export interface StablePrediction {
  label: string
  confidence: number
  votes: number
  windowCount: number
}

export class PredictionSmoother {
  private windowSize: number
  private confidenceThreshold: number
  private minSamples: number
  private excludedStableLabels: Set<string>
  private buffer: PredictionSample[] = []

  constructor(options?: {
    windowSize?: number
    confidenceThreshold?: number
    minSamples?: number
    excludedStableLabels?: string[]
  }) {
    this.windowSize = options?.windowSize ?? 12
    this.confidenceThreshold = options?.confidenceThreshold ?? 0.85
    this.minSamples = options?.minSamples ?? 5
    this.excludedStableLabels = new Set(
      (options?.excludedStableLabels ?? ['NONE']).map((l) =>
        l.trim().toUpperCase()
      )
    )
  }

  setConfidenceThreshold(threshold: number) {
    this.confidenceThreshold = threshold
  }

  getConfidenceThreshold(): number {
    return this.confidenceThreshold
  }

  getWindowCount(): number {
    return this.buffer.length
  }

  reset() {
    this.buffer = []
  }

  push(label: string, confidence: number) {
    this.buffer.push({ label, confidence })
    if (this.buffer.length > this.windowSize) {
      this.buffer.shift()
    }
  }

  getStablePrediction(): StablePrediction | null {
    if (this.buffer.length < this.minSamples) {
      return null
    }

    const counts = new Map<string, { votes: number; confSum: number }>()
    for (const item of this.buffer) {
      const entry = counts.get(item.label) ?? { votes: 0, confSum: 0 }
      entry.votes += 1
      entry.confSum += item.confidence
      counts.set(item.label, entry)
    }

    let bestLabel = ''
    let bestVotes = 0
    let bestConfSum = 0

    for (const [label, stats] of counts.entries()) {
      if (stats.votes > bestVotes) {
        bestLabel = label
        bestVotes = stats.votes
        bestConfSum = stats.confSum
      }
    }

    if (bestVotes <= this.buffer.length / 2) {
      return null
    }

    if (this.excludedStableLabels.has(bestLabel.trim().toUpperCase())) {
      return null
    }

    const avgConfidence = bestConfSum / bestVotes
    if (avgConfidence < this.confidenceThreshold) {
      return null
    }

    return {
      label: bestLabel,
      confidence: avgConfidence,
      votes: bestVotes,
      windowCount: this.buffer.length,
    }
  }
}
