import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { plugins, scope } from './catalog.mjs'

const [next, owner] = process.argv.slice(2)
if (
  !/^[a-z0-9][a-z0-9-]{0,63}$/.test(next ?? '') ||
  !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner ?? '')
)
  throw Error('Expected pnpm configure-scope npm-user github-owner')
const files = [
  'README.md',
  'README.zh-CN.md',
  ...readdirSync('.changeset')
    .filter((f) => f.endsWith('.md'))
    .map((f) => '.changeset/' + f),
]
for (const { path, pkg } of plugins()) {
  pkg.name = pkg.name.replace('@' + scope + '/', '@' + next + '/')
  pkg.repository = {
    type: 'git',
    url: 'git+https://github.com/' + owner + '/dsh-plugins.git',
    directory: path,
  }
  writeFileSync(path + '/package.json', JSON.stringify(pkg, null, 2) + '\n')
  files.push(path + '/cordis.patch.yml', path + '/README.md', path + '/README.zh-CN.md')
}
for (const file of files)
  writeFileSync(
    file,
    readFileSync(file, 'utf8').replaceAll('@' + scope + '/dsh-', '@' + next + '/dsh-'),
  )
writeFileSync(
  'repo.json',
  JSON.stringify({ scope: next, githubOwner: owner, scopeConfirmed: true }, null, 2) + '\n',
)
console.log('Verify names, then run pnpm install, pnpm format and pnpm check.')
