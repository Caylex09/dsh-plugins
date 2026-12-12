import React, { useCallback, useEffect, useRef, useState } from 'react'
import { en, type T, zh } from './copy'
import { autoAllowed, type Input, plain, writable } from './guard'
import { type Data, MemoryPanel } from './memory-panel'
import type { parseCheck, parseReview } from './prompts'

const ns = 'dsh-prompt-supervisor',
  slot = 'conversation.input.dock'
export const inject = ['slots', 'locale']
type Props = {
  sessionId: string
  t: T
  useSession(fn: (s: { running: boolean }) => boolean): boolean
  useInput(fn: (input: Input) => Input): Input
  inputActions: {
    insertText(text: string, span: { start: number; end: number; draftRev: number }): boolean
  }
}
type Client = {
  effect(fn: () => () => void): void
  locale: { register(ns: string, d: object): () => void }
  slots: {
    inject(name: string, cb: () => unknown): void
    register(o: object, component: (p: Props) => React.ReactNode): unknown
  }
}
type Result = (ReturnType<typeof parseReview> | ReturnType<typeof parseCheck>) & {
  used: { key: string; text: string }[]
}
export function apply(ctx: Client) {
  const skipped = new Set<string>()
  ctx.effect(() => ctx.locale.register(ns, { zh, en }))
  ctx.slots.inject(slot, () =>
    ctx.slots.register({ name: slot, id: ns, locale: ns, order: 20 }, (p) => (
      <Panel key={p.sessionId} {...p} skipped={skipped} />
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
}: Props & { skipped: Set<string> }) {
  const input = useInput((x) => x),
    running = useSession((s) => s.running)
  const [mode, modeTo] = useState('manual'),
    [watch, setWatch] = useState(false),
    [skip, bypass] = useState(skipped.has(sessionId))
  const [provider, setProvider] = useState(''),
    [model, setModel] = useState(''),
    [rules, setRules] = useState('')
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [memory, setMemory] = useState<Data>(),
    [result, setResult] = useState<Result>(),
    [value, setValue] = useState(''),
    [undo, setUndo] = useState<{ before: string; after: string }>()
  const reviewing = useRef(false)
  const pending = useRef<AbortController | undefined>(undefined),
    current = useRef(input),
    ignore = useRef(''),
    previous = useRef(running)
  const [view, open] = useState(false)
  const enabled = mode !== 'off' && !skip
  const cancel = useCallback(() => {
    pending.current?.abort()
    pending.current = undefined
    setBusy(false)
  }, [])
  const reset = useCallback(() => {
    cancel()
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
        if (c.signal.aborted || data.id !== id) return false
        pending.current = undefined
        setBusy(false)
        apply(data)
        return true
      } catch {
        if (!c.signal.aborted) setMessage(t('invalid'))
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
  const replace = useCallback(
    (prev: Input, next: string, action: string) => {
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
      ignore.current = next
      setUndo(action === 'undo' ? undefined : { before: prev.draft, after: next })
      setResult(undefined)
      void send({ kind: 'feedback', action })
    },
    [inputActions, t, send],
  )
  const run = useCallback(
    (kind: 'review' | 'check', automatic = false) => {
      const snapshot = current.current
      if (!enabled || pending.current) return
      if (kind === 'review' && !plain(snapshot)) {
        setMessage(t('empty'))
        return
      }
      setResult(undefined)
      void request<Result>(
        {
          kind,
          route: provider || model ? { provider, model } : undefined,
          rules,
          draft: kind === 'review' ? snapshot.draft : undefined,
        },
        (r) => {
          if ('decision' in r) {
            if (!writable(snapshot, current.current, r.proposal)) return
            if (automatic && r.decision === 'pass') return
            if (
              automatic &&
              mode === 'opt' &&
              r.decision === 'suggest' &&
              autoAllowed(r.addition, snapshot.draft)
            ) {
              replace(snapshot, r.proposal, 'accepted')
              return
            }
            setValue(r.proposal)
          }
          setResult(r)
        },
      )
    },
    [enabled, provider, model, rules, request, mode, replace, t],
  )
  const reviewed = useRef(-1)
  const budget = useRef(0)
  const latest = useRef(run)
  React.useLayoutEffect(() => {
    latest.current = run
    current.current = input
  })
  React.useLayoutEffect(() => {
    if (reviewing.current) reset()
    else setResult((prev) => (prev && 'decision' in prev ? undefined : prev))
    if (ignore.current !== input.draft) {
      ignore.current = ''
      setUndo(undefined)
    }
  }, [input.draftRev, input.phase, input.draft, reset])
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (!input.draft) budget.current = 0
    if (
      !enabled ||
      mode === 'manual' ||
      !plain(input) ||
      ignore.current === input.draft ||
      reviewed.current === input.draftRev ||
      budget.current >= 3
    )
      return
    const timer = setTimeout(() => {
      reviewed.current = input.draftRev
      budget.current++
      latest.current('review', true)
    }, 1800)
    return () => clearTimeout(timer)
  }, [input, enabled, mode])
  useEffect(() => {
    if (enabled && watch && previous.current && !running) latest.current('check', true)
    previous.current = running
  }, [running, enabled, watch])
  const button = (label: Parameters<T>[0], fn: () => void) => (
    <button type="button" title={label === 'review' ? t('privacy') : undefined} onClick={fn}>
      {t(label)}
    </button>
  )
  return (
    <div className="psDock">
      <style>{styles}</style>
      <div className="psRow">
        {enabled && button('review', () => run('review'))}
        <button type="button" aria-expanded={view} onClick={() => open(!view)}>
          {t('name')} · {skip ? t('skip') : t(mode as 'manual')} {view ? '−' : '+'}
        </button>
        {enabled &&
          undo &&
          undo.after === input.draft &&
          button('undo', () => replace(input, undo.before, 'undo'))}
        {busy && button('cancel', cancel)}
        <span role="status">{busy ? t('working') : message}</span>
      </div>
      {view && (
        <section>
          <div className="psRow">
            <b>{t('settings')}</b>
            <select
              aria-label={t('name')}
              value={mode}
              onChange={(e) => {
                reset()
                modeTo(e.target.value)
              }}
            >
              {(['off', 'manual', 'auto', 'opt'] as const).map((m) => (
                <option key={m} value={m}>
                  {t(m)}
                </option>
              ))}
            </select>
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
          </div>
          {enabled && (
            <>
              <p>
                {t('privacy')} {t('hint')}
              </p>
              <div className="psRow">
                <input
                  placeholder={t('provider')}
                  value={provider}
                  onChange={(e) => {
                    reset()
                    setProvider(e.target.value)
                  }}
                />
                <input
                  placeholder={t('model')}
                  value={model}
                  onChange={(e) => {
                    reset()
                    setModel(e.target.value)
                  }}
                />
              </div>
              <p>{t('inherit')}</p>
              <input
                placeholder={t('rules')}
                value={rules}
                onChange={(e) => {
                  reset()
                  setRules(e.target.value)
                }}
              />
              <div className="psRow">
                {button('check', () => run('check'))}
                <label>
                  <input
                    type="checkbox"
                    checked={watch}
                    onChange={(e) => {
                      reset()
                      setWatch(e.target.checked)
                    }}
                  />
                  {t('watch')}
                </label>
                {button('memory', () =>
                  memory ? setMemory(undefined) : void send({ kind: 'list' }),
                )}
              </div>
              {memory && <MemoryPanel data={memory} send={send} t={t} />}
            </>
          )}
        </section>
      )}
      {enabled && result && (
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
              <details>
                <summary>{t('original')}</summary>
                <pre>{input.draft}</pre>
              </details>
              <p>
                {t('diff')} <ins>+ {result.addition}</ins>
              </p>
              <textarea
                aria-label={t('proposal')}
                rows={4}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
              <div className="psRow">
                {button('accept', () =>
                  replace(input, value, value === result.proposal ? 'accepted' : 'edited'),
                )}
                {button('reject', () => {
                  setResult(undefined)
                  void send({ kind: 'feedback', action: 'rejected' })
                })}
                {button('again', () => run('review'))}
              </div>
            </>
          ) : (
            button('close', reset)
          )}
        </section>
      )}
    </div>
  )
}
const styles = `.psDock{font:inherit;color:inherit;font-size:13px;line-height:1.55;overflow-wrap:anywhere;width:100%;max-height:42vh;overflow:auto}
.psDock section{border-top:1px solid color-mix(in srgb,currentColor 15%,transparent);padding:8px 4px}
.psDock .psRow{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.psDock button,.psDock select,.psDock input:not([type=checkbox]),.psDock textarea{border:1px solid color-mix(in srgb,currentColor 18%,transparent);background:transparent;color:inherit;border-radius:8px;padding:4px 8px;font:inherit;max-width:100%}
.psDock button,.psDock summary,.psDock select{cursor:pointer}
.psDock option{background:Canvas;color:CanvasText}
.psDock button:hover,.psDock ins{background:color-mix(in srgb,currentColor 10%,transparent)}
.psDock textarea{width:100%;display:block;margin:6px 0}
.psDock p{margin:5px 0;opacity:.84}
.psDock pre{white-space:pre-wrap}`
