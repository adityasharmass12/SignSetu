import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'
import { OVERLAY_SHADOW } from '../../design/tokens'

export interface TooltipProps {
  content: string
  children: ReactNode
  disabled?: boolean
  placement?: 'top' | 'bottom'
  align?: 'center' | 'end'
}

export function Tooltip({
  content,
  children,
  disabled = false,
  placement = 'top',
  align = 'center',
}: TooltipProps) {
  const id = useId()
  if (disabled) {
    return <span className="inline-flex">{children}</span>
  }

  const verticalClass =
    placement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
  const alignClass =
    align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'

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
        className={`invisible pointer-events-none absolute z-[var(--z-popover)] w-max max-w-60 rounded-[var(--radius-button)] bg-[var(--ink)] px-2.5 py-1.5 text-xs text-[var(--paper)] opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 ${verticalClass} ${alignClass}`}
      >
        {content}
      </span>
    </span>
  )
}
