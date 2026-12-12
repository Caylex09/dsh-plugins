import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
export function scan(path) {
  const data = readFileSync(path, 'utf8')
  if (
    /(?:gh[pousr]_|github_pat_|npm_|sk-)[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:api[_-]?key|password|access_token)\s*[:=]\s*["'][^"']{10,}["']/i.test(
      data,
    )
  )
    throw Error('Potential credential in ' + relative('.', path))
}
function walk(dir) {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (
      ['node_modules', '.git', '.local', '.artifacts', 'dist', 'coverage', '.pnpm-store'].includes(
        f.name,
      )
    )
      continue
    const path = join(dir, f.name)
    if (/^\.env|\.(sqlite|key|pem|log|tgz)$/.test(f.name) || f.isSymbolicLink())
      throw Error('Unexpected file ' + path)
    if (f.isDirectory()) walk(path)
    else scan(path)
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) walk('.')
