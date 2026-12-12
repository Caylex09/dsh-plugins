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
    !/^\s*[/!]/.test(value)
  )
}
export const autoAllowed = (addition: string, draft = '') =>
  !/不要|不能|禁止|不许|不必|无需|不得|直接|仅|只|do not|don't|without|never|only|no\b/i.test(
    draft,
  ) &&
  !draft.includes(addition) &&
  ['如有实质性歧义，请先向我确认。', 'Ask me first if there is material ambiguity.'].includes(
    addition,
  )
