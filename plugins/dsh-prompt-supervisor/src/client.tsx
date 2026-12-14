import React, { useCallback, useEffect, useRef, useState } from 'react'
import { en, type T, zh } from './copy'
import { createFrame, type Gate } from './frame'
import { type Input, mayPass, plain, writable } from './guard'
import { type Data, MemoryPanel } from './memory-panel'
import type { parseCheck, parseReview } from './prompts'
import { createSettings, Settings, type SettingsStore } from './settings'

const ns = 'dsh-prompt-supervisor',
  slot = 'conversation.input.dock'
export const inject = ['slots', 'locale']
type Props = {
  sessionId: string
  t: T
  useSession(fn: (s: { running: boolean }) => boolean): boolean
  useInput(fn: (input: Input) => Input): Input
  inputActions: {
    captureInsertion(): { draftRev: number }
    submit(): void
    insertText(text: string, span: { start: number; end: number; draftRev: number }): boolean
  }
}
type Client = {
  effect(fn: () => () => void): void
  locale: {
    bind(ns: 'conversation'): (key: string) => string
    bind(ns: string): T
    register(ns: string, d: object): () => void
  }
  slots: {
    inject(name: string, cb: () => unknown): void
    register(
      o: { name: 'conversation.hero.frame'; id: string; order: number },
      component: (p: { children: React.ReactNode }) => React.ReactNode,
    ): unknown
    register(
      o: {
        name: 'settings.section'
        id: string
        locale: string
        order: number
        label: () => string
      },
      component: (p: { t: T }) => React.ReactNode,
    ): unknown
    register(
      o: { name: typeof slot; id: string; locale: string; order: number },
      component: (p: Props) => React.ReactNode,
    ): unknown
  }
}
type Result = (ReturnType<typeof parseReview> | ReturnType<typeof parseCheck>) & {
  used: { key: string; text: string }[]
}
export function apply(ctx: Client) {
  const { Frame, Scope } = createFrame(ctx.locale.bind('conversation'))
  ctx.slots.inject('conversation.hero.frame', () =>
    ctx.slots.register({ name: 'conversation.hero.frame', id: ns, order: 80 }, Frame),
  )
  const skipped = new Set<string>()
  ctx.effect(() => ctx.locale.register(ns, { zh, en }))
  const store = createSettings()
  ctx.effect(store.start)
  const t = ctx.locale.bind(ns)
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      { name: 'settings.section', id: ns, locale: ns, order: 85, label: () => t('settings') },
      (props) => <Settings store={store} t={props.t} />,
    ),
  )
  ctx.slots.inject(slot, () =>
    ctx.slots.register({ name: slot, id: ns, locale: ns, order: 20 }, (p) => (
      <Scope.Consumer>
        {(gate) => <Panel key={p.sessionId} {...p} skipped={skipped} store={store} gate={gate} />}
      </Scope.Consumer>
    )),
  )
}
function Panel({
  sessionId,
  t,
  inputActions,
  useInput,
  useSession,
  skipped,
  store,
  gate,
}: Props & { skipped: Set<string>; store: SettingsStore; gate: Gate | null }) {
  const prefs = React.useSyncExternalStore(store.subscribe, store.get)
  React.useLayoutEffect(() => {
    if (!gate || prefs !== undefined) return
    gate.current = () => true
    return () => {
      gate.current = null
    }
  }, [gate, prefs])
  if (!prefs)
    return (
      <div className="psDock">
        <style>{styles}</style>
        <div className="psRow">
          {prefs === null ? (
            <span role="alert">
              {t('path')} · {t('settingsError')}
            </span>
          ) : (
            <span role="status">{t('loading')}</span>
          )}
        </div>
      </div>
    )
  return (
    <Session
      key={prefs.revision}
      {...{ sessionId, t, inputActions, useInput, useSession, skipped, prefs, gate }}
    />
  )
}
function Session({
  sessionId,
  t,
  inputActions,
  useInput,
  useSession,
  skipped,
  prefs,
  gate,
}: Props & {
  gate: Gate | null
  skipped: Set<string>
  prefs: NonNullable<ReturnType<SettingsStore['get']>>
}) {
  const input = useInput((x) => x),
    running = useSession((s) => s.running)
  const { mode, watch, revision } = prefs
  const [skip, bypass] = useState(skipped.has(sessionId))
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [memory, setMemory] = useState<Data>(),
    [result, setResult] = useState<Result>(),
    [value, setValue] = useState(''),
    [undo, setUndo] = useState<{ before: string; after: string }>()
  const reviewing = useRef(false)
  const [requested, askSend] = useState(false)
  const [failed, setFailed] = useState(false)
  const reviewed = useRef<Input | undefined>(undefined)
  const active = useRef(running)
  const sentRev = useRef(-1)
  const pending = useRef<AbortController | undefined>(undefined),
    current = useRef(input),
    ignore = useRef(''),
    previous = useRef(running)
  const [view, open] = useState<'actions' | 'result'>()
  const enabled = mode !== 'off' && !skip
  const cancel = useCallback(() => {
    pending.current?.abort()
    pending.current = undefined
    setBusy(false)
  }, [])
  const reset = useCallback(() => {
    cancel()
    reviewing.current = false
    reviewed.current = undefined
    setFailed(false)
    askSend(false)
    setResult(undefined)
    setMessage('')
  }, [cancel])
  const request = useCallback(
    async <A extends Data | Result>(action: object, apply: (data: A) => void) => {
      if (pending.current) return false
      reviewing.current = 'kind' in action && action.kind === 'review'
      const c = new AbortController(),
        id = crypto.randomUUID()
      pending.current = c
      setFailed(false)
      setBusy(true)
      setMessage('')
      try {
        const res = await fetch('/api/dsh-prompt-supervisor', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-supervisor': '1' },
          body: JSON.stringify({ session: sessionId, id, action }),
          signal: AbortSignal.any([c.signal, AbortSignal.timeout(65000)]),
        })
        if (!res.ok) throw Error()
        const data = await res.json()
        if (c.signal.aborted) return false
        if (data.id !== id) throw Error()
        pending.current = undefined
        setBusy(false)
        apply(data)
        return true
      } catch {
        if (!c.signal.aborted) {
          setMessage(t('invalid'))
          if (reviewing.current) setFailed(true)
        }
        return false
      } finally {
        if (pending.current === c) {
          pending.current = undefined
          setBusy(false)
        }
      }
    },
    [sessionId, t],
  )
  const send = useCallback(
    (action: object) =>
      request<Data>(action, (data) =>
        setMemory((previous) =>
          'kind' in action && action.kind === 'feedback' && !previous ? undefined : data,
        ),
      ),
    [request],
  )
  const submitOriginal = useCallback(
    (snapshot: Input) => {
      if (
        !writable(snapshot, current.current, snapshot.draft) ||
        inputActions.captureInsertion().draftRev !== snapshot.draftRev ||
        sentRev.current === snapshot.draftRev
      ) {
        setMessage(t('invalid'))
        return
      }
      sentRev.current = snapshot.draftRev
      open(undefined)
      setResult(undefined)
      inputActions.submit()
    },
    [inputActions, t],
  )
  const replace = useCallback(
    (prev: Input, next: string, action: string, submit = false) => {
      if (
        !writable(prev, current.current, next) ||
        !inputActions.insertText(next, {
          start: 0,
          end: prev.draft.length,
          draftRev: prev.draftRev,
        })
      ) {
        setMessage(t('invalid'))
        return
      }
      reviewed.current = undefined
      ignore.current = action === 'undo' ? '' : next
      setUndo(action === 'undo' ? undefined : { before: prev.draft, after: next })
      setResult(undefined)
      open(undefined)
      if (submit) inputActions.submit()
      void send({ kind: 'feedback', action })
    },
    [inputActions, t, send],
  )
  const run = useCallback(
    (kind: 'review' | 'check', beforeSend = false) => {
      const snapshot = current.current
      if (!enabled || pending.current) return
      if (kind === 'review' && !plain(snapshot)) {
        setMessage(t('empty'))
        return
      }
      askSend(beforeSend)
      reviewed.current = kind === 'review' ? snapshot : undefined
      setResult(undefined)
      void request<Result>(
        {
          kind,
          revision,
          draft: kind === 'review' ? snapshot.draft : undefined,
        },
        (r) => {
          if ('decision' in r) {
            if (!writable(snapshot, current.current, r.proposal)) throw Error('Stale review')
            if (beforeSend && mayPass(mode, r, snapshot.draft) && !active.current) {
              submitOriginal(snapshot)
              return
            }
            setValue(r.proposal)
          }
          setResult(r)
          if (kind === 'review' || !beforeSend) open('result')
        },
      )
    },
    [enabled, revision, request, mode, submitOriginal, t],
  )
  React.useLayoutEffect(() => {
    active.current = running
    current.current = input
  })
  React.useLayoutEffect(() => {
    if (!gate || !enabled || mode === 'manual') return
    gate.current = () => {
      const draft = current.current
      if (!plain(draft) || ignore.current === draft.draft) return false
      if (pending.current) {
        if (reviewing.current) return true
        cancel()
      }
      if (result && 'decision' in result && reviewed.current?.draftRev === draft.draftRev) {
        askSend(true)
        open('result')
      } else run('review', true)
      return true
    }
    return () => {
      gate.current = null
    }
  }, [gate, enabled, mode, result, run, cancel])
  React.useLayoutEffect(() => {
    sentRev.current = -1
    if (reviewing.current || reviewed.current) {
      reset()
      open((v) => (v === 'result' ? undefined : v))
    } else setResult((prev) => (prev && 'decision' in prev ? undefined : prev))
    if (ignore.current !== input.draft) {
      ignore.current = ''
      setUndo(undefined)
    }
  }, [
    input.draftRev,
    input.phase,
    input.draft,
    input.attachmentIds.length,
    input.occurrences.length,
    reset,
  ])
  React.useLayoutEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (enabled && watch && previous.current && !running && !reviewed.current) run('check', true)
    previous.current = running
  }, [running, enabled, watch, run])
  const button = (label: Parameters<T>[0], fn: () => void) => (
    <button type="button" title={label === 'review' ? t('privacy') : undefined} onClick={fn}>
      {t(label)}
    </button>
  )
  if (mode === 'off') return null
  return (
    <div className="psDock">
      <style>{styles}</style>
      <div className="psRow">
        {enabled && button('review', () => run('review'))}
        <button
          type="button"
          aria-haspopup="dialog"
          title={t('path')}
          onClick={() => open('actions')}
        >
          {t('name')} · {skip ? t('skip') : t(mode)}
        </button>
        {enabled && result && (
          <button type="button" onClick={() => open('result')}>
            {t('result')}
          </button>
        )}
        {enabled &&
          undo &&
          undo.after === input.draft &&
          button('undo', () => replace(input, undo.before, 'undo'))}
        {busy && !view && button('cancel', reset)}
        {!view &&
          enabled &&
          mode !== 'manual' &&
          plain(input) &&
          !busy &&
          button('originalSend', () => submitOriginal(input))}
        {!view && failed && button('again', () => run('review', requested))}
        {enabled &&
          mode !== 'manual' &&
          (!gate || (input.phase === 'plain' && !!input.draft.trim() && !plain(input))) && (
            <span role="alert">{t('unsupported')}</span>
          )}
        {running && enabled && mode !== 'manual' && plain(input) && <span>{t('queue')}</span>}
        {!view && <span role="status">{busy ? t('working') : message}</span>}
      </div>
      {view && (
        <Dialog
          t={t}
          close={() => {
            if (pending.current && reviewing.current) reset()
            open(undefined)
          }}
        >
          <span role="status">{busy ? t('working') : message}</span>
          {busy &&
            button('cancel', () => {
              reset()
              open(undefined)
            })}
          {view === 'result' && requested && running && <p>{t('queue')}</p>}
          {view === 'result' && failed && (
            <div className="psRow">
              {button('again', () => run('review', requested))}
              {button('originalSend', () => submitOriginal(input))}
            </div>
          )}
          {view === 'actions' && (
            <>
              <p>{t('path')}</p>
              <label>
                <input
                  type="checkbox"
                  checked={skip}
                  onChange={(e) => {
                    reset()
                    if (e.target.checked) skipped.add(sessionId)
                    else skipped.delete(sessionId)
                    bypass(e.target.checked)
                  }}
                />
                {t('skip')}
              </label>
              {enabled && (
                <>
                  <div className="psRow">
                    {button('check', () => run('check'))}
                    {button('memory', () =>
                      memory ? setMemory(undefined) : void send({ kind: 'list' }),
                    )}
                  </div>
                  {memory && <MemoryPanel data={memory} send={send} t={t} />}
                </>
              )}
            </>
          )}
          {view === 'result' && enabled && result && (
            <section>
              <b>{'decision' in result ? t(result.decision) : t(result.status)}</b> {result.reason}
              {'status' in result && (
                <p>
                  {t('verified')} · {result.next}
                </p>
              )}
              {result.used.length > 0 && (
                <details>
                  <summary>
                    {t('used')} · {result.used.length}
                  </summary>
                  {result.used.map((m) => (
                    <p key={m.key}>
                      {m.key} · {m.text}
                    </p>
                  ))}
                </details>
              )}
              {'decision' in result && result.decision === 'suggest' ? (
                <>
                  <p>
                    <b>{t('original')}</b>
                  </p>
                  <pre className="psOriginal">{input.draft}</pre>
                  {result.addition && (
                    <p>
                      {t('diff')} <ins>+ {result.addition}</ins>
                    </p>
                  )}
                  <p>
                    <b>{t('proposal')}</b>
                  </p>
                  <textarea
                    aria-label={t('proposal')}
                    rows={6}
                    maxLength={8000}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                  <div className="psRow">
                    {requested &&
                      button('confirmSend', () =>
                        replace(
                          input,
                          value,
                          value === result.proposal ? 'accepted' : 'edited',
                          true,
                        ),
                      )}
                    {button('accept', () =>
                      replace(input, value, value === result.proposal ? 'accepted' : 'edited'),
                    )}
                    {requested
                      ? button('originalSend', () => {
                          submitOriginal(input)
                          void send({ kind: 'feedback', action: 'rejected' })
                        })
                      : button('reject', () => {
                          open(undefined)
                          setResult(undefined)
                          void send({ kind: 'feedback', action: 'rejected' })
                        })}
                    {button('again', () => run('review', requested))}
                  </div>
                </>
              ) : 'decision' in result && requested ? (
                <>
                  <pre className="psOriginal">{input.draft}</pre>
                  <div className="psRow">
                    {button('originalSend', () => submitOriginal(input))}
                    {button('editDraft', () => open(undefined))}
                  </div>
                </>
              ) : null}
            </section>
          )}
        </Dialog>
      )}
    </div>
  )
}
function Dialog({ t, close, children }: { t: T; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  React.useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={t('settings')} onCancel={close}>
      <div className="psRow">
        <strong>{t('settings')}</strong>
        <button type="button" onClick={close}>
          {t('close')}
        </button>
      </div>
      {children}
    </dialog>
  )
}
// Match InputBar's padded root and centered card, including embedded views.
const styles = `.psDock{font:inherit;color:inherit;font-size:13px;line-height:1.55;overflow-wrap:anywhere;box-sizing:border-box;padding-inline:var(--dsh-composer-side-clearance,16px);width:100%}
.psDock>.psRow{width:100%;max-width:var(--dsh-composer-card-max-width,912px);margin-inline:auto}
.psDock dialog{display:block;position:fixed;inset:0;margin:auto;width:min(560px,90vw);max-height:82dvh;overflow:auto;padding:18px;box-sizing:border-box;color:CanvasText;background:Canvas;border:none;border-radius:16px;box-shadow:0 12px 48px #0003;font:inherit}
.psDock dialog::backdrop{background:#10172555}
.psDock dialog .psRow{margin:8px 0}
.psDock dialog strong{margin-right:auto}
.psDock section{border-top:1px solid color-mix(in srgb,currentColor 15%,transparent);padding:8px 4px}
.psDock .psRow{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.psDock button,.psDock select,.psDock input:not([type=checkbox]),.psDock textarea{border:1px solid color-mix(in srgb,currentColor 18%,transparent);background:transparent;color:inherit;border-radius:8px;padding:4px 8px;font:inherit;max-width:100%}
.psDock button,.psDock summary,.psDock select{cursor:pointer}
.psDock option{background:Canvas;color:CanvasText}
.psDock button:hover,.psDock ins{background:color-mix(in srgb,currentColor 10%,transparent)}
.psDock textarea{width:100%;display:block;margin:6px 0}
.psDock p{margin:5px 0;opacity:.84}
.psDock pre{white-space:pre-wrap;overflow-wrap:anywhere}
.psDock .psOriginal{border-radius:8px;background:color-mix(in srgb,currentColor 6%,transparent);padding:10px;max-height:24dvh;overflow:auto;font:inherit}
.psDock dialog textarea{resize:vertical;box-sizing:border-box}
.psDock dialog section textarea+.psRow button:first-child{background:#245acc;color:white}`
