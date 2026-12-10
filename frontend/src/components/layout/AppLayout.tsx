import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Camera,
  ChartBar,
  Database,
  Info,
  SlidersHorizontal,
} from '@phosphor-icons/react'
import { lazy, Suspense, type ComponentType } from 'react'
import {
  BrowserRouter,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router'
import { DEV_TOOLS, SHOW_DASHBOARD } from '../../config/flags'
import { pageFadeUp, springSnappy } from '../../design/motion'
import { ErrorBoundary } from '../ErrorBoundary'
import { Button, IconButton, Logo, Tooltip } from '../ui'
import { AboutPage } from '../../features/about/AboutPage'
import { PrivacyPage } from '../../features/legal/PrivacyPage'
import { LivePage } from '../../features/live/LivePage'

const BackendStatusBadge =
  import.meta.env.DEV && DEV_TOOLS
    ? lazy(() =>
        import('./BackendStatusBadge').then((m) => ({
          default: m.BackendStatusBadge,
        }))
      )
    : null

const CollectPage =
  import.meta.env.DEV && DEV_TOOLS
    ? lazy(() =>
        import('../../features/collect/CollectPage').then((m) => ({
          default: m.CollectPage,
        }))
      )
    : null

const DashboardPage =
  (import.meta.env.DEV || import.meta.env.VITE_SHOW_DASHBOARD === 'true') &&
  SHOW_DASHBOARD
    ? lazy(() =>
        import('../../features/dashboard/DashboardPage').then((m) => ({
          default: m.DashboardPage,
        }))
      )
    : null

const DesignPage =
  import.meta.env.DEV && DEV_TOOLS
    ? lazy(() =>
        import('../../features/design/DesignPage').then((m) => ({
          default: m.DesignPage,
        }))
      )
    : null

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{
    size?: number
    weight?: 'regular'
    'aria-hidden'?: boolean | 'true' | 'false'
  }>
  end: boolean
}

const NAVIGATION: NavItem[] = [
  { to: '/', label: 'Live', icon: Camera, end: true },
  ...(DEV_TOOLS
    ? [{ to: '/collect', label: 'Collect', icon: Database, end: false }]
    : []),
  ...(SHOW_DASHBOARD
    ? [{ to: '/dashboard', label: 'Dashboard', icon: ChartBar, end: false }]
    : []),
  { to: '/about', label: 'About', icon: Info, end: false },
]

const MOBILE_GRID_COLS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
}

function NotFoundPage() {
  const navigate = useNavigate()
  return (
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
  )
}

function Shell() {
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
      {CollectPage && (
        <Route
          path="/collect"
          element={
            <ErrorBoundary pageName="Data Collection">
              <Suspense
                fallback={
                  <div className="py-12 text-sm text-[var(--muted)]">
                    Loading...
                  </div>
                }
              >
                <CollectPage />
              </Suspense>
            </ErrorBoundary>
          }
        />
      )}
      {DashboardPage && (
        <Route
          path="/dashboard"
          element={
            <ErrorBoundary pageName="Dashboard">
              <Suspense
                fallback={
                  <div className="py-12 text-sm text-[var(--muted)]">
                    Loading...
                  </div>
                }
              >
                <DashboardPage />
              </Suspense>
            </ErrorBoundary>
          }
        />
      )}
      {DesignPage && (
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
      <Route path="*" element={<NotFoundPage />} />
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
              {DEV_TOOLS && DesignPage && (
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
            {DEV_TOOLS && BackendStatusBadge && (
              <Suspense fallback={null}>
                <BackendStatusBadge />
              </Suspense>
            )}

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
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-6 sm:px-8">
          <Logo variant="logo" size="sm" alt="SignSetu" clearSpace />
          <nav aria-label="Footer links" className="text-xs">
            <NavLink
              to="/privacy"
              className={({ isActive }) =>
                `rounded-[var(--radius-chip)] py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isActive
                    ? 'font-medium text-[var(--accent)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`
              }
            >
              Privacy
            </NavLink>
          </nav>
        </div>
      </footer>

      {/* Mobile bottom tab bar (solid surface, no blur) */}
      <nav
        aria-label="Mobile navigation"
        className={`fixed inset-x-0 bottom-0 z-[var(--z-header)] grid ${
          MOBILE_GRID_COLS[NAVIGATION.length] ?? 'grid-cols-2'
        } border-t border-[var(--line)] bg-[var(--paper)] md:hidden`}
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
