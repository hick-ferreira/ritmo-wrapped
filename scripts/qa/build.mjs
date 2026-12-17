// Empacota o QA visual com esbuild (fontes viram data URL). Uso: node scripts/qa/build.mjs <saída.js>
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const out = process.argv[2]
await build({
  entryPoints: [resolve(root, 'scripts/qa/entry.ts')], bundle: true, outfile: out, format: 'iife', platform: 'browser', target: 'es2022',
  alias: { '~': root },
  plugins: [{
    name: 'inline-fonts',
    setup(b) {
      b.onResolve({ filter: /\.woff2\?inline$/ }, (a) => ({ path: resolve(root, 'node_modules', a.path.replace(/\?inline$/, '')), namespace: 'font' }))
      b.onLoad({ filter: /.*/, namespace: 'font' }, async (a) => {
        const { readFile } = await import('node:fs/promises')
        return { contents: await readFile(a.path), loader: 'dataurl' }
      })
    },
  }],
  logLevel: 'error',
})
console.log('bundle ok:', out)
