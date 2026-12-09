import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Activity,
  ChartNoAxesCombined,
  Database,
  Hand,
  Settings2,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  BrowserRouter,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router'
import { pageTransition } from '../../design/motion'
import { ErrorBoundary } from '../ErrorBoundary'
import { Tooltip } from '../ui'
import { useBackendStatus } from '../../lib/api'
import { CollectPage } from '../../features/collect/CollectPage'
import { DashboardPage } from '../../features/dashboard/DashboardPage'
import { LivePage } from '../../features/live/LivePage'

const DesignPage = import.meta.env.DEV
  ? lazy(() => import('../../features/design/DesignPage').then((m) => ({ default: m.DesignPage })))
  : null

const navigation = [
  { to: '/', label: 'Live', icon: Activity, end: true },
  { to: '/collect', label: 'Collect', icon: Database, end: false },
  { to: '/dashboard', label: 'Dashboard', icon: ChartNoAxesCombined, end: false },
]

function Shell() {
  const { status: backendStatus } = useBackendStatus()
  const location = useLocation()
  const navigate = useNavigate()
  const reducedMotion = useReducedMotion()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const updateScroll = () => setScrolled(window.scrollY > 8)
    updateScroll()
    window.addEventListener('scroll', updateScroll, { passive: true })
    return () => window.removeEventListener('scroll', updateScroll)
  }, [])

  const openSettings = () => {
    if (location.pathname !== '/') {
      navigate('/?settings=1')
      return
    }
    window.dispatchEvent(new Event('signsetu:open-settings'))
  }

  const routePages = (
    <Routes location={location}>
      <Route
        path="/"
        element={
          <ErrorBoundary pageName="Live Recognition">
            <LivePage />
          </ErrorBoundary>
        }
      />
      <Route
        path="/collect"
        element={
          <ErrorBoundary pageName="Data Collection">
            <CollectPage />
          </ErrorBoundary>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ErrorBoundary pageName="Dashboard">
            <DashboardPage />
          </ErrorBoundary>
        }
      />
      {import.meta.env.DEV && DesignPage && (
        <Route
          path="/design"
          element={
            <ErrorBoundary pageName="Design System">
              <Suspense fallback={<div className="p-8 text-sm text-[var(--muted)]">Loading design system...</div>}>
                <DesignPage />
              </Suspense>
            </ErrorBoundary>
          }
        />
      )}
      <Route
        path="*"
        element={
          <section className="mx-auto flex min-h-[65vh] max-w-xl flex-col items-center justify-center px-6 text-center">
            <div className="mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-violet-300/15 bg-violet-400/10 text-violet-200">
              <Hand size={28} strokeWidth={1.6} />
            </div>
            <p className="font-mono text-xs uppercase tracking-[0.24em] text-violet-200">404 · not found</p>
            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight">This sign isn’t in the set.</h1>
            <p className="mt-3 text-sm text-neutral-400">The page may have moved, or the link may be incorrect.</p>
            <NavLink to="/" className="mt-6 rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm text-white transition-colors hover:bg-white/10">
              Return to Live
            </NavLink>
          </section>
        }
      />
    </Routes>
  )

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip">
      <div aria-hidden="true" className="ambient-grid pointer-events-none fixed inset-x-0 top-0 z-[-1] h-[36rem] opacity-40" />
      <header
        className={`sticky top-0 z-[var(--z-header)] border-b border-white/[0.07] px-4 transition-[background,backdrop-filter,padding] duration-300 sm:px-7 ${
          scrolled
            ? 'glass-surface bg-neutral-950/85 py-3'
            : 'bg-neutral-950/45 py-4 backdrop-blur-md'
        }`}
      >
        <div className="mx-auto flex max-w-[1480px] items-center justify-between gap-5">
          <NavLink to="/" aria-label="SignSetu home" className="group flex shrink-0 items-center gap-3">
            <span className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-xl border border-violet-300/25 bg-gradient-to-br from-violet-500/25 to-cyan-400/10 text-violet-100 shadow-[0_0_26px_rgb(139_92_246/14%)]">
              <Hand size={19} strokeWidth={1.8} />
              <span className="absolute -bottom-2 -right-2 h-5 w-5 rounded-full bg-cyan-300/35 blur-md" />
            </span>
            <span className="leading-tight">
              <span className="font-display block text-[17px] font-semibold tracking-[-0.04em] text-white">SignSetu</span>
              <span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Indian Sign Language</span>
            </span>
          </NavLink>

          <nav aria-label="Main navigation" className="hidden items-center gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-1 md:flex">
            {navigation.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className="relative rounded-xl px-4 py-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="active-nav"
                        transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 32 }}
                        className="absolute inset-0 rounded-xl border border-white/[0.08] bg-gradient-to-r from-violet-400/15 to-cyan-300/[0.06] shadow-[inset_0_1px_0_rgb(255_255_255/7%)]"
                      />
                    )}
                    <span className={`relative z-10 inline-flex items-center gap-2 ${isActive ? 'text-white' : 'text-neutral-400 transition-colors hover:text-neutral-100'}`}>
                      <Icon size={15} strokeWidth={1.8} />
                      {label}
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Tooltip content={`Backend ${backendStatus}`}>
              <span className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.035] px-3 text-[11px] text-neutral-300">
                <span className={`h-1.5 w-1.5 rounded-full ${backendStatus === 'online' ? 'bg-emerald-300 shadow-[0_0_10px_rgb(110_231_183/70%)]' : backendStatus === 'checking' ? 'animate-pulse bg-amber-300' : 'bg-rose-300'}`} />
                <span className="hidden sm:inline">{backendStatus === 'online' ? 'Online' : backendStatus === 'checking' ? 'Checking' : 'Offline'}</span>
                <span className="sr-only">Backend status: {backendStatus}</span>
              </span>
            </Tooltip>
            <Tooltip content="Recognition settings">
              <button
                type="button"
                aria-label="Open recognition settings"
                onClick={openSettings}
                className="grid h-9 w-9 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.035] text-neutral-300 transition-all hover:border-violet-300/20 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <Settings2 size={17} strokeWidth={1.8} />
              </button>
            </Tooltip>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 pb-24 pt-7 sm:px-7 sm:pt-9 md:pb-10">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 7 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={pageTransition}
          >
            {routePages}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="hidden border-t border-white/[0.05] px-7 py-5 text-center text-[11px] text-neutral-600 md:block">
        SignSetu <span className="mx-1.5 text-neutral-700">·</span> Sign recognition, made accessible.
      </footer>

      <nav aria-label="Mobile navigation" className="glass-surface fixed inset-x-3 bottom-3 z-40 grid grid-cols-3 rounded-2xl p-1.5 shadow-2xl md:hidden">
        {navigation.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="mobile-nav-active" className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-400/15 to-cyan-300/[0.06]" />}
                <Icon className={`relative z-10 ${isActive ? 'text-violet-200' : 'text-neutral-500'}`} size={17} />
                <span className={`relative z-10 ${isActive ? 'text-neutral-100' : 'text-neutral-500'}`}>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  )
}

export default App
