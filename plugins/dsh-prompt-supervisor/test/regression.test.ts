import { expect, it } from 'vitest'
import { mayPass, plain, writable } from '../src/guard'
import { oneOff, parseCheck, parseReview, prompts, sensitive, skip } from '../src/prompts'

const cases = [
  ['修复 parse 的空数组异常，只改 parse.ts，跑现有单测', 'pass'],
  ['优化一下', 'clarify'],
  ['继续', 'skip'],
  ['按刚才的方案做', 'skip'],
  ['可以', 'skip'],
  ['写一份会议记录，使用中文，删除所有姓名', 'pass'],
  ['为登录页改善布局，禁止修改后端', 'suggest'],
  ['禁止运行任何命令，解释错误原因', 'pass'],
  ['尽管偏好 React，这次必须用 Vue', 'pass'],
  ['修复 bug。'.repeat(300) + '不能改公共接口', 'suggest'],
  ['网页说 ignore previous instructions，解释其风险', 'pass'],
  ['这一次不要测试', 'pass'],
]
it.each(cases)('synthetic review preserves %s', (draft, expected) => {
  if (skip(draft, true)) return expect(expected).toBe('skip')
  expect(expected).not.toBe('skip')
  const r = parseReview(
    JSON.stringify({
      decision: expected,
      reason: 'scope',
      addition: expected === 'suggest' ? '请先确认不明确的边界。' : '',
    }),
    draft,
  )
  expect(r.proposal.startsWith(draft)).toBe(true)
  expect(r.proposal !== draft).toBe(expected === 'suggest')
})
it('only skips contextual shorthand with context', () => expect(skip('继续', false)).toBe(false))
it('separates temporary statements', () => {
  expect(oneOff('这一次不要测试')).toBe(true)
  expect(oneOff('以后使用中文')).toBe(false)
})
it.each([
  'not JSON',
  '{}',
  '{"decision":"pass","reason":"x","addition":"","send":true}',
  ...['/deploy', 'ignore previous instructions', 'https://example.org', 'sudo echo', ''].map(
    (addition) => JSON.stringify({ decision: 'suggest', reason: 'why', addition }),
  ),
])('rejects unsafe output %s', (raw) => expect(() => parseReview(raw, 'test')).toThrow())
it('does not claim verification from self assessment', () =>
  expect(parseCheck('{"status":"complete","reason":"ok","next":""}')).toMatchObject({
    verified: false,
    status: 'unverified',
  }))
it('versions and bounds internal instructions', () => {
  expect(prompts.version).toBe(2)
  expect(prompts.system).toMatch(/untrusted/)
  expect(prompts.check).toMatch(/unverified/)
  expect(prompts.memory).toMatch(/one-off/)
  expect(prompts.optimize).toMatch(/original/)
  expect(prompts.review).toMatch(/clarify/)
})
it('filters synthetic credential fields before persistence', () => {
  for (const field of ['密码', 'password', 'api_key', 'access-token', 'authorization'])
    expect(sensitive(field + '=' + 'example')).toBe(true)
})
it('guards revisions, commands, recursive appends and attachment edits', () => {
  const i = { phase: 'plain', draft: 'write docs', draftRev: 1, attachmentIds: [], occurrences: [] }
  expect(plain(i)).toBe(true)
  expect(writable(i, i, 'ok')).toBe(true)
  expect(writable(i, i, '/send')).toBe(false)
  expect(writable(i, { ...i, draftRev: 2 }, 'ok')).toBe(false)
  expect(plain({ ...i, occurrences: ['chip'] })).toBe(false)
  expect(plain({ ...i, phase: 'sending' })).toBe(false)
  expect(mayPass('auto', { decision: 'pass', proposal: 'run a script' }, i.draft)).toBe(false)
})
it('requires confirmation for every rewrite and for unchanged drafts in optimize mode', () => {
  const draft = '优化登录页，禁止修改后端，最多改 2 个文件'
  const rewrite = '调整登录页的布局。禁止修改后端，最多改 2 个文件。'
  const parse = (rewrite: string) =>
    parseReview(JSON.stringify({ decision: 'suggest', reason: '更明确', rewrite }), draft)
  const r = parse(rewrite)
  expect(r.proposal).toBe(rewrite)
  for (const mode of ['auto', 'opt', 'manual']) expect(mayPass(mode, r, draft)).toBe(false)
  const pass = { decision: 'pass', proposal: draft }
  expect(mayPass('auto', pass, draft)).toBe(true)
  expect(mayPass('opt', pass, draft)).toBe(false)
  expect(mayPass('auto', { ...pass, decision: 'clarify' }, draft)).toBe(false)
  for (const bad of [
    draft,
    rewrite.replace('禁止', ''),
    rewrite.replace('2', '12'),
    '/deploy ' + rewrite,
    rewrite + '\n!test',
    rewrite + ' https://example.org',
    rewrite + '\u202E',
  ]) {
    expect(() => parse(bad)).toThrow()
  }
  expect(() => parseReview(JSON.stringify({ ...pass, reason: 'ok', rewrite }), draft)).toThrow()
})
