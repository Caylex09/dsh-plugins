import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
export async function exercise(page, home) {
  const editor = page.locator('[contenteditable=true]').first()
  const file = join(home, 'relay-events.jsonl')
  try {
    await page.keyboard.press('Control+Alt+Comma')
    await page
      .getByText(/^(会话接力|Session Relay)$/)
      .first()
      .click({ timeout: 5000 })
    await page
      .locator('.sr textarea:visible')
      .fill('请在当前测试跑完后调用 session_handoff，保留失败用例和复现命令。')
    await page.locator('.sr .primary:visible').click()
    await page
      .locator('.sr [role=status]')
      .filter({ hasText: /已保存|Saved/ })
      .first()
      .waitFor({ timeout: 3000 })
    await page.keyboard.press('Escape')
    await page.locator('.sr textarea:visible').waitFor({ state: 'hidden', timeout: 3000 })
    await page
      .getByRole('button', { name: /请选择模型|Select model|Choose model/i })
      .first()
      .click({ timeout: 3000 })
    await page.getByText('Synthetic', { exact: true }).first().click({ timeout: 4000 })
    await editor.fill('test relay')
    await page
      .getByRole('button', { name: /发送消息|Send message/i })
      .first()
      .click()
    await page.getByText('Ready for relay', { exact: true }).first().waitFor({ timeout: 9000 })
    const strip = page.locator('.sr .strip').first()
    await editor.fill('keep draft')
    await strip.click({ timeout: 4500 })
    assert.equal(await page.locator('.sr dialog button.primary').isDisabled(), true)
    await page.locator('.sr dialog .row button').first().click()
    assert.equal(await editor.innerText(), 'keep draft')
    await editor.fill('')
    await strip.click({ timeout: 4500 })
    await page.waitForFunction(
      () => document.querySelector('.sr dialog button.primary')?.disabled === false,
      null,
      { timeout: 5000 },
    )
    assert.match(await strip.innerText(), /18%/)
    await page.screenshot({ path: '.artifacts/relay-panel.png' })
    assert.equal(
      await page.locator('.sr dialog textarea').inputValue(),
      '请在当前测试跑完后调用 session_handoff，保留失败用例和复现命令。',
    )
    await page.locator('.sr dialog button.primary').click({ timeout: 4000 })
    await page.getByText('New session running', { exact: true }).first().waitFor({ timeout: 12000 })
    const readRows = () =>
      readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s))
    // Visible output can precede either session's durable idle checkpoint.
    for (let i = 0; i < 100; i++) {
      const rows = readRows()
      const source = rows.find((r) => r.kind === 'call')
      const target = rows.find((r) => r.kind === 'target')
      if (
        source &&
        target &&
        rows.some((r) => r.kind === 'idle' && r.id === source.id && r.turns >= 2) &&
        rows.some((r) => r.kind === 'idle' && r.id === target.id)
      )
        break
      await pause(100)
    }
    await pause(1400)
    const rows = readRows()
    const old = rows.find((r) => r.kind === 'call')
    const end = rows.filter((r) => r.id === old.id && r.kind === 'idle').at(-1)
    assert.equal(end.goal, 'paused')
    assert.equal(end.rounds, 0)
    assert.equal(end.turns, 2)
    const tasks = rows.filter((r) => r.kind === 'target')
    assert.equal(tasks.length, 1)
    assert.equal(tasks[0].goal, 'active')
    const final = rows.filter((r) => r.kind === 'idle' && r.id === tasks[0].id).at(-1)
    assert.ok(final, 'Receiving session did not reach idle')
    assert.equal(final.inputs, 1)
    assert.equal(final.turns, 1)
    assert.equal(end.tools[0].meta.newSessionId, tasks[0].id)
    console.log('Relay verified. Source paused, no further rounds, one target, one active Goal.')
  } catch (e) {
    await page.screenshot({ path: '.artifacts/relay-debug.png' })
    if (existsSync(file)) console.log(readFileSync(file, 'utf8').slice(-1300))
    throw e
  }
}
