import { fileURLToPath } from 'node:url'
import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// The source map Vitest inlines into every module it sends is about three times the size of the code. For the libraries in
// node_modules that is most of the message (about 29 MiB of 32 MiB in the Worker of a test that loads the whole agent), and the
// Worker dies (error 1009) when the message passes the limit of workerd (32 MiB). An empty source map keeps the message small.
// Only the stack lines of library code are less exact; the code of this repo keeps its source maps.
const smallDependencyMaps = {
  name: 'small-dependency-source-maps',
  enforce: 'post' as const,
  transform(code: string, id: string) {
    return id.includes('/node_modules/') ? { code, map: { mappings: '' } } : null
  },
}

export default defineConfig({
  // The local config has no `ai` binding, so the tests run without a Cloudflare login (see wrangler.local.jsonc).
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.local.jsonc' } }), smallDependencyMaps],
  // PDF.js is a stand-in here: with the real one in the module graph, a Worker that starts gets one message too large for workerd.
  // The test that reads a PDF in workerd is in its own project (vitest.pdf.config.ts). See test/stubs/unpdf.ts.
  resolve: { alias: { unpdf: fileURLToPath(new URL('./test/stubs/unpdf.ts', import.meta.url).href) } },
  test: { name: 'agent', include: ['test/**/*.test.ts'], exclude: ['test/unseen-curriculum.test.ts'] },
})
