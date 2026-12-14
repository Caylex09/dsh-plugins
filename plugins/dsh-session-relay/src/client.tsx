import React, { useEffect, useRef, useState } from 'react'
import type { View } from './projection'

const en = {
  name: 'Session Relay',
  low: 'Healthy',
  watch: 'Watch',
  recommended: 'Relay advised',
  urgent: 'Relay now',
  pending: 'Relaying…',
  failed: 'Check delivery',
  done: 'Relayed',
  context: 'Context',
  turn: 'Turns',
  step: 'Steps',
  open: 'Open next session',
  close: 'Close',
  preset: 'Next session mode',
  inherit: 'Keep current mode',
  request: 'Request handoff',
  fill: 'Insert only',
  hint: 'At a checkpoint, the agent writes a local handoff. Relay pauses the source Goal before dispatch. If delivery is uncertain, inspect the target before resuming.',
  busy: 'Keep your draft. Finish or clear the input and wait for the current turn to end.',
  missing: 'Could not open the target. Check the sidebar.',
  prompt: 'Handoff request',
  save: 'Save',
  saved: 'Saved',
  error: 'Could not save settings',
  auto: 'Switch to the new session on success',
  default:
    'At the next safe checkpoint, use session_handoff once to continue in a fresh session. Record progress, constraints and verification. Do not start a second Goal.',
  settings:
    'These preferences apply on this device. Leave the request blank to restore the default. Placeholders: {pct}, {turn}, {step}, {level}.',
  limit: 'Recommendation thresholds',
  warning:
    'The last handoff was not confirmed. Check its tool result and target session before continuing.',
}
const zh: typeof en = {
  name: '会话接力',
  low: '正常',
  watch: '关注',
  recommended: '建议交接',
  urgent: '尽快交接',
  pending: '交接中…',
  failed: '待核对',
  done: '已交接',
  context: '上下文',
  turn: '轮次',
  step: '步骤',
  open: '打开接力会话',
  close: '关闭',
  preset: '下个会话模式',
  inherit: '沿用当前模式',
  request: '发送交接请求',
  fill: '只填入草稿',
  hint: '执行助手会在安全的停顿处写下交接文档。接力前会暂停旧 Goal。若送达状态不明，请先核对新会话。',
  busy: '已保留当前输入。请先处理草稿和附件，等本轮结束后再交接。',
  missing: '未能打开接力会话，请在侧边栏查看。',
  prompt: '交接请求',
  save: '保存设置',
  saved: '已保存',
  error: '保存失败',
  auto: '交接成功后自动切换到新会话',
  default:
    '请在下一个安全检查点调用一次 session_handoff，写明进展、约束、待办和验证结果，由新会话接手。不要重复创建 Goal。',
  settings: '仅保存在此设备。交接请求留空可恢复默认值。可使用 {pct}、{turn}、{step} 和 {level}。',
  limit: '建议交接阈值',
  warning: '上次交接尚未确认。请先查阅工具结果并核对目标会话，避免重复执行。',
}
type T = (key: keyof typeof en) => string
const ns = 'dsh-session-relay'
type Input = {
  draft: string
  draftRev: number
  phase: string
  occurrences: unknown[]
  attachmentIds: string[]
}
type Props = {
  t: T
  sessionId: string
  useProjection(name: string): View | undefined
  useInput(fn: (v: Input) => Input): Input
  useSession(fn: (s: { running: boolean }) => boolean): boolean
  inputActions: {
    insertText(text: string, span: { start: number; end: number; draftRev: number }): boolean
    submit(): void
  }
}
type Client = {
  locale: { register(key: string, d: object): () => void; bind(key: string): T }
  effect(fn: () => () => void): void
  get(key: 'uiWorkspace'): { openSession(id: string): void } | undefined
  get(key: 'sessions'): { refresh(): Promise<void> } | undefined
  slots: {
    inject(name: string, fn: () => unknown): void
    register(o: object, fn: (props: Props) => React.ReactNode): unknown
  }
}
export const inject = ['slots', 'locale']
function preferences() {
  try {
    return {
      auto: localStorage.getItem(ns + '.auto') !== 'false',
      text: localStorage.getItem(ns + '.prompt') ?? '',
    }
  } catch {
    return { auto: true, text: '' }
  }
}
export function apply(ctx: Client) {
  ctx.effect(() => ctx.locale.register(ns, { zh, en }))
  const t = ctx.locale.bind(ns)
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      { name: 'settings.section', id: ns, order: 86, locale: ns, label: () => t('name') },
      (p) => <Settings t={p.t} />,
    ),
  )
  const dock = 'conversation.composer.dock'
  ctx.slots.inject(dock, () =>
    ctx.slots.register({ name: dock, id: ns, order: 2, locale: ns }, (p) => (
      <Strip key={p.sessionId} {...p} ctx={ctx} />
    )),
  )
}
function Settings({ t }: { t: T }) {
  const [pref, set] = useState(preferences),
    [message, notify] = useState('')
  return (
    <div className="sr">
      <style>{css}</style>
      <h2>{t('name')}</h2>
      <p>{t('settings')}</p>
      <label>
        <input
          type="checkbox"
          checked={pref.auto}
          onChange={(e) => {
            set({ ...pref, auto: e.target.checked })
            notify('')
          }}
        />{' '}
        {t('auto')}
      </label>
      <label>
        {t('prompt')}
        <textarea
          maxLength={4000}
          rows={5}
          placeholder={t('default')}
          value={pref.text}
          onChange={(e) => {
            set({ ...pref, text: e.target.value })
            notify('')
          }}
        />
      </label>
      <button
        type="button"
        className="primary"
        onClick={() => {
          try {
            localStorage.setItem(ns + '.prompt', pref.text.trim())
            localStorage.setItem(ns + '.auto', String(pref.auto))
            notify(t('saved'))
          } catch {
            notify(t('error'))
          }
        }}
      >
        {t('save')}
      </button>{' '}
      <span role="status">{message}</span>
    </div>
  )
}
function Strip({
  ctx,
  t,
  useProjection,
  useSession,
  useInput,
  inputActions,
}: Props & { ctx: Client }) {
  const view = useProjection('sessionRelay')
  const input = useInput((v) => v),
    running = useSession((s) => s.running)
  const dialog = useRef<HTMLDialogElement>(null),
    was = useRef(view?.target)
  const [preset, choose] = useState(''),
    [draft, edit] = useState(''),
    [error, notify] = useState(false)
  const target = view?.target
  const jump = React.useCallback(
    (id: string) => {
      const ui = ctx.get('uiWorkspace')
      if (!ui) {
        notify(true)
        return
      }
      try {
        ui.openSession(id)
        notify(false)
      } catch {
        notify(true)
      }
    },
    [ctx],
  )
  useEffect(() => {
    const last = was.current
    was.current = target
    if (!target || last !== null || !view?.autoOpen || !preferences().auto) return
    let stopped = false
    const timer = setTimeout(async () => {
      try {
        await ctx.get('sessions')?.refresh()
      } catch {}
      if (!stopped) jump(target)
    }, 350)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [target, view?.autoOpen, jump])
  if (!view) return null
  const { turn, step, level, pending, failed } = view
  const pct = view.known ? Math.round(view.ratio * 100) + '%' : '—'
  const canRequest =
    !running &&
    !pending &&
    input.phase === 'plain' &&
    !input.draft &&
    !input.occurrences.length &&
    !input.attachmentIds.length
  const status = target ? 'done' : pending ? 'pending' : failed ? 'failed' : level
  const color = target
    ? '#168679'
    : failed || level === 'urgent'
      ? '#da5744'
      : level === 'recommended'
        ? '#ce8a19'
        : level === 'watch'
          ? '#5284db'
          : '#239477'
  function prepare() {
    if (!view) return
    edit(
      (preferences().text || view.prompt || t('default'))
        .replaceAll('{turn}', String(turn))
        .replaceAll('{step}', String(step))
        .replaceAll('{pct}', pct)
        .replaceAll('{level}', t(level)),
    )
    dialog.current?.showModal()
  }
  function send(submit: boolean) {
    const selected = view?.presets.find((p) => p.id === preset && !p.broken)
    const text =
      draft.trim() +
      (selected ? '\n\nsession_handoff agentPreset = ' + JSON.stringify(selected.id) : '')
    if (
      !canRequest ||
      !text ||
      /^[!/]/.test(text) ||
      !inputActions.insertText(text, { start: 0, end: 0, draftRev: input.draftRev })
    )
      return
    if (submit) inputActions.submit()
    dialog.current?.close()
  }
  return (
    <div className="sr">
      <style>{css}</style>
      <button className="strip" type="button" onClick={() => (target ? jump(target) : prepare())}>
        <i style={{ background: color }} />
        {t('name')} · {target ? t('open') : t(status)}
        {!target && ' · ' + t('context') + ' ' + pct}
      </button>
      {error && <span role="alert">{t('missing')}</span>}
      <dialog ref={dialog} aria-label={t('name')}>
        <div className="row">
          <strong>
            {t('name')} · {t(status)}
          </strong>
          <button type="button" onClick={() => dialog.current?.close()}>
            {t('close')}
          </button>
        </div>
        <div className="metrics">
          {(['context', 'turn', 'step'] as const).map((key, i) => (
            <div key={key}>
              <span>{t(key)}</span>
              <b>{[pct, turn, step][i]}</b>
            </div>
          ))}
        </div>
        <small>
          {t('limit')} · {Math.round(view.contextSoft * 100)}% / {t('turn')} {view.turnsSoft} /{' '}
          {t('step')} {view.stepsSoft}
        </small>
        <p>{failed ? t('warning') : t('hint')}</p>
        {target ? (
          <button type="button" onClick={() => jump(target)}>
            {t('open')}
          </button>
        ) : (
          <>
            <label>
              {t('preset')}
              <select value={preset} onChange={(e) => choose(e.target.value)}>
                <option value="">{t('inherit')}</option>
                {view.presets.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.broken}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('prompt')}
              <textarea
                rows={4}
                value={draft}
                maxLength={4000}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            {!canRequest && <p role="status">{t('busy')}</p>}
            <div className="row">
              {([false, true] as const).map((submit) => (
                <button
                  type="button"
                  key={String(submit)}
                  disabled={!canRequest || !draft.trim() || /^[!/]/.test(draft.trim())}
                  className={submit ? 'primary' : ''}
                  onClick={() => send(submit)}
                >
                  {t(submit ? 'request' : 'fill')}
                </button>
              ))}
            </div>
          </>
        )}
      </dialog>
    </div>
  )
}
const css = `
.sr{color:inherit;line-height:1.55;font-size:14px}
.sr dialog{position:fixed;inset:0;margin:auto;border:0;background:Canvas;color:CanvasText;box-sizing:border-box;width:min(480px,92vw);max-height:85dvh;overflow:auto;padding:22px;border-radius:18px;box-shadow:0 16px 56px #0003}
.sr dialog::backdrop{background:#10243655}
.sr p,.sr small{opacity:.76}
.sr button,.sr select,.sr textarea{font:inherit;background:transparent;color:inherit;border:1px solid color-mix(in srgb,currentColor 19%,transparent);border-radius:9px;padding:7px 12px}
.sr select,.sr textarea{display:block;width:100%;box-sizing:border-box;margin-top:5px;resize:vertical}
.sr option{background:Canvas;color:CanvasText}
.sr label{display:block;margin:14px 0}
.sr button{cursor:pointer}
.sr button:hover,.sr .metrics{background:color-mix(in srgb,currentColor 5%,transparent)}
.sr button.strip{border:0;display:flex;gap:7px;align-items:center;font-size:12px;padding:4px 8px;white-space:normal}
.sr i{display:inline-block;width:7px;height:7px;border-radius:50%}
.sr .row,.sr .metrics{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.sr .metrics{padding:12px 18px;margin:16px 0 6px;border-radius:12px}
.sr .metrics span{font-size:12px;opacity:.8}
.sr b{display:block;font-size:20px}
.sr button.primary{background:#205add;color:white}
.sr button:disabled{opacity:.5;cursor:default}
`
