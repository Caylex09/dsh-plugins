import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { apply, type Host } from '../src'
import { mayPass } from '../src/guard'
import { projection } from '../src/projection'

it('rejects inherited and replaced history and ignores tool events', () => {
  const event = {
    seq: 1,
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'old' }] },
  }
  const initial = projection.init({ cwd: 'project' }, 2)
  expect(projection.apply(initial, event)).toBe(initial)
  const next = projection.apply(initial, { ...event, seq: 2 })
  expect(next.lines).toHaveLength(1)
  expect(
    projection.apply(next, {
      type: 'tool/result',
      seq: 3,
      surfaceOp: { op: 'replace', startSeq: 2, endSeq: 2 },
      data: {},
    }).lines,
  ).toHaveLength(0)
})
it('restricts automatic additions under negative constraints', () => {
  const addition = 'Ask me first if there is material ambiguity.'
  expect(mayPass('auto', { decision: 'pass', proposal: 'Check docs' }, 'Check docs')).toBe(true)
  for (const draft of [addition, '只检查文档', 'Do not ask me'])
    expect(mayPass('opt', { decision: 'suggest', proposal: draft + '\\n' + addition }, draft)).toBe(
      false,
    )
})
it.each([
  'legacy',
  'peer',
])('%s denies unauthenticated, duplicate and private requests and cancels on disposal', async (api) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-test-'))
  const server = createServer()
  const cleanup: (() => void)[] = []
  const session = { id: 'a' },
    state = projection.init({ cwd: 'project' })
  const prepareCall = vi.fn<Host['llm']['prepareCall']>(() => new Promise(() => {}))
  const context = {
    effect: (fn: () => () => void) => cleanup.push(fn()),
    connection:
      api === 'peer'
        ? {}
        : {
            requestRejection: (req: { headers: Record<string, unknown> }) =>
              req.headers['x-test'] ? undefined : 403,
          },
    get: (name: string) => (name === 'profileContext' ? { dir } : undefined),
    sessions: { get: (id: string) => (id === 'a' ? session : undefined) },
    sessionProjections: { register: async () => ({ stateOf: () => state }) },
    llm: { prepareCall },
    webServer: {
      register: ({ handler, auth }: Parameters<Host['webServer']['register']>[0]) => {
        expect(auth).toBe('required')
        const serve = (req: Parameters<typeof handler>[0], res: Parameters<typeof handler>[1]) =>
          handler(
            req,
            res,
            api === 'peer' && req.headers['x-test']
              ? { signal: new AbortController().signal }
              : undefined,
          )
        server.on('request', serve)
        return () => {
          server.off('request', serve)
        }
      },
    },
  } as Host
  try {
    await apply(context, { route: { provider: 'local', model: 'synthetic' } })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw Error()
    const url = 'http://127.0.0.1:' + address.port
    const id = randomUUID()
    const ask = (draft: string, auth = true, requestId: string = randomUUID()) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-dsh-supervisor': '1',
          ...(auth ? { 'x-test': '1' } : {}),
        },
        body: JSON.stringify({ id: requestId, session: 'a', action: { kind: 'review', draft } }),
      })
    const settings = (preferences: unknown, auth = true) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-dsh-supervisor': '1',
          ...(auth ? { 'x-test': '1' } : {}),
        },
        body: JSON.stringify({ id: randomUUID(), preferences }),
      })
    expect((await settings('read', false)).status).toBe(403)
    const defaults = (await (await settings('read')).json()).preferences
    expect(defaults.mode).toBe('manual')
    const off = (await (await settings({ ...defaults, mode: 'off' })).json()).preferences
    expect((await ask('draft')).status).toBe(409)
    expect(
      (
        await settings({
          ...off,
          mode: 'manual',
          route: { provider: 'selected', model: 'synthetic' },
        })
      ).status,
    ).toBe(200)
    expect((await ask('test', false)).status).toBe(403)
    expect((await ask('password' + '=example')).status).toBe(422)
    expect((await ask('谢谢', true, id)).status).toBe(200)
    expect((await ask('谢谢', true, id)).status).toBe(409)
    expect(prepareCall).not.toHaveBeenCalled()
    const pending = ask('request review')
    await vi.waitFor(() => expect(prepareCall).toHaveBeenCalledTimes(1))
    expect((await ask('second request')).status).toBe(409)
    for (const fn of cleanup.splice(0).reverse()) fn()
    expect((await pending).status).toBe(422)
    expect(prepareCall.mock.calls[0][0]).toMatchObject({ provider: 'selected', model: 'synthetic' })
    expect(prepareCall.mock.calls[0][1].aborted).toBe(true)
    expect(server.listenerCount('request')).toBe(0)
  } finally {
    for (const fn of cleanup.reverse()) fn()
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
