import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url))

const PROD_BRAND_FILES = new Set([
  'signsetu-logo.svg',
  'signsetu-mark.svg',
  'signsetu-mark-on-ink.svg',
  'signsetu-icon-32.png',
  'signsetu-icon-180.png',
  'signsetu-logo.png',
])

function stripUnusedOrtWasm(): Plugin {
  return {
    name: 'strip-unused-ort-wasm',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        if (/^assets\/ort-wasm-simd-threaded.*\.wasm$/.test(fileName)) {
          delete bundle[fileName]
        }
      }
    },
  }
}

function copyFilteredPublicDir(options: {
  includeReports: boolean
  includeWords: boolean
  includeAllBrand: boolean
}): Plugin {
  return {
    name: 'copy-filtered-public-dir',
    apply: 'build',
    writeBundle() {
      const publicDir = path.resolve(CONFIG_DIR, 'public')
      const outDir = path.resolve(CONFIG_DIR, 'dist')
      if (!fs.existsSync(publicDir)) return

      const walkAndCopy = (srcDir: string) => {
        for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
          const srcPath = path.join(srcDir, entry.name)
          const rel = path.relative(publicDir, srcPath).replace(/\\/g, '/')

          if (entry.isDirectory()) {
            if (rel === 'reports' && !options.includeReports) continue
            if (rel === 'model_seq' && !options.includeWords) continue
            walkAndCopy(srcPath)
            continue
          }

          if (rel === 'favicon.svg') continue
          if (rel.startsWith('reports/') && !options.includeReports) continue
          if (rel.startsWith('model_seq/') && !options.includeWords) continue
          if (
            rel.startsWith('brand/') &&
            !options.includeAllBrand &&
            !PROD_BRAND_FILES.has(path.basename(rel))
          ) {
            continue
          }

          const destPath = path.join(outDir, rel)
          fs.mkdirSync(path.dirname(destPath), { recursive: true })
          fs.copyFileSync(srcPath, destPath)
        }
      }

      walkAndCopy(publicDir)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, CONFIG_DIR, 'VITE_')
  const showDashboard =
    (process.env.VITE_SHOW_DASHBOARD ?? env.VITE_SHOW_DASHBOARD) === 'true'
  const enableWords =
    (process.env.VITE_ENABLE_WORDS ?? env.VITE_ENABLE_WORDS) === 'true'
  const devTools =
    mode === 'development' &&
    (process.env.VITE_DEV_TOOLS ?? env.VITE_DEV_TOOLS) !== 'false'
  const devApiProxyTarget =
    process.env.BACKEND_URL ||
    process.env.VITE_API_PROXY_TARGET ||
    env.VITE_API_PROXY_TARGET ||
    'http://127.0.0.1:8000'

  return {
    plugins: [
      react(),
      tailwindcss(),
      stripUnusedOrtWasm(),
      copyFilteredPublicDir({
        includeReports: showDashboard,
        includeWords: enableWords,
        includeAllBrand: devTools,
      }),
    ],
    server: {
      proxy: {
        '/api': {
          target: devApiProxyTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      copyPublicDir: false,
    },
    optimizeDeps: {
      exclude: ['onnxruntime-web'],
    },
  }
})
