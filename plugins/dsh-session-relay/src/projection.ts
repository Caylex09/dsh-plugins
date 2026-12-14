import { z } from 'zod'
import { assess, type Config, type Preset } from './material.js'

const count = z.number().nonnegative()
const schema = z.object({
  start: count,
  cwd: z.string(),
  turn: count,
  step: count,
  contextWindow: count,
  lastInputTokens: count,
  totalTokens: count,
  inputTokens: count,
  cacheReadTokens: count,
  handoffPending: z.array(z.string()),
  handoffSucceeded: z.boolean(),
  failed: z.boolean(),
  newSessionId: z.string().nullable(),
})
export type State = z.infer<typeof schema>
const viewSchema = z.object({
  level: z.enum(['low', 'watch', 'recommended', 'urgent']),
  turn: count,
  step: count,
  ratio: count,
  known: z.boolean(),
  turnsSoft: count,
  stepsSoft: count,
  contextSoft: count,
  presets: z.array(z.object({ id: z.string(), name: z.string(), broken: z.boolean() })),
  autoOpen: z.boolean(),
  pending: z.boolean(),
  failed: z.boolean(),
  target: z.string().nullable(),
  prompt: z.string(),
})
export type View = z.infer<typeof viewSchema>
type Event = {
  seq: number
  type: string
  data: {
    cwd?: string
    turn?: number
    contextWindow?: number
    usage?: Record<string, number>
    name?: string
    callId?: string
    error?: unknown
    message?: { toolCallId?: string; isError?: boolean }
    meta?: { newSessionId?: string }
  }
}
export function projection(config: Config, presets: () => Preset[]) {
  return {
    key: 'sessionRelay',
    stateVersion: 1,
    stateSchema: schema,
    init: ({ cwd = '' }: { cwd?: string }, start = 0): State => ({
      start,
      cwd,
      turn: 0,
      step: 0,
      contextWindow: 0,
      lastInputTokens: 0,
      totalTokens: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      handoffPending: [],
      handoffSucceeded: false,
      failed: false,
      newSessionId: null,
    }),
    apply(s: State, { type, data: d, seq }: Event): State {
      if (seq < s.start) return s
      switch (type) {
        case 'working-directory/change':
          return { ...s, cwd: d.cwd ?? '' }
        case 'turn/start':
          return { ...s, turn: d.turn ?? s.turn + 1, handoffPending: [] }
        case 'turn/end':
          return { ...s, handoffPending: [] }
        case 'step/start':
          return { ...s, step: s.step + 1 }
        case 'request/context':
          return { ...s, contextWindow: d.contextWindow ?? 0, lastInputTokens: 0 }
        case 'assistant/message': {
          if (!d.usage) return s
          const {
            inputTokens = 0,
            cacheReadTokens = 0,
            cacheWriteTokens = 0,
            outputTokens = 0,
            totalTokens,
          } = d.usage
          const n = inputTokens + cacheReadTokens + cacheWriteTokens
          return {
            ...s,
            lastInputTokens: n,
            inputTokens: s.inputTokens + n,
            cacheReadTokens: s.cacheReadTokens + cacheReadTokens,
            totalTokens: s.totalTokens + (totalTokens ?? n + outputTokens),
          }
        }
        case 'tool/call':
          return d.name === 'session_handoff' && d.callId
            ? { ...s, failed: false, handoffPending: [...s.handoffPending, d.callId] }
            : s
        case 'tool/result': {
          const id = d.message?.toolCallId ?? d.callId ?? ''
          if (!s.handoffPending.includes(id)) return s
          const handoffPending = s.handoffPending.filter((x) => x !== id)
          if (d.error || d.message?.isError || !d.meta?.newSessionId)
            return { ...s, handoffPending, failed: true }
          return {
            ...s,
            handoffPending,
            handoffSucceeded: true,
            newSessionId: d.meta.newSessionId,
            failed: false,
          }
        }
        default:
          return s
      }
    },
    wire: {
      viewSchema,
      view(s: State) {
        const { level, ratio } = assess(s, config)
        return viewSchema.parse({
          level,
          ratio,
          known: s.contextWindow > 0 && s.lastInputTokens > 0,
          turn: s.turn,
          step: s.step,
          turnsSoft: config.turnsSoft,
          stepsSoft: config.stepsSoft,
          contextSoft: config.contextSoft,
          presets: presets(),
          autoOpen: config.autoOpenNewSession,
          pending: s.handoffPending.length > 0,
          failed: s.failed,
          target: s.newSessionId,
          prompt: config.handoffPrompt,
        })
      },
    },
  }
}
