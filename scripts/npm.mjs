import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
export function npm(args, cwd = process.cwd()) {
  const opts = { encoding: 'utf8', cwd, timeout: 180000, windowsHide: true }
  if (process.platform !== 'win32') return execFileSync('npm', args, opts)
  const script = execFileSync('where.exe', ['npm.cmd'], { encoding: 'utf8' })
    .trim()
    .split(/\r?\n/)
    .map((p) => join(dirname(p), 'node_modules/npm/bin/npm-cli.js'))
    .find((p) => existsSync(p))
  if (!script) throw Error('npm CLI missing')
  return execFileSync(process.execPath, [script, ...args], opts)
}
