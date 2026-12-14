export type Input = {
  draft: string
  draftRev: number
  phase: string
  occurrences: readonly unknown[]
  attachmentIds: readonly string[]
}
export function plain(i: Input) {
  return (
    i.phase === 'plain' &&
    !i.occurrences.length &&
    !i.attachmentIds.length &&
    i.draft.trim().length > 0 &&
    i.draft.length <= 8000 &&
    !/^\s*[/!]/.test(i.draft)
  )
}
export function writable(prev: Input, next: Input, value: string) {
  return (
    plain(next) &&
    prev.draftRev === next.draftRev &&
    prev.draft === next.draft &&
    !!value.trim() &&
    value.length <= 8000 &&
    !/^\s*[/!]/.test(value)
  )
}
// Only the unchanged original may pass the review gate without a second user action.
export function mayPass(mode: string, r: { decision: string; proposal: string }, draft: string) {
  return mode === 'auto' && r.decision === 'pass' && r.proposal === draft
}
