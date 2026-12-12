import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { json, scope } from './catalog.mjs'

const desktop = process.env.DSH_DESKTOP_ROOT
const command = desktop ? join(desktop, 'DeepSeek Harness.exe') : process.execPath
const base = desktop
  ? [
      '--expose-internals',
      join(desktop, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'),
    ]
  : [resolve('.local/host/node_modules/@deepseek-ai/dsh/lib/bin.js')]
const home = mkdtempSync(resolve('.local/check-'))
const env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/(?:token|credential|secret|key|password|^DSH_|^OPENAI_|^DEEPSEEK_)/i.test(key),
    ),
  ),
  DSH_HOME: home,
  ...(desktop ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
}
const run = (...args) =>
  execFileSync(command, [...base, ...args], {
    env,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 1e7,
  })
const fixture = resolve('.local/host/fixture')
mkdirSync(fixture, { recursive: true })
copyFileSync('scripts/fixture.mjs', join(fixture, 'index.js'))
writeFileSync(
  join(fixture, 'package.json'),
  JSON.stringify({
    name: '@local/dsh-fixture',
    version: '0.1.0',
    engines: { dsh: '0.2.2-rc.5' },
    type: 'module',
    exports: { '.': './index.js' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }),
)
writeFileSync(
  join(fixture, 'cordis.patch.yml'),
  "- insert:\n    - id: dsh-fixture\n      name: '@local/dsh-fixture'\n",
)
const pkg = '@' + scope + '/dsh-prompt-supervisor'
const target = resolve(
  readFileSync(
    process.argv.includes('--zip')
      ? '.artifacts/supervisor-zip.local'
      : '.artifacts/dsh-prompt-supervisor.local',
    'utf8',
  ).trim(),
)
const link = (p) => 'link:' + p.replaceAll('\\', '/')
run('plugin', '--profile', 'web', 'add', link(target), link(fixture))
assert.ok(run('web', '--dump-config').includes(pkg))
console.log('Profile composed')
// Seed only plugin-owned test data, never profile configuration.
const dir = join(home, 'profiles/web/.dsh-prompt-supervisor')
mkdirSync(dir, { recursive: true })
const database = join(dir, 'memory.sqlite')
const old = new DatabaseSync(database)
old.exec('CREATE TABLE memory (scope TEXT PRIMARY KEY, body TEXT NOT NULL, backup TEXT NOT NULL)')
const payload = JSON.stringify({ version: 1, items: [] })
old.prepare('INSERT INTO memory VALUES(?,?,?)').run('global', payload, payload)
old.close()
const child = spawn(command, [...base, 'web', '--no-open', '--host', '127.0.0.1', '--port', '0'], {
  env,
  cwd: home,
  windowsHide: true,
})
let log = '',
  browser
for (const out of [child.stdout, child.stderr])
  out.on('data', (s) => {
    log += String(s)
  })
try {
  for (let i = 0; i < 600 && !log.includes('dsh web: http') && child.exitCode === null; i++)
    await pause(100)
  const url = log.match(/dsh web: (http\S+)/)?.[1]
  if (!url) throw Error('Boot failed')
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('Client error', e.message.slice(0, 180)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('422'))
      console.log('Browser', m.text().split('http')[0].slice(0, 150))
  })
  await page.goto(url)
  await page.waitForTimeout(2500)
  await page
    .getByRole('button', { name: /^(继续|Continue)$/ })
    .first()
    .click({ timeout: 3000 })
    .catch(() => {})
  await page.waitForTimeout(1500)

  await page
    .getByRole('button', { name: /check-.*新建会话|New session in .*check-/i })
    .first()
    .click({ timeout: 3000 })
    .catch(() => {})

  await page.waitForTimeout(1200)

  console.log('Dock', await page.locator('.psDock').count())

  await page.locator('.psDock').waitFor({ timeout: 8000 })
  {
    const panel = page.locator('.psDock')
    await panel.locator('button[aria-expanded]').click()
    await panel.getByPlaceholder(/提供商 ID|Provider ID/).fill('supervisor-fixture')
    await panel.getByPlaceholder(/模型 ID|Model ID/).fill('synthetic')
    const editor = page.locator('[contenteditable=true]').first()
    await editor.fill('Review the layout')
    await panel.getByPlaceholder(/模型 ID|Model ID/).fill('')
    await panel.getByRole('button', { name: /审查草稿|Review draft/ }).click()
    await panel
      .getByText(/未能完成|Unavailable/)
      .first()
      .waitFor({ timeout: 5000 })
    assert.equal(await editor.innerText(), 'Review the layout')
    await panel.getByPlaceholder(/模型 ID|Model ID/).fill('synthetic')
    await panel.getByRole('button', { name: /审查草稿|Review draft/ }).click()
    await page.waitForTimeout(1000)

    await panel.getByRole('button', { name: /采用草稿|Use draft/ }).click({ timeout: 4000 })
    await page.waitForTimeout(500)
    assert.match(await editor.innerText(), /Ask me first/)
    await panel.getByRole('button', { name: /撤销|Undo/ }).click({ timeout: 3000 })
    assert.equal(await editor.innerText(), 'Review the layout')
    await page.waitForTimeout(500)
    const modes = panel.locator('select').first()
    await modes.selectOption('opt')
    await editor.fill('Review this change')
    await panel.getByRole('button', { name: /撤销|Undo/ }).waitFor({ timeout: 7000 })
    assert.equal((await editor.innerText()).split('Ask me first').length, 2)
    await modes.selectOption('manual')
    await panel.getByPlaceholder(/提供商 ID|Provider ID/).fill('')
    await panel.getByPlaceholder(/模型 ID|Model ID/).fill('')
    await panel.locator('button[aria-expanded]').click()
    await page
      .getByRole('button', { name: /请选择模型|Select model|Choose model/i })
      .first()
      .click({ timeout: 3000 })
    await page.waitForTimeout(550)

    await page.getByText('Synthetic', { exact: true }).first().click({ timeout: 4000 })
    await page
      .getByRole('button', { name: /发送消息|Send message/i })
      .first()
      .click({ timeout: 4000 })
    await page.waitForTimeout(2800)
    await page.getByText('Synthetic answer', { exact: true }).first().waitFor({ timeout: 8000 })
    await panel.locator('button[aria-expanded]').click({ timeout: 5000 })
    await panel.getByRole('button', { name: /检查上轮|Check last turn/ }).click({ timeout: 3500 })
    await panel
      .getByText(/No evidence/)
      .first()
      .waitFor({ timeout: 5000 })
  }
  async function request(session, action) {
    const result = await page.evaluate(
      async ({ session, action }) => {
        const id = crypto.randomUUID()
        const res = await fetch('/api/dsh-prompt-supervisor', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-supervisor': '1' },
          body: JSON.stringify({ id, session, action }),
        })
        return { status: res.status, value: await res.text() }
      },
      { session, action },
    )
    assert.equal(
      result.status,
      200,
      action.kind + ' ' + result.status + ' ' + result.value.slice(0, 80),
    )
    return JSON.parse(result.value)
  }
  const a = 'supervisor-a',
    b = 'supervisor-b'
  const saved = await request(a, {
    kind: 'save',
    value: {
      key: 'review',
      text: 'review tests',
      type: 'decision',
      confirmed: true,
      scope: 'project',
    },
  })
  const restored = await request(b, { kind: 'list' })
  assert.equal(restored.items[0].id, saved.items[0].id)
  assert.ok(restored.history.some((h) => h.action === 'accepted'))
  const review = await request(b, {
    kind: 'review',
    draft: 'Please review this change',
    route: { provider: 'supervisor-fixture', model: 'synthetic' },
  })
  assert.equal(review.decision, 'suggest')
  assert.equal(review.used.length, 1)
  const repeat = await request(b, {
    kind: 'review',
    draft: review.proposal,
    route: { provider: 'unavailable', model: 'none' },
  })
  assert.equal(repeat.decision, 'pass')
  const rule = saved.items[0]
  const changed = await request(b, {
    kind: 'save',
    edit: { id: rule.id, updated: rule.updated },
    value: {
      key: 'review',
      text: 'review docs',
      confirmed: true,
      scope: 'project',
      type: 'decision',
    },
  })
  const { id, updated } = changed.items[0]
  assert.equal((await request(a, { kind: 'remove', edit: { id, updated } })).items.length, 0)
  assert.equal((await request(b, { kind: 'list' })).items.length, 0)
  console.log('Real Web: accept, undo, send, inspect, review, cross-session edit and delete OK')
} catch (err) {
  console.log(log.replace(/http\S+|\S{70,}/g, '[filtered]').slice(-2500))
  throw err
} finally {
  await browser?.close()
  child.kill()
  if (child.exitCode === null && child.signalCode === null)
    await new Promise((done) => child.once('exit', done))
}
const upgraded = new DatabaseSync(database)
assert.equal(
  JSON.parse(upgraded.prepare("SELECT body FROM memory WHERE scope='global'").get().body).version,
  2,
)
upgraded.close()
const disabled = join(home, 'disable.yml')
writeFileSync(disabled, '- id: dsh-prompt-supervisor\n  disabled: true\n')
const dump = run('web', '--patch', disabled, '--dump-config')
assert.match(dump, /id: dsh-prompt-supervisor[\s\S]{0,240}disabled: true/)
run('plugin', '--profile', 'web', 'remove', pkg)
assert.ok(!json(join(home, 'profiles/web/package.json')).dsh.profile.bundles.includes(pkg))
assert.ok(!run('web', '--dump-config').includes(pkg))
console.log('Uninstalled')
