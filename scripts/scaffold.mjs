import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'dsh-template-'))
const pnpm = process.env.npm_execpath
assert.ok(pnpm?.includes('pnpm'), 'Run pnpm scaffold-check')
try {
  for (const f of [
    'templates',
    '.github',
    'scripts',
    'repo.json',
    'README.md',
    'README.zh-CN.md',
    'pnpm-workspace.yaml',
    'package.json',
    'biome.json',
  ])
    cpSync(resolve(f), join(root, f), { recursive: true })
  mkdirSync(join(root, 'plugins'))
  const run = (...args) =>
    execFileSync(process.execPath, [pnpm, ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: 180000,
      stdio: 'pipe',
    })
  run('create-plugin', 'example-note')
  assert.throws(() => run('create-plugin', 'example-note'))
  assert.throws(() => run('create-plugin', '../escape'))
  assert.match(readFileSync(join(root, 'README.zh-CN.md'), 'utf8'), /dsh-example-note/)
  cpSync('.changeset/config.json', join(root, '.changeset/config.json'))
  run('configure-scope', 'example-user', 'example-owner')
  run('create-plugin', 'second')
  run('install', '--prefer-offline', '--no-frozen-lockfile')
  run('format')
  console.log(run('check'))
  const preview = execFileSync(process.execPath, ['scripts/release.mjs'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, RELEASE_PACKAGE: '@example-user/dsh-second@0.1.0' },
  })
  assert.match(preview, /no publish/)

  writeFileSync(
    join(root, '.changeset/test.md'),
    '---\n"@example-user/dsh-example-note": patch\n---\n\nSynthetic release\n',
  )
  run('version-packages')
  const version = (name) =>
    JSON.parse(readFileSync(join(root, 'plugins/dsh-' + name + '/package.json'), 'utf8')).version
  assert.equal(version('example-note'), '0.1.1')
  assert.equal(version('second'), '0.1.0')
  console.log('Independent versioning OK')
} finally {
  rmSync(root, { recursive: true, force: true })
}
