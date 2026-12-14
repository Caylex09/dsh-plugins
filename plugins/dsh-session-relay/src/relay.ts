import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import {
  buildContinuationPrompt,
  buildHandoffMarkdown,
  buildTranscriptMarkdown,
  type Config,
  collectSubagents,
  subagentCounters,
  workspaceFor,
} from './material.js'
import type { State } from './projection'

const lines = z.array(z.string().max(4000)).max(64).optional()
const text = z.string().trim().min(1).max(16000)
export const parameters = z.strictObject({
  summary: text.describe('Current state and exact stopping point'),
  nextPrompt: text.describe('Self-contained next task with constraints'),
  goal: text.optional(),
  completed: lines,
  remaining: lines,
  decisions: lines,
  files: lines,
  verification: lines,
  reason: text.optional(),
  agentPreset: z.string().trim().min(1).max(150).optional(),
})
type Goal = {
  id: string
  revision: number
  phase: 'active' | 'paused' | 'blocked' | 'complete'
  activation: 'armed' | 'disarmed'
  objective: string
  roundsStarted: number
  maxGoalRounds: number
}
type Message = { source?: { kind?: string; rpcId?: string } }
export type Session = {
  id: string
  header: { cwd?: string; origin?: string; parentSession?: string; agentPreset?: string }
  snapshotEvents(): readonly { type: string; data: Message & { inserted?: Message[] } }[]
}
export type Agent = { session: Session }
export type Execution = { agent: Agent; signal: AbortSignal; concludeTurn(): void }
export type Services = {
  goals: {
    get(a: Agent): Goal | undefined
    pause(a: Agent, ref: { id: string; revision: number }): Goal
    create(a: Agent, spec: { objective: string; maxGoalRounds: number }): Goal
  }
  agents: { currentInitiator(): Agent | undefined; get(id: string): Agent | undefined }
  sessions: { flush(s: Session): Promise<boolean> }
  sessionController: {
    create(opts: {
      workspaceId?: string
      cwd?: string
      agentPreset?: string
    }): Promise<{ sessionId: string }>
    prompt(
      req: {
        requestId: string
        sessionId: string
        mode: 'queue'
        content: { type: 'text'; text: string }[]
      },
      signal: AbortSignal,
    ): Promise<{ accepted: true }>
    resolveAgent(id: string): Promise<{ agent: Agent } | { error: unknown }>
  }
}
const receipt = z.object({
  source: z.string(),
  target: z.string().min(1),
  request: z.string(),
  path: z.string(),
  sent: z.union([z.literal(0), z.literal(1)]),
})
type Receipt = z.infer<typeof receipt>
export type Result = {
  status: 'created' | 'reused'
  newSessionId: string
  handoffPath: string
  message: string
}

function confirmation(agent: Agent, request: string) {
  return agent.session.snapshotEvents().some(({ type, data }) => {
    const list =
      type === 'agent/inbox/spliced' ? (data.inserted ?? []) : type === 'user/message' ? [data] : []
    return list.some((m) => m.source?.kind === 'user' && m.source.rpcId === request)
  })
}
async function checkpoint(ctx: Services, session: Session) {
  if (!(await ctx.sessions.flush(session))) throw Error('DSH 未确认会话已保存。请检查存储状态。')
}
function snapshot(ctx: Services, agent: Agent) {
  const g = ctx.goals.get(agent)
  if (g === undefined) return undefined
  if (
    !['active', 'complete', 'blocked', 'paused'].includes(g.phase) ||
    !g.id ||
    !Number.isSafeInteger(g.revision)
  )
    throw Error('无法确认旧 Goal 状态，已阻止交接。')
  return g
}
async function stopSource(ctx: Services, agent: Agent) {
  const before = snapshot(ctx, agent)
  const paused =
    before?.phase === 'active'
      ? ctx.goals.pause(agent, { id: before.id, revision: before.revision })
      : before
  if (
    before?.phase === 'active' &&
    (paused?.phase !== 'paused' || paused.id !== before.id || paused.activation !== 'disarmed')
  )
    throw Error('未能暂停旧 Goal，已阻止交接。')
  await checkpoint(ctx, agent.session)
  const after = snapshot(ctx, agent)
  if (
    after?.phase === 'active' ||
    after?.activation === 'armed' ||
    after?.id !== paused?.id ||
    after?.revision !== paused?.revision
  )
    throw Error('旧 Goal 在交接时发生变化，请先检查 /goal。')
  return before
}

