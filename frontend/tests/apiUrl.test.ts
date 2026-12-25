import assert from 'node:assert/strict'
import { buildApiUrl, resolveApiConfig } from '../src/lib/apiConfig.ts'

// 1. Production with unset VITE_API_URL disables all backend calls
assert.deepEqual(resolveApiConfig('', false), { enabled: false, baseUrl: '' })
assert.deepEqual(resolveApiConfig('   ', false), { enabled: false, baseUrl: '' })
assert.deepEqual(resolveApiConfig(undefined, false), { enabled: false, baseUrl: '' })

// 2. Development with unset VITE_API_URL uses same-origin /api (Vite proxy or vercel dev)
assert.deepEqual(resolveApiConfig('', true), { enabled: true, baseUrl: '' })
assert.deepEqual(resolveApiConfig(undefined, true), { enabled: true, baseUrl: '' })

// 3. Same-origin production setting ("/" or "same-origin") enables API without "//api/..."
assert.deepEqual(resolveApiConfig('/', false), { enabled: true, baseUrl: '' })
assert.deepEqual(resolveApiConfig('same-origin', false), { enabled: true, baseUrl: '' })
assert.deepEqual(resolveApiConfig('SAME-ORIGIN', true), { enabled: true, baseUrl: '' })
assert.equal(buildApiUrl(resolveApiConfig('/', false).baseUrl, '/api/health/'), '/api/health/')
assert.equal(buildApiUrl(resolveApiConfig('/', false).baseUrl, 'api/stats/'), '/api/stats/')

// 4. Explicit cross-origin backend URL strips trailing slashes cleanly
assert.deepEqual(resolveApiConfig('https://api.example.com/', false), {
  enabled: true,
  baseUrl: 'https://api.example.com',
})
assert.equal(
  buildApiUrl(resolveApiConfig('https://api.example.com///', false).baseUrl, '/api/health/'),
  'https://api.example.com/api/health/'
)

console.log('apiUrl.test.ts: all assertions passed')
