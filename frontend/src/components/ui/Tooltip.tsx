import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'
import { OVERLAY_SHADOW } from '../../design/tokens'

export interface TooltipProps {
  content: string
  children: ReactNode
  disabled?: boolean
}

export function Tooltip({ content, children, disabled = false }: TooltipProps) {
  const id = useId()
  if (disabled) {
    return <span className="inline-flex">{children}</span>
  }

  return (
    <span className="group relative inline-flex">
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
            'aria-describedby': id,
          })
        : children}
      <span
        id={id}
        role="tooltip"
        style={{ boxShadow: OVERLAY_SHADOW }}
        className="pointer-events-none absolute bottom-full left-1/2 z-[var(--z-popover)] mb-2 w-max max-w-60 -translate-x-1/2 rounded-[var(--radius-button)] bg-[var(--ink)] px-2.5 py-1.5 text-xs text-[var(--paper)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {content}
      </span>
    </span>
  )
}
