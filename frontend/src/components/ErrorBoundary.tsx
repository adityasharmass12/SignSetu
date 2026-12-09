import { Component, type ErrorInfo, type ReactNode } from 'react'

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
          className="rounded-2xl border border-red-500/40 bg-red-950/20 p-6 space-y-3"
        >
          <h2 className="text-base font-semibold text-red-200">
            Something went wrong on {this.props.pageName}
          </h2>
          <p className="text-sm font-mono text-red-300/90">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 cursor-pointer"
          >
            Try again
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
