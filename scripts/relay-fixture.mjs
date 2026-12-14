import { appendFileSync } from 'node:fs'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
export const inject = ['agents', 'goals', 'llm', 'workspaceRegistry']
const log = (data) => appendFileSync('relay-events.jsonl', JSON.stringify(data) + '\n')
class Model extends LlmAdapter {
  constructor(ctx) {
    super()
    this.host = ctx
  }
  async listModels(provider) {
    return [{ provider, id: 'synthetic', name: 'Synthetic', contextWindow: 32000 }]
  }
  async resolveModel(provider, id) {
    return { provider, id, name: 'Synthetic', context: { contextWindow: 32000 } }
  }
  async *stream(options) {
    const ctx = this.host
    const agent =
      options.purpose === 'session-title' ? undefined : ctx.agents.get(options.sessionId)
    const first = agent?.session.snapshotEvents().find((e) => e.type === 'user/message')?.data
      .content[0]?.text
    let text = 'Ready for relay'
    if (
      agent &&
      first === 'test relay' &&
      !this.source &&
      JSON.stringify(options.messages).includes(
        '请在当前测试跑完后调用 session_handoff，保留失败用例和复现命令。',
      )
    ) {
      this.source = agent.id
      ctx.goals.create(agent, { objective: 'test only', maxGoalRounds: 2 })
      const block = {
        type: 'tool-call',
        id: 'relay-call',
        name: 'session_handoff',
        arguments: JSON.stringify({
          summary: 'Fixture',
          remaining: ['Verify goal'],
          nextPrompt: 'Verify goal status',
        }),
      }
      log({ kind: 'call', id: agent.id })
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'block-end', index: 0, block }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }
    if (agent && this.source && agent.id !== this.source) {
      text = 'New session running'
      const goal = ctx.goals.get(agent)
      log({ kind: 'target', id: agent.id, goal: goal?.phase })
      if (goal?.phase === 'active') ctx.goals.pause(agent, { id: goal.id, revision: goal.revision })
    }
    if (agent)
      yield {
        type: 'usage',
        usage: { inputTokens: 5900, cacheReadTokens: 0, outputTokens: 21, totalTokens: 5921 },
      }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
export async function apply(ctx) {
  await ctx.workspaceRegistry.create(process.cwd())
  ctx.llm.registerAdapter(['relay-fixture'], new Model(ctx))
  ctx.on('agent/status', ({ agent, status }) => {
    if (status !== 'idle') return
    const events = agent.session.snapshotEvents()
    log({
      kind: 'idle',
      id: agent.id,
      goal: ctx.goals.get(agent)?.phase,
      turns: events.filter((e) => e.type === 'turn/start').length,
      inputs: events.filter((e) => e.type === 'user/message' && e.data.source?.kind === 'user')
        .length,
      rounds: events.filter((e) => e.type === 'user/message' && e.data.source?.kind === 'goal')
        .length,
      tools: events
        .filter((e) => e.type === 'tool/result')
        .map((e) => ({
          failed: e.data.message?.isError,
          meta: e.data.meta,
          error: e.data.message?.isError
            ? e.data.message.content[0]?.text?.slice(0, 260)
            : undefined,
        })),
    })
  })
}
