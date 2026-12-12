import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { json, plugins } from './catalog.mjs'
import { npm } from './npm.mjs'

const cfg = json('repo.json')
const item = plugins().find((p) => p.pkg.name + '@' + p.pkg.version === process.env.RELEASE_PACKAGE)
assert.ok(item, 'Set RELEASE_PACKAGE to one exact scoped name@version')
const { pkg, path } = item
assert.ok(cfg.scopeConfirmed && cfg.githubOwner, 'Confirm ownership with pnpm configure-scope')
const repo = cfg.githubOwner + '/dsh-plugins'
assert.equal(pkg.repository.url, 'git+https://github.com/' + repo + '.git')
assert.equal(pkg.repository.directory, path)
const metadata = json('.artifacts/' + pkg.name.split('/')[1] + '.json')
const file = '.artifacts/' + metadata.file
assert.equal(metadata.file, pkg.name.slice(1).replace('/', '-') + '-' + pkg.version + '.tgz')
assert.equal(
  metadata.integrity,
  'sha512-' + createHash('sha512').update(readFileSync(file)).digest('base64'),
)
const tag = pkg.version.includes('-') ? 'next' : 'latest'
if (!process.argv.includes('--publish')) {
  console.log('Verified local artifact', file, tag, '(no publish)')
} else {
  const env = process.env
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.equal(env.GITHUB_REPOSITORY, repo)
  assert.equal(env.GITHUB_REF, 'refs/heads/main')
  assert.equal(env.GITHUB_WORKFLOW_REF, repo + '/.github/workflows/publish.yml@refs/heads/main')
  assert.ok(env.ACTIONS_ID_TOKEN_REQUEST_URL && !env.NODE_AUTH_TOKEN && !env.NPM_TOKEN)
  console.log(
    npm([
      'publish',
      file,
      '--ignore-scripts',
      '--access',
      'public',
      '--provenance',
      '--tag',
      tag,
      '--registry=https://registry.npmjs.org',
    ]),
  )
}
