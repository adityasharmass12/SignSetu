import { motion, useReducedMotion } from 'framer-motion'
import {
  Camera,
  Copy,
  Hand,
  SlidersHorizontal,
  SpeakerHigh,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react'
import { useState } from 'react'
import {
  Button,
  Chip,
  ClickablePanel,
  EmptyState,
  IconButton,
  Kbd,
  Logo,
  Modal,
  Panel,
  ProgressBar,
  ProgressRing,
  Slider,
  Tabs,
  Toast,
  ToastRegion,
  Toggle,
  Tooltip,
} from '../../components/ui'
import {
  DURATION_BASE,
  DURATION_FAST,
  DURATION_SLOW,
  pageFadeUp,
  RADIUS_SCALE,
  SPACING_SCALE,
  springGentle,
  springSnappy,
  TOKEN_SWATCHES,
  TYPE_SCALE,
} from '../../design'

export function DesignPage() {
  const reducedMotion = useReducedMotion()
  const [tab, setTab] = useState<'letters' | 'words' | 'disabled'>('letters')
  const [checked, setChecked] = useState(true)
  const [sliderVal, setSliderVal] = useState(0.8)
  const [modalOpen, setModalOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const [demoLetterIndex, setDemoLetterIndex] = useState(0)
  const [loadingBtn, setLoadingBtn] = useState(false)
  const sampleLetters = ['A', 'M', 'S', 'No sign']

  return (
    <motion.div
      variants={pageFadeUp}
      initial={reducedMotion ? false : 'initial'}
      animate="animate"
      className="mx-auto max-w-6xl space-y-12 py-4 text-[var(--ink)]"
    >
      <header className="border-b border-[var(--line)] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <Chip tone="accent">Dev Only Route: /design</Chip>
            <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
              SignSetu Design System
            </h1>
            <p className="max-w-2xl text-base text-[var(--ink-2)]">
              Warm paper surfaces, ink typography, flat vermilion accent, hairline borders, and flat colour fills with no card glow.
            </p>
          </div>
          <Chip>WCAG AA Verified</Chip>
        </div>
      </header>

      {/* 1. Brand Marks & Clear Space */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold">1. Brand Marks on Light & Dark Surfaces</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Panel surface="paper" className="space-y-4 p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
              On --paper (#F3EEE4) & --paper-2 (#EAE3D5)
            </p>
            <div className="flex flex-wrap items-center gap-6 border border-dashed border-[var(--line)] p-3">
              <Logo variant="logo" size="lg" clearSpace />
              <Logo variant="mark" size="lg" clearSpace />
            </div>
            <div className="rounded-[var(--radius-button)] bg-[var(--paper-2)] p-4">
              <Logo variant="logo" size="md" clearSpace />
            </div>
            <p className="text-sm text-[var(--ink-2)]">
              Setu means bridge. The five hangers represent the five fingers of a signing hand. Clear space equals one hanger height, with no box or glow behind the mark.
            </p>
          </Panel>

          <Panel surface="stage" className="space-y-4 p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--line)]">
              On --stage (#121110)
            </p>
            <div className="flex flex-wrap items-center gap-6 border border-dashed border-[var(--ink-2)] p-3">
              <Logo variant="logo-dark" size="lg" clearSpace />
              <Logo variant="mark-on-ink" size="lg" clearSpace />
            </div>
            <p className="text-sm text-[var(--paper)]">
              Dark surface uses signsetu-logo-dark.svg and signsetu-mark-on-ink.svg without shadow or glow filters.
            </p>
          </Panel>
        </div>
      </section>

      {/* 2. Color Tokens */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-semibold">2. Color Tokens</h2>
          <p className="font-mono text-xs text-[var(--muted)]">
            Vermilion tuned from #D9441E to #B83312 for AA text contrast
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {TOKEN_SWATCHES.map((swatch) => (
            <Panel key={swatch.name} surface="paper" className="overflow-hidden p-0">
              <div
                className="h-16 border-b border-[var(--line)]"
                style={{ backgroundColor: swatch.hex }}
              />
              <div className="space-y-1 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ink)]">{swatch.name}</span>
                  <span className="font-mono text-xs text-[var(--muted)]">{swatch.hex}</span>
                </div>
                <p className="text-xs text-[var(--ink-2)]">{swatch.role}</p>
                <p className="font-mono text-[11px] text-[var(--muted)]">{swatch.contrastNote}</p>
              </div>
            </Panel>
          ))}
        </div>
      </section>

      {/* 3. Typography & Type Scale */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold">3. Typography & Type Scale</h2>
        <Panel surface="paper" className="divide-y divide-[var(--line)] p-6">
          <div className="grid grid-cols-1 gap-6 pb-6 md:grid-cols-4">
            <div className="space-y-1">
              <span className="font-mono text-xs text-[var(--muted)]">Display / Headings</span>
              <p className="font-display text-2xl font-semibold">Bricolage Grotesque</p>
              <p className="font-display text-sm text-[var(--ink-2)]">Indian Sign Language: संकेत सेतु</p>
            </div>
            <div className="space-y-1">
              <span className="font-mono text-xs text-[var(--muted)]">Body & UI Text</span>
              <p className="font-sans text-2xl font-medium">Onest Variable</p>
              <p className="font-sans text-sm text-[var(--ink-2)]">Plain, readable sentences with Hindi fallback.</p>
            </div>
            <div className="space-y-1">
              <span className="font-mono text-xs text-[var(--muted)]">Numbers & IDs</span>
              <p className="font-mono text-2xl tabular-nums">Martian Mono</p>
              <p className="font-mono text-sm tabular-nums text-[var(--ink-2)]">13.4 FPS · 0.9735 · train_s1</p>
            </div>
            <div className="space-y-1">
              <span className="font-mono text-xs text-[var(--muted)]">Detected Letter & Quotes</span>
              <p className="font-serif text-4xl italic text-[var(--accent)]">Instrument Serif</p>
              <p className="font-serif text-sm text-[var(--ink-2)]">Regular & italic serif display</p>
            </div>
          </div>

          <div className="space-y-4 pt-6">
            {TYPE_SCALE.map((step) => (
              <div
                key={step.px}
                className="flex flex-col gap-2 border-b border-[var(--line)] pb-3 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between"
              >
                <div className="flex items-baseline gap-4">
                  <span className="w-16 shrink-0 font-mono text-xs text-[var(--muted)]">{step.px}px</span>
                  <span
                    className={step.px === 120 ? 'font-serif italic text-[var(--accent)]' : 'font-display'}
                    style={{
                      fontSize: `${step.px}px`,
                      lineHeight: step.lineHeight,
                      letterSpacing: step.tracking,
                    }}
                  >
                    {step.px === 120 ? 'A' : 'SignSetu'}
                  </span>
                </div>
                <span className="text-xs text-[var(--muted)]">{step.usage}</span>
              </div>
            ))}
          </div>
        </Panel>
      </section>

      {/* 4. Radius & Spacing Scales */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Panel surface="paper" className="space-y-4 p-6">
          <h2 className="font-display text-xl font-semibold">4. Shape & Radius Scale</h2>
          <div className="grid grid-cols-2 gap-4">
            {Object.entries(RADIUS_SCALE).map(([name, val]) => (
              <div key={name} className="space-y-1.5">
                <div
                  className="h-12 border border-[var(--ink)] bg-[var(--paper-2)]"
                  style={{ borderRadius: val }}
                />
                <p className="font-mono text-xs text-[var(--ink)]">
                  {name}: {val}
                </p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel surface="paper" className="space-y-4 p-6">
          <h2 className="font-display text-xl font-semibold">5. Spacing Scale & Motion Presets</h2>
          <div className="space-y-2">
            {SPACING_SCALE.map((s) => (
              <div key={s.token} className="flex items-center gap-3">
                <span className="w-24 font-mono text-xs text-[var(--muted)]">
                  {s.token} ({s.px}px)
                </span>
                <div className="h-2.5 bg-[var(--accent)]" style={{ width: `${s.px * 2}px` }} />
              </div>
            ))}
          </div>
          <div className="border-t border-[var(--line)] pt-3 font-mono text-xs text-[var(--ink-2)]">
            <p>Springs: springSnappy ({String(springSnappy.stiffness)}/{String(springSnappy.damping)}), springGentle ({String(springGentle.stiffness)}/{String(springGentle.damping)})</p>
            <p>Durations: {DURATION_FAST}s, {DURATION_BASE}s, {DURATION_SLOW}s</p>
          </div>
        </Panel>
      </section>

      {/* 6. All UI Components (Light Surface) */}
      <section className="space-y-6">
        <h2 className="font-display text-xl font-semibold">6. UI Components (Interactive, Focus, Active, Disabled, Loading)</h2>

        <Panel surface="paper" className="space-y-6 p-6">
          <div className="space-y-3">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Buttons & IconButtons (6px radius, zero shadow)</h3>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" icon={<Camera size={16} weight="regular" />}>Start recording</Button>
              <Button variant="secondary" icon={<Copy size={16} weight="regular" />}>Copy text</Button>
              <Button variant="ghost" icon={<SpeakerHigh size={16} weight="regular" />}>Speak</Button>
              <Button variant="danger" icon={<Trash size={16} weight="regular" />}>Clear</Button>
              <Button variant="primary" active>Active</Button>
              <Button variant="secondary" disabled>Disabled</Button>
              <Button
                variant="primary"
                loading={loadingBtn}
                onClick={() => {
                  setLoadingBtn(true)
                  window.setTimeout(() => setLoadingBtn(false), 1200)
                }}
              >
                {loadingBtn ? 'Loading' : 'Trigger loading'}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
              <IconButton aria-label="Settings" icon={<SlidersHorizontal size={16} weight="regular" />} />
              <IconButton aria-label="Active setting" active icon={<Hand size={16} weight="regular" />} />
              <IconButton aria-label="Loading icon" loading icon={<Hand size={16} weight="regular" />} />
              <IconButton aria-label="Disabled icon" disabled icon={<Trash size={16} weight="regular" />} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-[var(--line)] pt-6 md:grid-cols-2">
            <div className="space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Chips (2px radius)</h3>
              <div className="flex flex-wrap items-center gap-2">
                <Chip>Static neutral</Chip>
                <Chip tone="accent">Accent</Chip>
                <Chip tone="ok">Backend online</Chip>
                <Chip tone="err">Backend offline</Chip>
                <Chip selected onClick={() => setToastMsg('Selected chip clicked')}>Clickable selected</Chip>
                <Chip onClick={() => setToastMsg('Chip clicked')}>Clickable</Chip>
                <Chip disabled onClick={() => undefined}>Disabled</Chip>
                <Chip loading>Loading</Chip>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Tabs (segmented layoutId indicator)</h3>
              <Tabs<'letters' | 'words' | 'disabled'>
                label="Demo mode tabs"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'letters', label: 'Letters' },
                  { id: 'words', label: 'Words' },
                  { id: 'disabled', label: 'Disabled', disabled: true },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-[var(--line)] pt-6 md:grid-cols-3">
            <div className="space-y-4">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Toggle & Kbd</h3>
              <div className="flex items-center justify-between">
                <span className="text-sm">Mirror webcam</span>
                <Toggle checked={checked} onChange={setChecked} label="Mirror webcam" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-[var(--muted)]">Disabled / Loading</span>
                <div className="flex items-center gap-2">
                  <Toggle checked={false} onChange={() => undefined} disabled label="Disabled toggle" />
                  <Toggle checked loading onChange={() => undefined} label="Loading toggle" />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Kbd>Alt C</Kbd>
                <Kbd>Alt S</Kbd>
                <Kbd disabled>Disabled</Kbd>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Slider & ProgressBar (2px)</h3>
              <Slider
                label="Stability threshold"
                min={0.5}
                max={0.95}
                step={0.05}
                value={sliderVal}
                onChange={setSliderVal}
              />
              <ProgressBar value={sliderVal * 100} label="Confidence" />
              <ProgressBar value={45} tone="muted" loading label="Loading bar" />
              <ProgressBar value={70} disabled label="Disabled bar" />
            </div>

            <div className="space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">ProgressRing & Letter Swap</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={sliderVal} size={64} stroke={4} label="Hold ring">
                  {Math.round(sliderVal * 100)}%
                </ProgressRing>
                <ProgressRing value={0.6} size={48} loading label="Loading ring" />
                <div className="flex items-center gap-3">
                  <motion.span
                    key={sampleLetters[demoLetterIndex]}
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : springSnappy}
                    className="font-serif text-5xl italic text-[var(--accent)]"
                  >
                    {sampleLetters[demoLetterIndex]}
                  </motion.span>
                  <Button
                    size="sm"
                    onClick={() => setDemoLetterIndex((i) => (i + 1) % sampleLetters.length)}
                  >
                    Swap
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-[var(--line)] pt-6 md:grid-cols-2">
            <div className="space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Panels: Static vs Clickable</h3>
              <Panel surface="raised" className="p-4">
                <p className="text-sm font-medium">Static raised panel (--paper-2, 10px radius)</p>
                <p className="text-xs text-[var(--muted)]">Non-clickable panels do not lift or shift on hover.</p>
              </Panel>
              <ClickablePanel
                active
                className="p-4"
                onClick={() => setToastMsg('ClickablePanel pressed')}
              >
                <p className="text-sm font-medium">ClickablePanel (active + hoverable)</p>
                <p className="text-xs text-[var(--muted)]">Hover and focus states apply strictly to interactive elements.</p>
              </ClickablePanel>
            </div>

            <div className="space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--muted)]">Tooltip, Toast & Modal Overlays</h3>
              <div className="flex flex-wrap gap-3">
                <Tooltip content="Shortcut: Alt + C">
                  <Button variant="secondary" icon={<Copy size={16} weight="regular" />}>
                    Hover or focus me
                  </Button>
                </Tooltip>
                <Button onClick={() => setToastMsg('Copied output text to clipboard')}>
                  Show Toast
                </Button>
                <Button onClick={() => setModalOpen(true)}>Open Modal</Button>
                <Button onClick={() => setDrawerOpen(true)}>Open Drawer</Button>
              </div>
              <EmptyState
                icon={<WarningCircle size={20} weight="regular" />}
                title="Words mode is coming soon"
                description="The model has not been trained yet."
                surface="raised"
              />
            </div>
          </div>
        </Panel>

        {/* Dark stage component preview */}
        <Panel surface="stage" radius="square" className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--ink-2)] pb-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-[var(--paper)]">
                Camera Stage Surface (--stage #121110, square radius)
              </h3>
              <p className="text-xs text-[var(--line)]">
                Status strip and landmark error state contrast preview
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-xs text-[var(--paper)]">
              <span>14.8 FPS</span>
              <span>Hands: 2</span>
            </div>
          </div>
          <EmptyState
            surface="stage"
            icon={<Camera size={22} weight="regular" />}
            title="Show one or both hands"
            description="Hand 1 draws in accent (#B83312) and Hand 2 draws in paper (#F3EEE4) with 1.5px lines."
            action={
              <Button variant="primary" onClick={() => setToastMsg('Retry triggered on dark stage')}>
                Retry camera
              </Button>
            }
          />
        </Panel>
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Centered Dialog Preview">
        <p className="text-sm text-[var(--ink-2)]">
          Solid --paper dialog over a plain translucent ink scrim.
        </p>
      </Modal>

      <Modal open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Side Drawer Preview" side>
        <p className="text-sm text-[var(--ink-2)]">
          Side drawers reuse the exact same Modal component with side=true.
        </p>
      </Modal>

      <ToastRegion>
        {toastMsg && <Toast key={toastMsg} message={toastMsg} onClose={() => setToastMsg('')} />}
      </ToastRegion>
    </motion.div>
  )
}
