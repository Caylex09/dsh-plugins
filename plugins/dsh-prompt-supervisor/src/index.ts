import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import { entry, feedback, preferences, Store, scopes } from './memory'
import { configSchema, generate, type Llm, route } from './model'
import { projection, type State } from './projection'
import { oneOff, parseCheck, parseReview, safe, skip } from './prompts'

export const name = 'dsh-prompt-supervisor'
export const inject = ['webServer', 'connection', 'sessions', 'sessionProjections', 'llm']
type Session = { id: string }
export type Host = {
  effect(fn: () => () => void): unknown
  get(key: 'profileContext'): { dir: string } | undefined
  get(
    key: 'agents',
  ):
    | { get(id: string): { model: { current(): z.infer<typeof route> | undefined } } | undefined }
    | undefined
  sessions: { get(id: string): Session | undefined }
  sessionProjections: { register(def: typeof projection): Promise<{ stateOf(s: Session): State }> }
  webServer: {
    register(opts: {
      kind: 'exact'
      path: string
      auth: 'required'
      handler: (
        req: IncomingMessage,
        res: ServerResponse,
        peer?: { signal: AbortSignal },
      ) => Promise<void>
    }): () => void
  }
  connection: { requestRejection?(req: IncomingMessage): number | undefined }
  llm: Llm
}
const revision = z.strictObject({ id: z.uuid(), updated: z.number() })
const task = {
  revision: z.int().nonnegative().optional(),
  route: route.optional(),
  rules: safe(400).optional(),
}
const request = z.union([
  z.strictObject({ id: z.uuid(), preferences: z.union([z.literal('read'), preferences]) }),
  z.strictObject({
    session: z.string().min(1).max(200),
    id: z.uuid(),
    action: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('review'),
        draft: safe(8000).refine((v) => !!v.trim() && !/^\s*[/!]/.test(v)),
        ...task,
      }),
      z.strictObject({ kind: z.literal('check'), ...task }),
      z.strictObject({ kind: z.literal('list') }),
      z.strictObject({ kind: z.literal('save'), value: entry, edit: revision.optional() }),
      z.strictObject({ kind: z.literal('remove'), edit: revision }),
      z.strictObject({ kind: z.literal('import'), items: z.array(entry).max(50) }),
      z.strictObject({ kind: z.literal('feedback'), action: feedback, note: safe(250).optional() }),
    ]),
  }),
])
async function body(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 96000) throw Error('Too large')
    chunks.push(chunk)
  }
  return request.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
}
export async function apply(ctx: Host, options: unknown = {}) {
  const config = configSchema.parse(options)
  const view = await ctx.sessionProjections.register(projection)
  const root = ctx.get('profileContext')?.dir
  if (!root) return
  let store: Store | undefined
  const active = new Map<string, AbortController>(),
    seen = new Set<string>()
  const last = new Map<string, { original: string; proposal: string }>()
  const life = new AbortController()
  ctx.effect(() => () => {
    life.abort()
    store?.close()
    active.clear()
    last.clear()
  })
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: '/api/dsh-prompt-supervisor',
      auth: 'required',
      async handler(req, res, peer) {
        res.setHeader('cache-control', 'no-store')
        res.setHeader('content-type', 'application/json')
        const fail = (code: number) => {
          res.statusCode = code
          res.end('{"error":true}')
        }
        // 0.2 delegates trust to the connection. 0.3 authenticates the route
        // before dispatch and supplies a live PeerScope.
        if (ctx.connection.requestRejection) {
          const denied = ctx.connection.requestRejection(req)
          if (denied !== undefined) return fail(denied)
        } else if (!peer?.signal || peer.signal.aborted) return fail(403)
        if (
          req.method !== 'POST' ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers['x-dsh-supervisor'] !== '1'
        )
          return fail(400)
        const controller = new AbortController()
        const signal = AbortSignal.any([
          controller.signal,
          life.signal,
          ...(peer ? [peer.signal] : []),
        ])
        res.once('close', () => controller.abort())
        let owner: string | undefined
        try {
          const payload = await body(req)
          signal.throwIfAborted()
          const { id } = payload
          if (seen.has(id)) return fail(409)
          seen.add(id)
          if (seen.size > 512) seen.delete([...seen][0])
          store ??= new Store(join(root, '.dsh-prompt-supervisor'))
          const db = store
          const send = (result: object) => res.end(JSON.stringify({ ...result, id }))
          if ('preferences' in payload) {
            const next = payload.preferences
            send({ preferences: db.preferences(next === 'read' ? undefined : next) })
            return
          }
          const { session: sid, action: a } = payload
          const session = ctx.sessions.get(sid)
          if (!session) return fail(409)
          const state = view.stateOf(session),
            keys = scopes(state.cwd, sid)
          if (a.kind !== 'review' && a.kind !== 'check') {
            const data = db.transaction(keys, (tx) => {
              if (a.kind === 'save') tx.save(a.value, 'user', a.edit)
              if (a.kind === 'remove') tx.remove(a.edit.id, a.edit.updated)
              if (a.kind === 'import') for (const item of a.items) tx.save(item, 'import')
              if (a.kind === 'feedback') {
                tx.log(a.action)
                if (a.note && !oneOff(a.note))
                  tx.save(
                    {
                      key: a.note.slice(0, 50),
                      text: a.note,
                      type:
                        a.action === 'failed'
                          ? 'failure'
                          : a.action === 'passed'
                            ? 'strategy'
                            : 'correction',
                      scope: 'project',
                      confirmed: false,
                    },
                    'feedback',
                  )
              }
              return { items: tx.list(), history: tx.data.project.history }
            })
            send(data)
            return
          }
          const prefs = db.preferences()
          if (prefs.mode === 'off' || (a.revision !== undefined && a.revision !== prefs.revision))
            return fail(409)
          if (a.kind === 'review' && skip(a.draft, state.lines.length > 0)) {
            send({ decision: 'pass', proposal: a.draft, reason: '✓', used: [] })
            return
          }
          if (a.kind === 'review' && last.get(keys.session)?.proposal === a.draft) {
            send({ decision: 'pass', proposal: a.draft, reason: '✓', used: [] })
            return
          }
          if (active.has(sid) || active.size >= 4) return fail(409)
          active.set(sid, controller)
          owner = sid
          const user = state.lines.findLast((l) => l.role === 'user')
          if (
            a.kind === 'check' &&
            (!user ||
              state.end < state.turn ||
              user.seq >= state.end ||
              !state.lines.some(
                (l) => l.role === 'assistant' && l.seq > user.seq && l.seq < state.end,
              ))
          )
            return fail(422)
          const current = ctx.get('agents')?.get(sid)?.model.current() ?? state.route
          const selected = route.parse(
            a.route ??
              prefs.route ??
              config.route ??
              (current && { provider: current.provider, model: current.model }),
          )
          const draft = a.kind === 'review' ? a.draft : (user?.text ?? '')
          const { used, feedback } = db.transaction(keys, (tx) => ({
            used: tx.use(draft).map(({ key, text, type }) => ({ key, text, type })),
            feedback: tx.data.project.history.slice(-5).map((h) => h.action),
          }))
          const prior = last.get(keys.session)
          const raw = await generate(
            ctx.llm,
            sid,
            selected,
            config,
            a.kind === 'review' && prefs.mode !== 'auto' ? 'optimize' : a.kind,
            {
              draft,
              history: state.lines,
              used,
              feedback,
              executor: current?.model ?? 'unknown',
              capabilities: 'unknown',
              rules: a.rules ?? prefs.rules,
              original:
                a.kind === 'check' && prior?.proposal === draft ? prior.original : undefined,
            },
            signal,
          )
          signal.throwIfAborted()
          if (ctx.sessions.get(sid) !== session || view.stateOf(session) !== state) return fail(409)
          if (a.kind === 'check') {
            send({ ...parseCheck(raw), used })
            return
          }
          const result = parseReview(raw, draft)
          if (result.candidate?.trim() && !oneOff(draft) && !oneOff(result.candidate)) {
            const text = result.candidate
            db.transaction(keys, (tx) => {
              if (!tx.list().some((m) => m.key === text.slice(0, 50)))
                tx.save(
                  {
                    key: text.slice(0, 50),
                    text,
                    type: 'correction',
                    scope: 'project',
                    confirmed: false,
                  },
                  'model',
                )
            })
          }
          if (result.decision === 'suggest') {
            last.set(keys.session, { original: draft, proposal: result.proposal })
            if (last.size > 64) last.delete([...last.keys()][0])
          }
          send({ ...result, used })
        } catch {
          if (!res.destroyed && !res.writableEnded) fail(422)
        } finally {
          if (owner) active.delete(owner)
        }
      },
    }),
  )
}
