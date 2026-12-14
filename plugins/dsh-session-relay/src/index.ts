import { z } from 'zod'
import {
  assess,
  listAgentPresets,
  normalizeConfig,
  type Preset,
  policyText,
  pressureText,
} from './material.js'
import { projection, type State } from './projection'
import {
  type Execution,
  parameters,
  Relay,
  type Result,
  type Services,
  type Session,
} from './relay'
export const name = 'dsh-session-relay'
export const inject = [
  'tools',
  'systemPrompt',
  'sessionProjections',
  'goals',
  'sessions',
  'agents',
  'sessionController',
]
type Host = Services & {
  get(name: 'profileContext'): { dir: string } | undefined
  effect(fn: () => () => void): unknown
  tools: { get(name: string): unknown; register(def: object): () => void }
  sessionProjections: {
    register(def: ReturnType<typeof projection>): Promise<{ stateOf(session: Session): State }>
  }
  systemPrompt: { section(def: object): () => void; context(def: object): () => void }
}
export async function apply(ctx: Host, options: unknown = {}) {
  if (ctx.tools.get('session_handoff'))
    throw Error('请先禁用 dsh-handoff-session 并重启 DSH，再启用会话接力。')
  const dir = ctx.get('profileContext')?.dir
  if (!dir) throw Error('Missing DSH profile')
  const config = normalizeConfig(options)
  let presets: Preset[] = []
  ctx.effect(() => {
    let disposed = false,
      timer: ReturnType<typeof setTimeout> | undefined
    const refresh = async (n: number) => {
      const rows = await listAgentPresets(ctx)
      if (disposed) return
      if (rows.length) presets = rows
      else if (n > 0) timer = setTimeout(() => void refresh(n - 1), 500)
    }
    void refresh(12)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  })
  const view = await ctx.sessionProjections.register(projection(config, () => presets))
  const relay = new Relay(ctx, config, dir)
  ctx.effect(() => () => relay.close())
  ctx.effect(() =>
    ctx.systemPrompt.section({
      name: 'session-relay-policy',
      order: 650,
      text: policyText(config),
    }),
  )
  ctx.effect(() =>
    ctx.systemPrompt.context({
      name: 'session-relay-pressure',
      order: 4500,
      text: ({ agent, scope }: { agent?: Execution['agent']; scope?: Execution['agent'] }) => {
        const session = (agent ?? scope)?.session
        if (
          !session ||
          session.header.origin === 'subagent' ||
          session.header.parentSession !== undefined
        )
          return ''
        const state = view.stateOf(session)
        return pressureText(state, assess(state, config), config)
      },
    }),
  )
  const { $schema: _, ...input } = z.toJSONSchema(parameters, { target: 'draft-7' })
  ctx.effect(() =>
    ctx.tools.register({
      name: 'session_handoff',
      description:
        'Relay a top-level task at a safe checkpoint when requested or under high context pressure. Pass a complete summary and nextPrompt. The host pauses the source Goal before dispatch and ends the source turn on success. Do not retry an ambiguous delivery.',
      parameters: input,
      output: {
        schema: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['created', 'reused'] },
            newSessionId: { type: 'string' },
            handoffPath: { type: 'string' },
            message: { type: 'string' },
          },
          required: ['status', 'newSessionId', 'handoffPath', 'message'],
          additionalProperties: false,
        },
        render: (_: unknown, value: Result) => [{ type: 'text', text: value.message }],
        presentationMeta: (_: unknown, value: Result) => ({
          newSessionId: value.newSessionId,
          handoffPath: value.handoffPath,
        }),
      },
      execute: (args: unknown, exec: Execution) =>
        relay.execute(args, exec, view.stateOf(exec.agent.session)),
    }),
  )
}
