import { readFileSync } from 'node:fs'
import { build, context } from 'esbuild'

const { name } = JSON.parse(readFileSync('package.json', 'utf8'))
for (const config of [
  {
    entryPoints: ['src/index.ts'],
    platform: 'node',
    target: 'node24',
    format: 'esm',
    packages: 'external',
  },
  {
    entryPoints: ['src/client.tsx'],
    platform: 'browser',
    target: 'es2022',
    format: 'cjs',
    external: ['react'],
    banner: {
      js:
        'window.__ModuleLoader__.load({id:' +
        JSON.stringify(name) +
        ',factory(require){const module={exports:{}};',
    },
    footer: { js: 'return module.exports;}});' },
  },
]) {
  const options = { bundle: true, outdir: 'dist', ...config }
  if (process.argv.includes('--watch')) await (await context(options)).watch()
  else await build(options)
}
