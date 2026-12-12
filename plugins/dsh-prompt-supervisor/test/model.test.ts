import { expect, it, vi } from 'vitest'
import { configSchema, generate, type Llm } from '../src/model'
import { projection } from '../src/projection'

const call = (llm: Llm, c = new AbortController(), retries = 0) =>
  generate(
    llm,
    'one',
    { provider: 'local', model: 'small' },
    configSchema.parse({ timeoutMs: 100, retries }),
    'review',
    { draft: 'hello' },
    c.signal,
  )
it('bounds unresponsive adapters even when abort is ignored', async () => {
  await expect(call({ prepareCall: () => new Promise(() => {}) })).rejects.toThrow('Stopped')
})
it('cancels pending requests without retries', async () => {
  const c = new AbortController(),
    prepareCall = vi.fn<Llm['prepareCall']>(() => new Promise(() => {}))
  const r = call({ prepareCall }, c, 1)
  c.abort()
  await expect(r).rejects.toThrow()
  expect(prepareCall).toHaveBeenCalledTimes(1)
})
it('retries once and refuses truncated streams', async () => {
  const prepareCall = vi.fn(async () => ({
    config: {},
    async *stream() {
      yield { type: 'finish', reason: { kind: 'length' } }
    },
  }))
  await expect(call({ prepareCall }, undefined, 1)).rejects.toThrow('Incomplete')
  expect(prepareCall).toHaveBeenCalledTimes(2)
})
it('folds only user and assistant text and clears history on directory change', () => {
  let state = projection.init({ cwd: 'A' })
  for (const type of ['tool/result', 'user/message', 'assistant/message']) {
    const content = [{ type: 'text', text: 'task' }]
    state = projection.apply(state, {
      type,
      seq: 1,
      data: { source: { kind: 'user' }, content, message: { content } },
    })
  }
  expect(state.lines.map((l) => l.role)).toEqual(['user', 'assistant'])
  expect(
    projection.apply(state, { type: 'working-directory/change', seq: 3, data: { cwd: 'B' } }).lines,
  ).toEqual([])
})