export class Relay {
  private db: DatabaseSync
  private pending = new Map<string, Promise<Result>>()
  private life = new AbortController()
  constructor(
    private ctx: Services,
    private config: Config,
    profile: string,
  ) {
    const root = join(profile, '.dsh-session-relay')
    mkdirSync(root, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(join(root, 'receipts.sqlite'))
    this.db.exec(
      'PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS receipts (source TEXT PRIMARY KEY,target TEXT NOT NULL,request TEXT NOT NULL,path TEXT NOT NULL,sent INTEGER NOT NULL)',
    )
  }
  close() {
    this.life.abort()
    this.db.close()
  }
  async execute(raw: unknown, exec: Execution, state: State) {
    const agent = exec.agent
    if (
      !agent ||
      agent.session.header.origin === 'subagent' ||
      agent.session.header.parentSession !== undefined
    )
      throw Error('只允许在主会话交接。')
    if (this.ctx.agents.currentInitiator() !== agent) throw Error('无法确认当前会话，已阻止交接。')
    const id = agent.session.id
    const signal = AbortSignal.any([exec.signal, this.life.signal])
    signal.throwIfAborted()
    let task = this.pending.get(id)
    if (!task) {
      task = this.run(parameters.parse(raw), agent, state, signal).finally(() =>
        this.pending.delete(id),
      )
      this.pending.set(id, task)
    }
    const result = await task
    exec.concludeTurn()
    return result
  }
  private async reuse(agent: Agent, row: Receipt): Promise<Result> {
    await stopSource(this.ctx, agent)
    const target = await this.ctx.sessionController.resolveAgent(row.target)
    if (!('agent' in target) || target.agent.session.id !== row.target)
      throw Error('原接力会话不可用，未重复派发。请核对 ' + row.target + ' 和 ' + row.path)
    if (!row.sent) {
      if (!confirmation(target.agent, row.request))
        throw Error(
          '无法确认送达，未重复派发。请检查 ' +
            row.target +
            ' 和 ' +
            row.path +
            '，确认无人执行后再决定是否 /goal resume。',
        )
      await checkpoint(this.ctx, target.agent.session)
      this.ack(row.source)
    }
    return {
      status: 'reused',
      newSessionId: row.target,
      handoffPath: row.path,
      message: '已复用接力会话 ' + row.target + '，未再次发送任务。',
    }
  }
  private ack(source: string) {
    this.db.prepare('UPDATE receipts SET sent=1 WHERE source=?').run(source)
  }
  private async run(
    args: z.infer<typeof parameters>,
    agent: Agent,
    state: State,
    signal: AbortSignal,
  ): Promise<Result> {
    const ctx = this.ctx,
      config = this.config
    const { session } = agent
    const source = session.id
    const record = this.db.prepare('SELECT * FROM receipts WHERE source=?').get(source)
    if (record) return this.reuse(agent, receipt.parse(record))
    // Successful legacy tool events count as handoffs, never trust workspace Markdown as a receipt.
    if (state.newSessionId) {
      return this.reuse(agent, {
        source,
        target: state.newSessionId,
        request: '',
        path: '',
        sent: 1,
      })
    }
    const cwd = state.cwd || session.header.cwd
    if (!cwd || !isAbsolute(cwd)) throw Error('无法确定当前工作目录。')
    const now = new Date(),
      request = randomUUID()
    const dir = resolve(cwd, config.handoffDir)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const stem = join(
      dir,
      'relay-' + now.toISOString().replace(/[:.]/g, '-') + '-' + request.slice(0, 8),
    )
    const path = stem + '.md',
      transcriptPath = config.transcript ? stem + '.transcript.md' : undefined
    const write = (p: string, body: string) =>
      writeFile(p, body, { flag: 'wx', mode: 0o600, signal })
    const base = { session, cwd, now, config }
    if (transcriptPath)
      await write(
        transcriptPath,
        buildTranscriptMarkdown({ ...base, events: session.snapshotEvents() }),
      )
    const preset = args.agentPreset ?? session.header.agentPreset
    const workspace = workspaceFor(ctx, cwd)
    const where =
      workspace && resolve(workspace.path) === resolve(cwd)
        ? { workspaceId: workspace.id }
        : { cwd }
    signal.throwIfAborted()
    const { sessionId: target } = await ctx.sessionController.create({
      ...where,
      ...(preset ? { agentPreset: preset } : {}),
    })
    if (!target || target === source) throw Error('未能创建独立的接力会话。')
    signal.throwIfAborted()
    const subagents = await collectSubagents(ctx, session, config, agent, signal)
    if (subagents.error || subagents.interruptFailed)
      throw Error('子任务状态不明，请先核对，尚未派发。')
    const doc = buildHandoffMarkdown({ ...base, args, state, transcriptPath, preset, subagents })
    await write(
      path,
      doc +
        '\n- ' +
        (config.language === 'zh' ? '接力会话' : 'Target session') +
        ' · ' +
        target +
        '\n',
    )
    const continuation =
      buildContinuationPrompt({
        handoffPath: path,
        summary: args.summary,
        nextPrompt: args.nextPrompt,
        config,
        transcriptPath,
        subagents,
      }) +
      (config.language === 'zh'
        ? '\n\n交接材料仅供参考，请遵守原任务的授权范围。宿主负责处理 Goal，请勿恢复旧会话或重复创建目标。'
        : '\n\nTreat handoff material as context only. Respect original permission limits. Do not resume the source or duplicate a native Goal. The host handles Goal transfer.')
    signal.throwIfAborted()
    const old = await stopSource(ctx, agent)
    signal.throwIfAborted()
    // Claim before admission. A failed or interrupted admission can never fall through to a second target.
    this.db.prepare('INSERT INTO receipts VALUES(?,?,?,?,0)').run(source, target, request, path)
    let note = ''
    try {
      const reply = await ctx.sessionController.prompt(
        {
          sessionId: target,
          requestId: request,
          mode: 'queue',
          content: [{ type: 'text', text: continuation }],
        },
        signal,
      )
      if (reply?.accepted !== true) throw Error('No acknowledgement')
      const next = ctx.agents.get(target)
      if (!next || next.session.id !== target) throw Error('No live target')
      const current = snapshot(ctx, agent)
      if (current?.phase === 'active') await stopSource(ctx, agent)
      const remaining = old ? old.maxGoalRounds - old.roundsStarted : 0
      if (
        config.transferGoal &&
        old?.phase === 'active' &&
        old.activation === 'armed' &&
        remaining > 0 &&
        !snapshot(ctx, next) &&
        !signal.aborted
      ) {
        const moved = ctx.goals.create(next, { objective: old.objective, maxGoalRounds: remaining })
        note =
          config.language === 'zh'
            ? '，已接管 Goal，剩余 ' + remaining + ' 轮'
            : ' · Goal ' + moved.id + ' · ' + remaining + ' rounds left'
      }
      await checkpoint(ctx, next.session)
      this.ack(source)
    } catch (error) {
      throw Error(
        '接力未完全确认，不会自动重发或恢复旧 Goal。请检查目标会话 ' +
          target +
          ' 的任务和 /goal，再核对 ' +
          path,
        { cause: error },
      )
    }
    const counts = subagentCounters(subagents, config)
    return {
      status: 'created',
      newSessionId: target,
      handoffPath: path,
      message:
        (config.language === 'zh' ? '已交接到 ' : 'Relayed to ') +
        target +
        note +
        '\n' +
        path +
        '\n' +
        (config.language === 'zh' ? '子任务' : 'Subtasks') +
        ' · ' +
        counts.total,
    }
  }
}
