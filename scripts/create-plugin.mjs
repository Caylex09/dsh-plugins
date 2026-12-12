import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { json, scope, sync, valid } from './catalog.mjs'

const slug = process.argv[2] ?? ''
valid(slug)
const target = 'plugins/dsh-' + slug
if (existsSync(target)) throw Error('Plugin already exists')
function copy(src, dst) {
  mkdirSync(dst)
  for (const f of readdirSync(src, { withFileTypes: true })) {
    const a = src + '/' + f.name,
      b = dst + '/' + f.name
    if (f.isDirectory()) copy(a, b)
    else
      writeFileSync(
        b,
        readFileSync(a, 'utf8').replaceAll('__scope__', scope).replaceAll('__slug__', slug),
        { flag: 'wx' },
      )
  }
}
copy('templates/plugin', target)
const { githubOwner } = json('repo.json')
if (githubOwner) {
  const file = target + '/package.json',
    pkg = json(file)
  pkg.repository = {
    type: 'git',
    url: 'git+https://github.com/' + githubOwner + '/dsh-plugins.git',
    directory: target,
  }
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
}
sync()
console.log(target + ' created. Run pnpm install and pnpm check.')
