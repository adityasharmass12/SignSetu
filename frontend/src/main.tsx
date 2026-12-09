import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import displayFontUrl from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2?url'
import bodyFontUrl from '@fontsource-variable/onest/files/onest-latin-wght-normal.woff2?url'
import './index.css'
import App from './App.tsx'

function preloadFont(href: string) {
  if (typeof document === 'undefined') return
  const existing = document.head.querySelector(`link[rel="preload"][href="${href}"]`)
  if (existing) return
  const link = document.createElement('link')
  link.rel = 'preload'
  link.as = 'font'
  link.type = 'font/woff2'
  link.crossOrigin = 'anonymous'
  link.href = href
  document.head.appendChild(link)
}

preloadFont(displayFontUrl)
preloadFont(bodyFontUrl)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
