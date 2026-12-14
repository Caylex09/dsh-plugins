import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { collectSubagents, normalizeConfig } from '../src/material.js'
import { projection } from '../src/projection'
import { type Agent, Relay, type Services } from '../src/relay'

const args = { summary: 'Synthetic', nextPrompt: 'Continue', remaining: ['Check output'] }
const clean: (() => void)[] = []
afterEach(() => {
  for (const fn of clean.splice(0)) fn()
})
type Goal = NonNullable<ReturnType<Services['goals']['get']>>
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-relay-'))
  const source: Agent = { session: { id: 'old', header: { cwd: dir }, snapshotEvents: () => [] } }
  const target: Agent = { session: { id: 'new', header: { cwd: dir }, snapshotEvents: () => [] } }
  const goal: Goal = {
    id: 'original',
    revision: 4,
    phase: 'active',
    activation: 'armed',
    objective: 'test',
    roundsStarted: 3,
    maxGoalRounds: 8,
  }
  const goals = new Map<Agent, Goal>([[source, goal]])
  const events: string[] = []
  const config = normalizeConfig({ subagents: 'off' })
  const state = projection(config, () => []).init({ cwd: dir })
  const ctx: Services = {
    agents: { currentInitiator: () => source, get: () => target },
    goals: {
      get: (a) => goals.get(a),
      pause(a, ref) {
        const g = goals.get(a)
        if (!g || ref.id !== g.id || ref.revision !== g.revision) throw Error('revision')
        events.push('pause')
        const paused: Goal = {
          ...g,
          phase: 'paused',
          activation: 'disarmed',
          revision: g.revision + 1,
        }
        goals.set(a, paused)
        return paused
      },
      create(a, spec) {
        events.push('transfer')
        const next = { ...goal, ...spec, id: 'new-goal', revision: 1, roundsStarted: 0 }
        goals.set(a, next)
        return next
      },
    },
    sessions: {
      async flush(s) {
        events.push('flush:' + s.id)
        return true
      },
    },
    sessionController: {
      async create() {
        events.push('create')
        return { sessionId: 'new' }
      },
      async resolveAgent() {
        return { agent: target }
      },
      async prompt(req) {
        events.push('prompt')
        expect(goals.get(source)?.phase).not.toBe('active')
        target.session.snapshotEvents = () => [
          { type: 'user/message', data: { source: { kind: 'user', rpcId: req.requestId } } },
        ]
        return { accepted: true }
      },
    },
  }
  const exec = { agent: source, signal: new AbortController().signal, concludeTurn: vi.fn() }
  let relay = new Relay(ctx, config, dir)
  const restart = () => {
    relay.close()
    relay = new Relay(ctx, config, dir)
  }
  clean.push(() => {
    relay.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    ctx,
    exec,
    source,
    target,
    goal,
    goals,
    state,
    events,
    restart,
    run: (v: unknown = args) => relay.execute(v, exec, state),
  }
}
it('checkpoints a paused goal before sending and preserves the remaining cap', async () => {
  const f = fixture()
  const [a, b] = await Promise.all([f.run(), f.run()])
  expect(a).toEqual(b)
  expect(f.events).toEqual(['create', 'pause', 'flush:old', 'prompt', 'transfer', 'flush:new'])
  expect(f.goals.get(f.target)).toMatchObject({
    objective: 'test',
    maxGoalRounds: 5,
    phase: 'active',
  })
  expect(f.exec.concludeTurn).toHaveBeenCalled()
  expect(readFileSync(a.handoffPath, 'utf8')).toContain('Check output')
  expect(readdirSync(join(f.state.cwd, '.dsh/relay'))).toHaveLength(1)
  f.restart()
  f.goals.set(f.source, f.goal)
  expect((await f.run()).status).toBe('reused')
  expect(f.goals.get(f.source)?.phase).toBe('paused')
  expect(f.events.filter((e) => e === 'prompt')).toHaveLength(1)
})
it.each([
  'paused',
  'blocked',
  'complete',
  'missing',
] as const)('does not arm %s goals', async (phase) => {
  const f = fixture()
  if (phase === 'missing') f.goals.clear()
  else f.goals.set(f.source, { ...f.goal, phase, activation: 'disarmed' })
  await f.run()
  expect(f.events).toEqual(['create', 'flush:old', 'prompt', 'flush:new'])
})
it('never overwrites an existing destination Goal or resets spent rounds', async () => {
  const f = fixture()
  f.goals.set(f.target, { ...f.goal, id: 'different' })
  await f.run()
  expect(f.goals.get(f.target)?.id).toBe('different')
  const other = fixture()
  other.goal.maxGoalRounds = 3
  await other.run()
  expect(other.goals.has(other.target)).toBe(false)
})
it('fails closed on pause, persistence and revision conflicts', async () => {
  for (const fail of ['pause', 'flush', 'concurrent']) {
    const f = fixture()
    if (fail === 'pause')
      f.ctx.goals.pause = () => {
        throw Error('revision')
      }
    else
      f.ctx.sessions.flush = async () => {
        if (fail === 'flush') return false
        f.goals.set(f.source, f.goal)
        return true
      }
    await expect(f.run()).rejects.toThrow()
    expect(f.events).not.toContain('prompt')
    expect(f.exec.concludeTurn).not.toHaveBeenCalled()
  }
})
it('keeps an uncertain target on disk without resending or claiming success', async () => {
  const f = fixture()
  f.ctx.sessionController.prompt = async () => {
    throw Error('lost reply')
  }
  await expect(f.run()).rejects.toThrow(/未完全确认/)
  f.restart()
  await expect(f.run()).rejects.toThrow(/无法确认送达/)
  expect(f.events.filter((e) => e === 'create')).toHaveLength(1)
  expect(f.goals.get(f.source)?.phase).toBe('paused')
  expect(f.exec.concludeTurn).not.toHaveBeenCalled()
})
it('matches an accepted request after a lost response without a second dispatch', async () => {
  const f = fixture(),
    send = f.ctx.sessionController.prompt
  f.ctx.sessionController.prompt = async (req, signal) => {
    await send(req, signal)
    throw Error('lost response')
  }
  await expect(f.run()).rejects.toThrow()
  f.restart()
  expect((await f.run()).status).toBe('reused')
  expect(f.events.filter((e) => e === 'prompt')).toHaveLength(1)
})
it('rejects invalid or child requests before mutation', async () => {
  const f = fixture()
  await expect(f.run({ ...args, forceNew: true })).rejects.toThrow()
  f.source.session.header.origin = 'subagent'
  await expect(f.run()).rejects.toThrow()
  expect(f.events).toEqual([])
})
it('verifies child interruptions and stops waiting on cancellation', async () => {
  const child = { kind: 'child', id: 'child', activity: 'running' }
  const interrupt = vi.fn()
  const listDescendants = vi.fn().mockResolvedValueOnce([child]).mockResolvedValue([])
  const host = { subagents: { interrupt, listDescendants } }
  const c = new AbortController()
  await collectSubagents(host, { id: 'old' }, normalizeConfig({}), {}, c.signal)
  expect(interrupt).toHaveBeenCalledTimes(1)
  expect(listDescendants).toHaveBeenCalledTimes(2)
  listDescendants.mockResolvedValue([child])
  interrupt.mockImplementation(() => c.abort())
  await expect(
    collectSubagents(host, { id: 'old' }, normalizeConfig({}), {}, c.signal),
  ).rejects.toThrow()
})
it('ignores inherited handoffs and handles failed results without switching', () => {
  const p = projection(normalizeConfig({}), () => [])
  const call = { seq: 1, type: 'tool/call', data: { name: 'session_handoff', callId: 'x' } }
  const s = p.init({}, 2)
  expect(p.apply(s, call)).toEqual(s)
  const next = p.apply(s, { ...call, seq: 2 })
  const failed = p.apply(next, {
    seq: 3,
    type: 'tool/result',
    data: { message: { toolCallId: 'x', isError: true } },
  })
  expect(p.wire.view(failed)).toMatchObject({ pending: false, failed: true, target: null })
  expect(p.wire.view({ ...s, lastInputTokens: 75, contextWindow: 100 }).level).toBe('recommended')
})
