import { z } from 'zod'
import { sensitive } from './prompts'

const line = z.object({ role: z.enum(['user', 'assistant']), text: z.string(), seq: z.number() })
const stateSchema = z.object({
  lines: z.array(line),
  start: z.number(),
  end: z.number(),
  turn: z.number(),
  cwd: z.string(),
  route: z.object({ provider: z.string(), model: z.string() }).nullable(),
})
export type State = z.infer<typeof stateSchema>
type Content = { content?: { type: string; text?: string }[] }
type Event = {
  seq: number
  surfaceOp?: 'append' | { op: 'replace'; startSeq: number; endSeq: number }
  type: string
  data: Content & {
    source?: { kind: string }
    message?: Content
    cwd?: string
    turn?: number
    model?: string
    provider?: string
    header?: { config: { provider: string; model: string } }
  }
}
export const projection = {
  key: 'promptSupervisor',
  stateVersion: 2,
  stateSchema,
  init: (header: { cwd?: string }, inherited = 0): State => ({
    start: inherited,
    lines: [],
    end: -1,
    turn: -1,
    cwd: header.cwd ?? '',
    route: null,
  }),
  apply(state: State, { seq, type, data, surfaceOp }: Event): State {
    // A fork may have inherited events from a different project.
    if (seq < state.start) return state
    if (typeof surfaceOp === 'object')
      state = {
        ...state,
        lines: state.lines.filter((l) => l.seq < surfaceOp.startSeq || l.seq > surfaceOp.endSeq),
      }
    if (type === 'working-directory/change')
      return { ...projection.init({ cwd: data.cwd }), route: state.route }
    if (type === 'turn/start') return { ...state, turn: seq }
    if (type === 'turn/end') return { ...state, end: seq }
    const route =
      type === 'model/selection' ? data : type === 'request/header' ? data.header?.config : null
    if (route?.provider && route.model)
      return { ...state, route: { provider: route.provider, model: route.model } }
    const role =
      type === 'assistant/message'
        ? 'assistant'
        : type === 'user/message' && data.source?.kind === 'user'
          ? 'user'
          : null
    if (!role) return state
    const content = role === 'assistant' ? data.message?.content : data.content
    const text = content
      ?.filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(' ')
      .slice(0, 1200)
    if (!text) return state
    return {
      ...state,
      lines: [...state.lines.slice(-5), { role, text: sensitive(text) ? '[redacted]' : text, seq }],
    }
  },
}
