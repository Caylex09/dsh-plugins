import React, { useState } from 'react'
import type { T } from './copy'
import type { Memory } from './memory'

type Item = Pick<Memory, 'key' | 'text' | 'scope' | 'type' | 'confirmed'>
const clean = ({ key, text, scope, type, confirmed }: Item) => ({
  key,
  text,
  scope,
  type,
  confirmed,
})
const blank: Item = { key: '', text: '', type: 'project', scope: 'project', confirmed: true }
export type Data = {
  items: Memory[]
  history: {
    action: 'accepted' | 'rejected' | 'edited' | 'passed' | 'failed' | 'undo'
    at: number
  }[]
}
export function MemoryPanel({
  data,
  t,
  send,
}: {
  data: Data
  t: T
  send: (a: object) => Promise<boolean>
}) {
  const [form, set] = useState(blank),
    [edit, select] = useState<Memory>(),
    [transfer, change] = useState(''),
    [note, write] = useState('')
  const reset = () => {
    set(blank)
    select(undefined)
  }
  const ref = (m: Memory) => ({ id: m.id, updated: m.updated })
  const counts = Object.groupBy(data.history, (h) => h.action)
  return (
    <section>
      <p>{t('storage')}</p>
      <button type="button" onClick={() => send({ kind: 'list' })}>
        {t('refresh')}
      </button>
      {data.items.map((m) => (
        <div key={m.id}>
          <b>
            {m.confirmed ? '✓' : t('candidate')} · {t(m.scope)} · {t(m.type)} · {m.key}
          </b>{' '}
          {m.text}
          <button
            type="button"
            onClick={() => {
              select(m)
              set(clean(m))
            }}
          >
            {t('edit')}
          </button>
          <button
            type="button"
            onClick={() =>
              send({ kind: 'remove', edit: ref(m) }).then((ok) => {
                if (ok) reset()
              })
            }
          >
            {t('remove')}
          </button>
        </div>
      ))}
      <div className="psRow">
        <input
          aria-label={t('key')}
          placeholder={t('key')}
          value={form.key}
          onChange={(e) => set({ ...form, key: e.target.value })}
        />
        <select
          aria-label={t('scope')}
          value={form.scope}
          onChange={(e) => set({ ...form, scope: e.target.value as Item['scope'] })}
        >
          {(['project', 'session', 'global'] as const).map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('type')}
          value={form.type}
          onChange={(e) => set({ ...form, type: e.target.value as Item['type'] })}
        >
          {(
            [
              'project',
              'preference',
              'decision',
              'failure',
              'strategy',
              'correction',
              'temporary',
            ] as const
          ).map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </div>
      <textarea
        placeholder={t('text')}
        value={form.text}
        onChange={(e) => set({ ...form, text: e.target.value })}
      />
      <button
        type="button"
        onClick={() =>
          send({ kind: 'save', value: { ...form, confirmed: true }, edit: edit && ref(edit) }).then(
            (ok) => {
              if (ok) reset()
            },
          )
        }
      >
        {t('save')}
      </button>
      <button type="button" onClick={reset}>
        {t('reset')}
      </button>
      <details>
        <summary>
          {t('export')} / {t('import')}
        </summary>
        <textarea aria-label="JSON" value={transfer} onChange={(e) => change(e.target.value)} />
        <button type="button" onClick={() => change(JSON.stringify(data.items.map(clean)))}>
          {t('export')}
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              void send({ kind: 'import', items: JSON.parse(transfer) })
            } catch {
              change(t('invalid'))
            }
          }}
        >
          {t('import')}
        </button>
      </details>
      <p>
        {t('history')} · {data.history.length}
      </p>
      {Object.entries(counts).map(([k, v]) => (
        <span key={k}>
          {t(k as Data['history'][number]['action'])} {v.length}{' '}
        </span>
      ))}
      {data.history
        .slice(-8)
        .reverse()
        .map((h, i) => (
          <div key={h.at + '-' + h.action + '-' + String(i)}>
            {new Date(h.at).toLocaleString()} · {t(h.action)}
          </div>
        ))}
      <input value={note} placeholder={t('note')} onChange={(e) => write(e.target.value)} />
      {(['passed', 'failed'] as const).map((action) => (
        <button
          key={action}
          type="button"
          onClick={() =>
            send({ kind: 'feedback', action, note }).then((ok) => {
              if (ok) write('')
            })
          }
        >
          {t(action)}
        </button>
      ))}
    </section>
  )
}
