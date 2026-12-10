import { Tooltip } from '../ui'
import { useBackendStatus } from '../../lib/api'

export function BackendStatusBadge() {
  const { status: backendStatus } = useBackendStatus()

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

  return (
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
  )
}
