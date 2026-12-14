import React, { useRef } from 'react'

// DSH 0.2.2-rc.5 and 0.3.0-rc.2 InputBar and ComposerContentEditable. The host wraps the
// active conversation and the new-session hero in the same React frame.
// No document listeners, DOM changes or replacement of DSH methods.
export type Gate = React.RefObject<null | (() => boolean)>
export function createFrame(t: (key: string) => string) {
  const isSend = (button: Element | null) =>
    button !== null &&
    ['input.send', 'input.send.queue', 'input.send.steer'].some(
      (key) => button.getAttribute('aria-label') === t(key),
    )
  const Scope = React.createContext<Gate | null>(null)
  function Frame({ children }: { children: React.ReactNode }) {
    const gate = useRef<null | (() => boolean)>(null)
    const composing = useRef(0)
    function capture(e: React.KeyboardEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) {
      if (
        e.defaultPrevented ||
        !(e.target instanceof Element) ||
        e.target.closest('[data-ps-frame]') !== e.currentTarget
      )
        return
      const card = e.target.closest('[data-composer-card]')
      if (!card || card.querySelector('[data-composer-quote]')) return
      if ('key' in e) {
        if (
          e.key !== 'Enter' ||
          e.shiftKey ||
          e.altKey ||
          (e.ctrlKey && e.metaKey) ||
          e.getModifierState('AltGraph') ||
          e.repeat ||
          e.nativeEvent.isComposing ||
          e.keyCode === 229 ||
          Date.now() < composing.current ||
          !e.target.closest('[data-composer-input][contenteditable=true]') ||
          card.querySelector('[role=listbox]') ||
          !Array.from(card.querySelectorAll('button[aria-busy="false"]:enabled')).some(isSend)
        )
          return
      } else if (!isSend(e.target.closest('button[aria-busy="false"]:enabled'))) return
      if (gate.current?.()) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    return (
      <Scope.Provider value={gate}>
        <div
          data-ps-frame=""
          style={{ display: 'contents' }}
          onClickCapture={capture}
          onKeyDownCapture={capture}
          onCompositionStartCapture={() => {
            composing.current = Infinity
          }}
          onCompositionEndCapture={() => {
            composing.current = Date.now() + 10
          }}
        >
          {children}
        </div>
      </Scope.Provider>
    )
  }
  return { Frame, Scope }
}
