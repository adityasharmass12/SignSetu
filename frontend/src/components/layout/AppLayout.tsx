import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Camera,
  ChartBar,
  Database,
  Info,
  SlidersHorizontal,
} from '@phosphor-icons/react'
import { lazy, Suspense } from 'react'
import {
  BrowserRouter,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router'
import { pageFadeUp, springSnappy } from '../../design/motion'
import { ErrorBoundary } from '../ErrorBoundary'
import { Button, IconButton, Logo, Tooltip } from '../ui'
import { useBackendStatus } from '../../lib/api'
import { AboutPage } from '../../features/about/AboutPage'
import { CollectPage } from '../../features/collect/CollectPage'
import { DashboardPage } from '../../features/dashboard/DashboardPage'
import { ContactPage } from '../../features/legal/ContactPage'
import { PrivacyPage } from '../../features/legal/PrivacyPage'
import { RefundPage } from '../../features/legal/RefundPage'
import { TermsPage } from '../../features/legal/TermsPage'
import { LivePage } from '../../features/live/LivePage'

const DesignPage = import.meta.env.DEV
  ? lazy(() =>
      import('../../features/design/DesignPage').then((m) => ({
        default: m.DesignPage,
      }))
    )
  : null

const NAVIGATION = [
  { to: '/', label: 'Live', icon: Camera, end: true },
  { to: '/collect', label: 'Collect', icon: Database, end: false },
  { to: '/dashboard', label: 'Dashboard', icon: ChartBar, end: false },
  { to: '/about', label: 'About', icon: Info, end: false },
] as const

const FOOTER_LINKS = [
  { to: '/privacy', label: 'Privacy' },
  { to: '/terms', label: 'Terms' },
  { to: '/refund', label: 'Refund' },
  { to: '/contact', label: 'Contact' },
] as const

function Shell() {
  const { status: backendStatus } = useBackendStatus()
  const location = useLocation()
  const navigate = useNavigate()
  const reducedMotion = useReducedMotion()

  const openSettings = () => {
    if (location.pathname !== '/') {
      navigate('/?settings=1')
      return
    }
    window.dispatchEvent(new Event('signsetu:open-settings'))
  }

  const statusText =
    backendStatus === 'online'
      ? 'Backend online'
      : backendStatus === 'checking'
        ? 'Backend checking'
        : 'Backend offline'

  const statusTooltip =
    backendStatus === 'online'
      ? 'Optional Django API is reachable for metrics and sample sync.'
      : 'Frontend inference still works in your browser without a backend.'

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
      <Route
        path="/about"
        element={
          <ErrorBoundary pageName="About">
            <AboutPage />
          </ErrorBoundary>
        }
      />
      <Route
        path="/privacy"
        element={
          <ErrorBoundary pageName="Privacy">
            <PrivacyPage />
          </ErrorBoundary>
        }
      />
      <Route
        path="/terms"
        element={
          <ErrorBoundary pageName="Terms">
            <TermsPage />
          </ErrorBoundary>
        }
      />
      <Route
        path="/refund"
        element={
          <ErrorBoundary pageName="Refund">
            <RefundPage />
          </ErrorBoundary>
        }
      />
      <Route
        path="/contact"
        element={
          <ErrorBoundary pageName="Contact">
            <ContactPage />
          </ErrorBoundary>
        }
      />
      {import.meta.env.DEV && DesignPage && (
        <Route
          path="/design"
          element={
            <ErrorBoundary pageName="Design System">
              <Suspense
                fallback={
                  <div className="py-12 text-sm text-[var(--muted)]">
                    Loading design system...
                  </div>
                }
              >
                <DesignPage />
              </Suspense>
            </ErrorBoundary>
          }
        />
      )}
      <Route
        path="*"
        element={
          <section className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 text-center">
            <Logo variant="mark" size="lg" alt="SignSetu" clearSpace />
            <p className="font-mono mt-4 text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
              404 · Not found
            </p>
            <h1 className="font-display mt-3 text-3xl font-semibold text-[var(--ink)]">
              This page was not found.
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-2)]">
              Check the web address or return to live sign recognition.
            </p>
            <div className="mt-6">
              <Button variant="primary" onClick={() => navigate('/')}>
                Go to Live recognition
              </Button>
            </div>
          </section>
        }
      />
    </Routes>
  )

  return (
    <div className="flex min-h-screen flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Sticky top bar: the only blurred element in the application */}
      <header className="sticky top-0 z-[var(--z-header)] border-b border-[var(--line)] bg-[#F3EEE4]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-8">
          <div className="flex items-center gap-8">
            <NavLink
              to="/"
              aria-label="SignSetu home"
              className="inline-flex shrink-0 items-center rounded-[var(--radius-button)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <span className="max-[379px]:inline-flex min-[380px]:hidden">
                <Logo variant="mark" size="sm" alt="SignSetu" clearSpace />
              </span>
              <span className="max-[379px]:hidden min-[380px]:inline-flex">
                <Logo variant="logo" size="md" alt="SignSetu" clearSpace />
              </span>
            </NavLink>

            <nav aria-label="Main navigation" className="hidden items-center gap-6 md:flex">
              {NAVIGATION.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className="relative py-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={
                          isActive
                            ? 'text-[var(--ink)]'
                            : 'text-[var(--muted)] transition-colors hover:text-[var(--ink)]'
                        }
                      >
                        {label}
                      </span>
                      {isActive && (
                        <motion.span
                          layoutId="top-nav-underline"
                          transition={reducedMotion ? { duration: 0 } : springSnappy}
                          className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]"
                        />
                      )}
                    </>
                  )}
                </NavLink>
              ))}
              {import.meta.env.DEV && (
                <NavLink
                  to="/design"
                  className="relative py-2.5 font-mono text-xs focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={
                          isActive
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--muted)] transition-colors hover:text-[var(--ink)]'
                        }
                      >
                        /design
                      </span>
                      {isActive && (
                        <motion.span
                          layoutId="top-nav-underline"
                          transition={reducedMotion ? { duration: 0 } : springSnappy}
                          className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]"
                        />
                      )}
                    </>
                  )}
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Tooltip content={statusTooltip} placement="bottom" align="end">
              <span
                tabIndex={0}
                className="inline-flex items-center gap-2 rounded-[var(--radius-chip)] border border-[var(--line)] bg-[var(--paper-2)] px-2.5 py-1.5 font-mono text-xs text-[var(--ink-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    backendStatus === 'online'
                      ? 'bg-[var(--ok)]'
                      : backendStatus === 'checking'
                        ? 'bg-[var(--muted)]'
                        : 'bg-[var(--err)]'
                  }`}
                />
                <span>{statusText}</span>
              </span>
            </Tooltip>

            <Tooltip content="Recognition settings" placement="bottom" align="end">
              <IconButton
                aria-label="Open recognition settings"
                variant="secondary"
                size="sm"
                onClick={openSettings}
                icon={<SlidersHorizontal size={17} weight="regular" />}
              />
            </Tooltip>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-10 pt-8 sm:px-8 md:pb-12">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            variants={pageFadeUp}
            initial={reducedMotion ? false : 'initial'}
            animate="animate"
            exit={reducedMotion ? undefined : 'exit'}
          >
            {routePages}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-[var(--line)] bg-[var(--paper)] pb-20 md:pb-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <Logo variant="logo" size="sm" alt="SignSetu" clearSpace />
            <p className="text-xs text-[var(--ink-2)]">
              Real-time Indian Sign Language recognition that runs in your browser.
            </p>
          </div>
          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-5 text-xs">
            {FOOTER_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-[var(--radius-chip)] py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    isActive
                      ? 'font-medium text-[var(--accent)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </footer>

      {/* Mobile bottom tab bar (solid surface, no blur) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-[var(--z-header)] grid grid-cols-4 border-t border-[var(--line)] bg-[var(--paper)] md:hidden"
      >
        {NAVIGATION.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `relative flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)] ${
                isActive ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 top-0 h-0.5 bg-[var(--accent)]"
                  />
                )}
                <Icon size={18} weight="regular" aria-hidden="true" />
                <span>{label}</span>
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
