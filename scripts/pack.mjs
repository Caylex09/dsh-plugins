import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'
import { json, plugins } from './catalog.mjs'
import { npm } from './npm.mjs'
import { scan } from './scan.mjs'

const out = resolve('.artifacts')
mkdirSync(out, { recursive: true })
for (const { pkg, path } of plugins()) {
  const [bundle] = JSON.parse(
    npm(['pack', '--ignore-scripts', '--json', '--pack-destination', out], path),
  )
  const archive = join(out, bundle.filename)
  const clean = mkdtempSync(join(tmpdir(), 'dsh-packed-'))
  writeFileSync(join(clean, 'package.json'), '{"private":true}')
  npm(
    ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--prefer-offline', archive],
    clean,
  )
  const root = join(clean, 'node_modules', pkg.name)
  const installed = json(join(root, 'package.json'))
  assert.equal(installed.name, pkg.name)
  assert.equal(installed.version, pkg.version)
  assert.equal(installed.license, 'MIT')
  assert.equal(installed.engines.dsh, pkg.engines.dsh)
  assert.ok(
    installed.engines.dsh.split(' || ').every((v) => /^\d+\.\d+\.\d+(?:-rc\.\d+)?$/.test(v)),
  )
  assert.equal(installed.publishConfig.access, 'public')
  assert.ok(!installed.private)
  for (const spec of Object.values({ ...installed.dependencies, ...installed.peerDependencies }))
    assert.doesNotMatch(spec, /^(workspace|file|link):/)
  const files = bundle.files.map((f) => f.path)
  for (const file of files) {
    assert.match(
      file,
      /^(?:dist\/(?:index|client)\.js|package\.json|cordis\.patch\.yml|icon\.svg|locale\/[\w-]+\.json|README(?:\.zh-CN)?\.md|LICENSE|CHANGELOG\.md)$/,
    )
    scan(join(root, file))
  }
  for (const file of [
    'LICENSE',
    'README.md',
    'README.zh-CN.md',
    'CHANGELOG.md',
    'locale/en.json',
    'locale/zh.json',
    'dist/index.js',
    'icon.svg',
    'cordis.patch.yml',
  ])
    assert.ok(files.includes(file), file)
  for (const target of Object.values(installed.exports))
    assert.ok(target.includes('*') || files.includes(target.slice(2)), target)
  const patch = parse(readFileSync(join(root, installed.dsh.bundle.patch), 'utf8'))
  assert.equal(patch[0].insert[0].name, pkg.name)
  const smoke =
    'import * as host from ' +
    JSON.stringify(pkg.name) +
    ";if(typeof host.apply!=='function')throw Error('Invalid Host');"
  execFileSync(process.execPath, ['--input-type=module', '-e', smoke], { cwd: clean })
  if (pkg.dsh.client) {
    const run =
      'globalThis.window={__ModuleLoader__:{load(m){if(m.id!==' +
      JSON.stringify(pkg.name) +
      "||typeof m.factory(k=>{if(k!=='react')throw Error(k);return {}}).apply!=='function')throw Error('Invalid Client');globalThis.loaded=true}}};await import(" +
      JSON.stringify(pkg.name + '/client') +
      ");if(!globalThis.loaded)throw Error('Missing Client');"
    execFileSync(process.execPath, ['--input-type=module', '-e', run], { cwd: clean })
  }
  writeFileSync(
    join(out, pkg.name.split('/')[1] + '.json'),
    JSON.stringify({ file: bundle.filename, integrity: bundle.integrity }),
  )
  writeFileSync(join(out, pkg.name.split('/')[1] + '.local'), root)
  console.log('Verified', bundle.filename, files.length, 'files')
}
