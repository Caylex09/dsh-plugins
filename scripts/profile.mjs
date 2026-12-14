import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { json, scope } from './catalog.mjs'

const relay = process.argv.includes('--relay')
const desktop = process.env.DSH_DESKTOP_ROOT
const hostRoot = resolve(process.env.DSH_TEST_HOST ?? '.local/host')
const command = desktop ? join(desktop, 'DeepSeek Harness.exe') : process.execPath
const base = desktop
  ? [
      '--expose-internals',
      join(desktop, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'),
    ]
  : [join(hostRoot, 'node_modules/@deepseek-ai/dsh/lib/bin.js')]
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
const fixture = join(hostRoot, relay ? 'relay-fixture' : 'fixture')
mkdirSync(fixture, { recursive: true })
copyFileSync(relay ? 'scripts/relay-fixture.mjs' : 'scripts/fixture.mjs', join(fixture, 'index.js'))
writeFileSync(
  join(fixture, 'package.json'),
  JSON.stringify({
    name: '@local/dsh-fixture',
    version: '0.1.0',
    engines: { dsh: '0.2.2-rc.5 || 0.3.0-rc.2' },
    type: 'module',
    exports: { '.': './index.js' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }),
)
writeFileSync(
  join(fixture, 'cordis.patch.yml'),
  "- insert:\n    - id: dsh-fixture\n      name: '@local/dsh-fixture'\n",
)
const pkg = '@' + scope + (relay ? '/dsh-session-relay' : '/dsh-prompt-supervisor')
const target = process.env.DSH_TEST_TGZ
  ? resolve(process.env.DSH_TEST_TGZ)
  : relay
    ? resolve('.artifacts', json('.artifacts/dsh-session-relay.json').file)
    : resolve(
        readFileSync(
          process.argv.includes('--zip')
            ? '.artifacts/supervisor-zip.local'
            : '.artifacts/dsh-prompt-supervisor.local',
          'utf8',
        ).trim(),
      )
const link = (p) => 'link:' + p.replaceAll('\\', '/')
run(
  'plugin',
  '--profile',
  'web',
  'add',
  relay || process.env.DSH_TEST_TGZ ? target : link(target),
  link(fixture),
)
assert.ok(run('web', '--dump-config').includes(pkg))
console.log('Profile composed')
// Seed only plugin-owned test data, never profile configuration.
const dir = join(home, 'profiles/web/.dsh-prompt-supervisor')
mkdirSync(dir, { recursive: true })
const database = join(dir, 'memory.sqlite')
if (!relay) {
  const old = new DatabaseSync(database)
  old.exec('CREATE TABLE memory (scope TEXT PRIMARY KEY, body TEXT NOT NULL, backup TEXT NOT NULL)')
  const payload = JSON.stringify({ version: 1, items: [] })
  old.prepare('INSERT INTO memory VALUES(?,?,?)').run('global', payload, payload)
  old.close()
}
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
  await page.goto(url).catch(() => {
    throw Error('Could not open isolated Web profile')
  })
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

  if (relay) {
    await (await import('./relay-profile.mjs')).exercise(page, home)
  } else {
    console.log('Dock', await page.locator('.psDock').count())

    await page.locator('.psDock').waitFor({ timeout: 8000 })
    {
      const panel = page.locator('.psDock')
      const checkAlignment = async (width, height) => {
        await page.setViewportSize({ width, height })
        await page.waitForFunction(
          () => {
            const row = document.querySelector('.psDock > .psRow')?.getBoundingClientRect()
            const card = document.querySelector('[data-composer-card]')?.getBoundingClientRect()
            return (
              row &&
              card &&
              card.width > 0 &&
              Math.abs(row.x - card.x) < 1 &&
              Math.abs(row.width - card.width) < 1
            )
          },
          null,
          { timeout: 3500 },
        )
        const first = await panel.locator('button').first().boundingBox()
        const card = await page.locator('[data-composer-card]').first().boundingBox()
        assert.ok(
          first && card && Math.abs(first.x - card.x) < 1,
          'First action must align with composer',
        )
        console.log('Aligned', width, first.x, card.x)
      }
      await checkAlignment(920, 580)
      await checkAlignment(1600, 900)
      await checkAlignment(920, 580)
      const actions = panel.locator('button[aria-haspopup]')
      const review = panel.getByRole('button', { name: /审查草稿|Review draft/ })
      const editor = page.locator('[contenteditable=true]').first()
      const settings = page.locator('.psSettings')
      const modes = settings.locator('select')
      const provider = settings.getByLabel(/提供商 ID|Provider ID/)
      const model = settings.getByLabel(/模型 ID|Model ID/)
      const save = settings.getByRole('button', { name: /保存设置|Save settings/ })
      const openSettings = async () => {
        await page.keyboard.press('Control+Alt+Comma')
        await page
          .getByText(/^(提示词监工|Prompt Supervisor)$/)
          .first()
          .click({ timeout: 5000 })
        await modes.waitFor({ timeout: 3000 })
      }
      const applySettings = async () => {
        await save.click({ timeout: 3000 })
        await settings.getByText(/^(已保存|Saved)$/).waitFor({ timeout: 3000 })
        await page.keyboard.press('Escape')
        await settings.waitFor({ state: 'hidden', timeout: 3500 })
      }
      await actions.click({ timeout: 3500 })
      const dialog = panel.locator('dialog')
      await dialog.getByRole('button', { name: /记忆与历史|Memory & history/ }).click()
      await dialog.getByPlaceholder(/规则名|Rule name/).fill('example')
      await dialog.getByRole('button', { name: /^关闭$|^Close$/ }).click()
      assert.equal(await panel.locator('select').count(), 0)
      await editor.fill('Review the layout')
      await review.click()
      await panel
        .getByText(/未能完成|Unavailable/)
        .first()
        .waitFor({ timeout: 5000 })
      assert.equal(await editor.innerText(), 'Review the layout')
      await openSettings()
      assert.equal(await modes.inputValue(), 'manual')
      await provider.fill('supervisor-fixture')
      await save.click()
      await settings.getByText(/请同时填写|Enter both/).waitFor({ timeout: 3000 })
      await model.fill('synthetic')
      await settings.locator('textarea').fill('Be brief')
      await applySettings()
      await review.click()
      await panel.getByRole('button', { name: /采用草稿|Use draft/ }).click({ timeout: 4000 })
      await page.waitForTimeout(500)
      assert.match(await editor.innerText(), /Ask me first/)
      await panel.getByRole('button', { name: /撤销|Undo/ }).click({ timeout: 3000 })
      assert.equal(await editor.innerText(), 'Review the layout')
      await page.waitForTimeout(500)
      await openSettings()
      assert.equal(await model.inputValue(), 'synthetic')
      assert.equal(await settings.locator('textarea').inputValue(), 'Be brief')
      await modes.selectOption('opt')
      await applySettings()
      await page.waitForTimeout(2150)
      assert.equal(await editor.innerText(), 'Review the layout')
      await page.setViewportSize({ width: 1280, height: 720 })
      await page
        .getByRole('button', { name: /请选择模型|Select model|Choose model/i })
        .first()
        .click({ timeout: 3000 })
      await page.waitForTimeout(550)

      await page.getByText('Synthetic', { exact: true }).first().click({ timeout: 4000 })
      const sendButton = page.getByRole('button', { name: /发送消息|Send message/i }).first()
      const confirm = dialog.getByRole('button', { name: /确认并发送|Confirm and send/ })
      const original = '优化登录页，禁止修改后端'
      await editor.fill(original)
      await sendButton.click()
      await confirm.waitFor({ timeout: 5000 })
      assert.equal(await editor.innerText(), original)
      assert.equal(await dialog.locator('.psOriginal').innerText(), original)
      assert.match(await dialog.locator('textarea').inputValue(), /禁止修改后端/)
      assert.equal(await page.getByText('Synthetic answer', { exact: true }).count(), 0)
      await page.screenshot({ path: '.artifacts/prompt-compare.png' })
      await dialog.getByRole('button', { name: /采用草稿|Use draft/ }).click()
      assert.match(await editor.innerText(), /登录页布局/)
      await panel.getByRole('button', { name: /撤销|Undo/ }).click()
      assert.equal(await editor.innerText(), original)
      await page.waitForTimeout(400)
      await openSettings()
      await modes.selectOption('auto')
      await provider.fill('')
      await model.fill('')
      await applySettings()
      await editor.fill('Invalid response')
      await sendButton.click()
      await panel
        .getByText(/未能完成|Unavailable/)
        .first()
        .waitFor({ timeout: 5000 })
      assert.equal(await editor.innerText(), 'Invalid response')
      await editor.fill('Wait for an edit')
      await editor.press('Enter')
      await panel.getByRole('button', { name: /取消|Cancel/ }).waitFor({ timeout: 3000 })
      await editor.press('Enter')
      await editor.fill('Review this change')
      await page.waitForTimeout(900)
      assert.equal(await editor.innerText(), 'Review this change')
      assert.equal(await dialog.count(), 0)
      await editor.press('Enter')
      await confirm.waitFor({ timeout: 5000 })
      assert.equal(await editor.innerText(), 'Review this change')
      assert.equal(await page.getByText('Synthetic answer', { exact: true }).count(), 0)
      await dialog.locator('textarea').fill('Send the edited draft only')
      await confirm.click()
      await page.waitForTimeout(2800)
      await page.getByText('Synthetic answer', { exact: true }).first().waitFor({ timeout: 8000 })
      await checkAlignment(1600, 900)
      await page.screenshot({ path: '.artifacts/supervisor-aligned.png' })
      await checkAlignment(920, 580)
      await checkAlignment(1280, 720)
      await page
        .getByText('Send the edited draft only', { exact: true })
        .first()
        .waitFor({ timeout: 3500 })
      await actions.click({ timeout: 5000 })
      await panel.getByRole('button', { name: /检查上轮|Check last turn/ }).click({ timeout: 3500 })
      await panel
        .getByText(/No evidence/)
        .first()
        .waitFor({ timeout: 5000 })
      await dialog.getByRole('button', { name: /^关闭$|^Close$/ }).click()
      await dialog.waitFor({ state: 'hidden', timeout: 3000 })
      await editor.fill('Clear request')
      await sendButton.click()
      await page
        .getByText('Received unmodified request', { exact: true })
        .first()
        .waitFor({ timeout: 7000 })
      assert.equal(await editor.innerText().then((x) => x.trim()), '')
      assert.equal(await dialog.count(), 0)
      assert.equal(await page.getByText('Clear request', { exact: true }).count(), 1)
      await openSettings()
      await modes.selectOption('opt')
      await applySettings()
      await editor.fill('Clear request')
      await editor.press('Enter')
      await dialog.getByText(/无需修改|No change/).waitFor({ timeout: 5000 })
      assert.equal(await editor.innerText(), 'Clear request')
      await dialog.getByRole('button', { name: /返回修改|Edit original/ }).click()
      await dialog.waitFor({ state: 'hidden', timeout: 3000 })
      await editor.fill(original)
      await editor.press('Enter')
      await confirm.waitFor({ timeout: 5000 })
      const optimized = await dialog.locator('textarea').inputValue()
      assert.match(optimized, /禁止修改后端/)
      assert.equal(await page.getByText('Received optimized request', { exact: true }).count(), 0)
      await confirm.click()
      await page
        .getByText('Received optimized request', { exact: true })
        .first()
        .waitFor({ timeout: 7000 })
      assert.equal(await page.getByText(optimized, { exact: true }).count(), 1)
    }
    await page.keyboard.press('Escape')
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
    console.log(
      'Real Web: native settings, dialog, accept, undo, send, inspect, review, cross-session edit and delete OK',
    )
  }
} catch (err) {
  console.log(log.replace(/http\S+|\S{70,}/g, '[filtered]').slice(-2500))
  throw err
} finally {
  await browser?.close()
  child.kill()
  if (child.exitCode === null && child.signalCode === null)
    await new Promise((done) => child.once('exit', done))
}
if (!relay) {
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
}
run('plugin', '--profile', 'web', 'remove', pkg)
assert.ok(!json(join(home, 'profiles/web/package.json')).dsh.profile.bundles.includes(pkg))
assert.ok(!run('web', '--dump-config').includes(pkg))
console.log('Uninstalled')
