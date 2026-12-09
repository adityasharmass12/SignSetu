export type LogoVariant = 'logo' | 'logo-dark' | 'mark' | 'mark-on-ink'
export type LogoSize = 'sm' | 'md' | 'lg'

const LOGO_SRC: Record<LogoVariant, string> = {
  logo: '/brand/signsetu-logo.svg',
  'logo-dark': '/brand/signsetu-logo-dark.svg',
  mark: '/brand/signsetu-mark.svg',
  'mark-on-ink': '/brand/signsetu-mark-on-ink.svg',
}

const HEIGHT_CLASS: Record<LogoVariant, Record<LogoSize, string>> = {
  logo: { sm: 'h-6', md: 'h-7 sm:h-8', lg: 'h-12 sm:h-14' },
  'logo-dark': { sm: 'h-6', md: 'h-7 sm:h-8', lg: 'h-12 sm:h-14' },
  mark: { sm: 'h-6 w-6', md: 'h-8 w-8', lg: 'h-14 w-14' },
  'mark-on-ink': { sm: 'h-6 w-6', md: 'h-8 w-8', lg: 'h-14 w-14' },
}

const CLEAR_SPACE_CLASS: Record<LogoSize, string> = {
  sm: 'p-1.5',
  md: 'p-2',
  lg: 'p-3.5',
}

export interface LogoProps {
  variant?: LogoVariant
  size?: LogoSize
  alt?: string
  clearSpace?: boolean
  loading?: boolean
  className?: string
}

export function Logo({
  variant = 'logo',
  size = 'md',
  alt = 'SignSetu',
  clearSpace = false,
  loading = false,
  className = '',
}: LogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${
        clearSpace ? CLEAR_SPACE_CLASS[size] : ''
      } ${loading ? 'opacity-60' : ''} ${className}`}
    >
      <img
        src={LOGO_SRC[variant]}
        alt={alt}
        className={`w-auto select-none object-contain ${HEIGHT_CLASS[variant][size]}`}
      />
    </span>
  )
}
