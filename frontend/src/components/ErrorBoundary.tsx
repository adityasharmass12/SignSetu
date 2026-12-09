import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from './ui/Button'

interface ErrorBoundaryProps {
  pageName: string
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.pageName}] UI error:`, error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--err)] bg-[var(--paper-2)] p-6 text-[var(--ink)]"
        >
          <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
            Something went wrong on {this.props.pageName}
          </h2>
          <p className="font-mono text-sm text-[var(--err)]">
            {this.state.message}
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Try again
          </Button>
        </div>
      )
    }

    return this.props.children
  }
}
