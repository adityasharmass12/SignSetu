import { Button, type ButtonProps } from './Button'

export interface IconButtonProps extends Omit<ButtonProps, 'children'> {
  'aria-label': string
}

const SQUARE_SIZE = {
  sm: 'h-8 w-8 min-h-8 !p-0',
  md: 'h-10 w-10 min-h-10 !p-0',
  lg: 'h-12 w-12 min-h-12 !p-0',
} as const

export function IconButton({
  size = 'md',
  className = '',
  ...props
}: IconButtonProps) {
  return (
    <Button
      size={size}
      className={`${SQUARE_SIZE[size]} ${className}`}
      {...props}
    />
  )
}
