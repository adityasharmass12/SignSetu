import rawLettersConfig from '../config/letters.json' with { type: 'json' }

export type AcceptedHandsSpec = number[] | 'any'

export const NONE_LETTER_LABEL = 'NONE'

function parseAcceptedHandsSpec(
  value: unknown,
  label: string
): AcceptedHandsSpec {
  if (value === 'any') {
    return 'any'
  }
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((v) => v === 1 || v === 2)
  ) {
    return Array.from(new Set(value)).sort((a, b) => a - b)
  }
  throw new Error(
    `Invalid accepted hand counts for "${label}" in letters.json: ${JSON.stringify(value)}`
  )
}

const parsed: Record<string, AcceptedHandsSpec> = {}
for (const [label, value] of Object.entries(
  rawLettersConfig as Record<string, unknown>
)) {
  parsed[label.toUpperCase()] = parseAcceptedHandsSpec(value, label)
}

export const LETTERS_ACCEPTED_HANDS: Readonly<
  Record<string, AcceptedHandsSpec>
> = parsed

export const LETTER_LABELS: readonly string[] = Object.keys(parsed)

export function getAcceptedHands(label: string): AcceptedHandsSpec {
  return LETTERS_ACCEPTED_HANDS[label.trim().toUpperCase()] ?? 'any'
}

export function isHandCountAccepted(label: string, nHands: number): boolean {
  if (nHands <= 0) return false
  const spec = getAcceptedHands(label)
  if (spec === 'any') return true
  return spec.includes(nHands)
}

export function getIdealHands(label: string): 1 | 2 | 'any' {
  const spec = getAcceptedHands(label)
  if (spec === 'any') return 'any'
  return Math.max(...spec) as 1 | 2
}

export function requiresStrictTwoHands(label: string): boolean {
  const spec = getAcceptedHands(label)
  return Array.isArray(spec) && spec.length === 1 && spec[0] === 2
}

export function formatAcceptedHands(label: string): string {
  const spec = getAcceptedHands(label)
  if (spec === 'any') return 'any'
  return spec.join(' or ')
}

export function isNoneLetter(label: string | null | undefined): boolean {
  return (
    typeof label === 'string' && label.trim().toUpperCase() === NONE_LETTER_LABEL
  )
}
