import { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
export const inject = ['sessions', 'llm', 'workspaceRegistry', 'sessionTitle']
class Local extends LlmAdapter {
  async listModels(provider) {
    return [{ provider, id: 'synthetic', name: 'Synthetic' }]
  }
  async *stream(options) {
    const text =
      options.purpose === 'prompt-supervisor'
        ? JSON.stringify(
            options.system.includes('completed turn')
              ? { status: 'unverified', reason: 'No evidence', next: 'Check tests' }
              : {
                  decision: 'suggest',
                  reason: 'Resolve ambiguity',
                  addition: 'Ask me first if there is material ambiguity.',
                },
          )
        : 'Synthetic answer'
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
export async function apply(ctx) {
  await ctx.workspaceRegistry.create(process.cwd())
  ctx.llm.registerAdapter(['supervisor-fixture'], new Local())
  for (const id of ['supervisor-a', 'supervisor-b']) {
    const s = ctx.sessions.create(id, { meta: { cwd: process.cwd() } })

    s.append(
      'user/message',
      createUserMessage({
        content: [{ type: 'text', text: 'Synthetic task' }],
        source: { kind: 'user' },
      }),
      { surfaceOp: 'append' },
    )
  }
}
