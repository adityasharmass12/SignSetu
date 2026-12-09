export const COLOR_TOKENS = {
  paper: '#F3EEE4',
  paper2: '#EAE3D5',
  ink: '#17140F',
  ink2: '#3A352C',
  muted: '#6B6458',
  line: '#D6CDBB',
  stage: '#121110',
  /**
   * Vermilion accent adjusted slightly from #D9441E to #B83312 so every text pair clears WCAG AA:
   * - #F3EEE4 on #B83312 = 5.16:1 (primary button)
   * - #B83312 on #F3EEE4 = 5.16:1 (accent text on page)
   * - #B83312 on #EAE3D5 = 4.67:1 (accent text on raised panels)
   * - #B83312 on #121110 = 3.16:1 (hand 1 landmark stroke on camera stage, >= 3.0:1 graphics AA)
   */
  accent: '#B83312',
  ok: '#2F6B3F',
  err: '#B3261E',
} as const

export const TOKEN_SWATCHES = [
  { name: '--paper', hex: COLOR_TOKENS.paper, role: 'Page canvas', contrastNote: 'Base surface (15.88:1 with --ink)' },
  { name: '--paper-2', hex: COLOR_TOKENS.paper2, role: 'Raised panels and secondary controls', contrastNote: '14.38:1 with --ink, 4.58:1 with --muted' },
  { name: '--ink', hex: COLOR_TOKENS.ink, role: 'Primary text and dark rules', contrastNote: '15.88:1 on --paper' },
  { name: '--ink-2', hex: COLOR_TOKENS.ink2, role: 'Body copy and subheadings', contrastNote: '10.52:1 on --paper' },
  { name: '--muted', hex: COLOR_TOKENS.muted, role: 'Captions, labels, secondary metadata', contrastNote: '5.06:1 on --paper, 4.58:1 on --paper-2' },
  { name: '--line', hex: COLOR_TOKENS.line, role: '1px structural borders and dividers', contrastNote: 'Hairline divider on --paper and --paper-2' },
  { name: '--stage', hex: COLOR_TOKENS.stage, role: 'Camera stage and overlays', contrastNote: '16.31:1 with --paper text' },
  { name: '--accent', hex: COLOR_TOKENS.accent, role: 'Vermilion primary action, active tab, hold ring', contrastNote: '5.16:1 on --paper, 4.67:1 on --paper-2, 5.16:1 with --paper text' },
  { name: '--ok', hex: COLOR_TOKENS.ok, role: 'Online / ready status only', contrastNote: '5.51:1 on --paper, 4.99:1 on --paper-2' },
  { name: '--err', hex: COLOR_TOKENS.err, role: 'Error / offline status and danger action', contrastNote: '5.65:1 on --paper, 5.12:1 on --paper-2' },
] as const

export const FONT_STACKS = {
  display: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Noto Sans Devanagari Variable', sans-serif",
  body: "'Onest Variable', 'Onest', 'Noto Sans Devanagari Variable', sans-serif",
  mono: "'Martian Mono Variable', 'Martian Mono', ui-monospace, monospace",
  serif: "'Instrument Serif', 'Noto Sans Devanagari Variable', Georgia, serif",
} as const

export const TYPE_SCALE = [
  { px: 12, rem: '0.75rem', lineHeight: '1.4', tracking: '0.01em', usage: 'Labels, captions, keyboard hints' },
  { px: 14, rem: '0.875rem', lineHeight: '1.5', tracking: '0', usage: 'Controls, table cells, secondary text' },
  { px: 16, rem: '1rem', lineHeight: '1.55', tracking: '0', usage: 'Body copy and forms' },
  { px: 20, rem: '1.25rem', lineHeight: '1.35', tracking: '-0.015em', usage: 'Section headings and transcript' },
  { px: 28, rem: '1.75rem', lineHeight: '1.2', tracking: '-0.025em', usage: 'Subpage titles and callouts' },
  { px: 44, rem: '2.75rem', lineHeight: '1.08', tracking: '-0.03em', usage: 'Page headlines' },
  { px: 72, rem: '4.5rem', lineHeight: '1', tracking: '-0.035em', usage: 'Hero display numerals' },
  { px: 120, rem: '7.5rem', lineHeight: '0.92', tracking: '-0.03em', usage: 'Live detected letter (Instrument Serif italic)' },
] as const

export const RADIUS_SCALE = {
  square: '0px',
  chip: '2px',
  input: '2px',
  button: '6px',
  panel: '10px',
} as const

export const SPACING_SCALE = [
  { token: '--space-1', px: 4, rem: '0.25rem' },
  { token: '--space-2', px: 8, rem: '0.5rem' },
  { token: '--space-3', px: 12, rem: '0.75rem' },
  { token: '--space-4', px: 16, rem: '1rem' },
  { token: '--space-6', px: 24, rem: '1.5rem' },
  { token: '--space-8', px: 32, rem: '2rem' },
  { token: '--space-12', px: 48, rem: '3rem' },
  { token: '--space-16', px: 64, rem: '4rem' },
] as const

export const OVERLAY_SHADOW =
  '0 12px 32px rgb(23 20 15 / 14%), 0 2px 6px rgb(23 20 15 / 8%)'
