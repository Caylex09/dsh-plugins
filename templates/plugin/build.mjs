import { build, context } from 'esbuild'

for (const config of [
  {
    entryPoints: ['src/index.ts'],
    platform: 'node',
    target: 'node24',
    format: 'esm',
    packages: 'external',
  },
]) {
  const options = { bundle: true, outdir: 'dist', ...config }
  if (process.argv.includes('--watch')) await (await context(options)).watch()
  else await build(options)
}
