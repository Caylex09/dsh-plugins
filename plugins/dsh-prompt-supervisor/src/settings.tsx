import React, { useState, useSyncExternalStore } from 'react'
import type { T } from './copy'
import type { Preferences } from './memory'

const modes = ['off', 'manual', 'auto', 'opt'] as const
function valid(p: unknown): p is Preferences {
  if (!p || typeof p !== 'object') return false
  return (
    'revision' in p &&
    Number.isSafeInteger(p.revision) &&
    'mode' in p &&
    modes.some((m) => m === p.mode) &&
    'watch' in p &&
    typeof p.watch === 'boolean' &&
    'rules' in p &&
    typeof p.rules === 'string' &&
    (!('route' in p) ||
      (!!p.route &&
        typeof p.route === 'object' &&
        'model' in p.route &&
        typeof p.route.model === 'string' &&
        'provider' in p.route &&
        typeof p.route.provider === 'string'))
  )
}

export function createSettings() {
  const listeners = new Set<() => void>()
  let snapshot: Preferences | null | undefined, pending: AbortController | undefined
  function notify(value: typeof snapshot) {
    snapshot = value
    for (const fn of listeners) fn()
  }
  async function sync(preferences: Preferences | 'read') {
    if (pending) return false
    const controller = new AbortController()
    pending = controller
    try {
      const id = crypto.randomUUID()
      const response = await fetch('/api/dsh-prompt-supervisor', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-supervisor': '1' },
        body: JSON.stringify({ id, preferences }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      })
      if (!response.ok) throw Error()
      const data: unknown = await response.json()
      if (
        controller.signal.aborted ||
        !data ||
        typeof data !== 'object' ||
        !('id' in data) ||
        data.id !== id ||
        !('preferences' in data) ||
        !valid(data.preferences)
      )
        throw Error()
      notify(data.preferences)
      return true
    } catch {
      if (preferences === 'read' && !controller.signal.aborted) notify(null)
      return false
    } finally {
      pending = undefined
    }
  }
  return {
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    get: () => snapshot,
    sync,
    start() {
      void sync('read')
      return () => pending?.abort()
    },
  }
}
export type SettingsStore = ReturnType<typeof createSettings>

export function Settings({ store, t }: { store: SettingsStore; t: T }) {
  const data = useSyncExternalStore(store.subscribe, store.get)
  return (
    <div className="psSettings">
      <style>{styles}</style>
      {data ? (
        <Fields store={store} t={t} data={data} />
      ) : data === null ? (
        <div role="alert">
          {t('settingsError')}{' '}
          <button type="button" onClick={() => store.sync('read')}>
            {t('reload')}
          </button>
        </div>
      ) : (
        <span role="status">…</span>
      )}
    </div>
  )
}

function Fields({ store, t, data }: { store: SettingsStore; t: T; data: Preferences }) {
  const [draft, edit] = useState(data)
  const [status, setStatus] = useState<'saving' | 'saved' | 'settingsError' | 'pair'>()
  const saving = status === 'saving'
  function update(fields: Partial<Preferences>) {
    edit({ ...draft, ...fields })
    setStatus(undefined)
  }
  async function save() {
    const provider = draft.route?.provider.trim() ?? '',
      model = draft.route?.model.trim() ?? ''
    if (!!provider !== !!model) {
      setStatus('pair')
      return
    }
    setStatus('saving')
    const value = { ...draft, route: provider ? { provider, model } : undefined }
    if (await store.sync(value)) {
      edit(store.get() ?? value)
      setStatus('saved')
    } else setStatus('settingsError')
  }
  return (
    <>
      <div className="psSave">
        <h2>{t('settings')}</h2>
        <button type="button" disabled={saving} onClick={save}>
          {saving ? t('saving') : t('saveSettings')}
        </button>
        <span role="status">{status && status !== 'saving' && t(status)}</span>
        {status === 'settingsError' && (
          <button
            type="button"
            onClick={async () => {
              if (await store.sync('read')) {
                edit(store.get() ?? data)
                setStatus(undefined)
              }
            }}
          >
            {t('reload')}
          </button>
        )}
      </div>
      <p>{t('scopeNote')}</p>
      <fieldset disabled={saving}>
        <label>
          {t('mode')}
          <select
            value={draft.mode}
            onChange={(e) => {
              const mode = modes.find((m) => m === e.target.value)
              if (mode) update({ mode })
            }}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {t(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="psWatch">
          <input
            type="checkbox"
            checked={draft.watch}
            onChange={(e) => update({ watch: e.target.checked })}
          />
          {t('watch')}
        </label>
        <p>
          {t('privacy')} {t('hint')}
        </p>
        <div className="psIds">
          {(['provider', 'model'] as const).map((key) => (
            <label key={key}>
              {t(key)}
              <input
                maxLength={160}
                autoComplete="off"
                value={draft.route?.[key] ?? ''}
                onChange={(e) =>
                  update({
                    route: { provider: '', model: '', ...draft.route, [key]: e.target.value },
                  })
                }
              />
            </label>
          ))}
        </div>
        <p>{t('inherit')}</p>
        <label>
          {t('rules')}
          <textarea
            rows={2}
            maxLength={400}
            value={draft.rules}
            onChange={(e) => update({ rules: e.target.value })}
          />
        </label>
      </fieldset>
    </>
  )
}
const styles = `
.psSettings{font-size:14px;line-height:1.55;padding:0 0 24px;color:inherit;overflow-wrap:anywhere}
.psSettings h2{font-size:20px;font-weight:600;margin:0 auto 0 0}
.psSettings p{margin:0;opacity:.74;font-size:13px}
.psSettings fieldset{border:none;padding:0;min-width:0;margin:16px 0;display:grid;gap:10px}
.psSettings label{font-weight:500;display:grid;gap:6px;min-width:0}
.psSettings .psWatch,.psSettings .psSave{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.psSettings .psSave{margin-bottom:8px}
.psSettings .psIds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px;margin-top:6px}
.psSettings select,.psSettings input:not([type=checkbox]),.psSettings textarea,.psSettings button{font:inherit;border:1px solid color-mix(in srgb,currentColor 20%,transparent);color:inherit;background:transparent;border-radius:9px;padding:7px 10px;box-sizing:border-box;width:100%;min-width:0}
.psSettings textarea{resize:vertical}
.psSettings option{background:Canvas;color:CanvasText}
.psSettings button{width:auto;background:#245acc;color:white;cursor:pointer;padding:7px 16px}
.psSettings button:hover{background:#194bb2}
.psSettings button:disabled{opacity:.6}
`
