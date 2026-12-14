import { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
export const inject = ['agents', 'llm', 'workspaceRegistry', 'sessionTitle']
class Local extends LlmAdapter {
  async listModels(provider) {
    return [{ provider, id: 'synthetic', name: 'Synthetic' }]
  }
  async *stream(options) {
    const draft =
      options.purpose === 'prompt-supervisor'
        ? JSON.parse(options.messages[0].content[0].text).draft
        : undefined
    if (draft === 'Wait for an edit') await new Promise((resolve) => setTimeout(resolve, 650))
    // Context providers may insert extra messages or text blocks around the user's draft.
    const submitted = options.messages
      .filter((m) => m.role === 'user')
      .flatMap((m) => m.content)
      .findLast(
        (block) =>
          block.type === 'text' &&
          (block.text === 'Clear request' || block.text.startsWith('优化登录页布局')),
      )?.text
    const text =
      options.purpose === 'prompt-supervisor'
        ? JSON.stringify(
            options.system.includes('completed turn')
              ? { status: 'unverified', reason: 'No evidence', next: 'Check tests' }
              : draft === 'Invalid response'
                ? { decision: 'pass', send: true }
                : draft === 'Clear request' || draft === 'Wait for an edit'
                  ? { decision: 'pass', reason: 'Looks clear' }
                  : draft === '优化登录页，禁止修改后端' &&
                      options.system.includes('Optimize the original')
                    ? {
                        decision: 'suggest',
                        reason: '明确界面调整范围，保留后端限制。',
                        rewrite:
                          '优化登录页布局和视觉层次，让用户更容易找到并完成登录。禁止修改后端。',
                      }
                    : {
                        decision: 'suggest',
                        reason: 'Resolve ambiguity',
                        addition: 'Ask me first if there is material ambiguity.',
                      },
          )
        : submitted === 'Clear request'
          ? 'Received unmodified request'
          : submitted?.includes('优化登录页布局')
            ? 'Received optimized request'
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
    const { agent } = await ctx.agents.create({ sessionId: id, meta: { cwd: process.cwd() } })
    agent.session.append(
      'user/message',
      createUserMessage({
        content: [{ type: 'text', text: 'Synthetic task' }],
        source: { kind: 'user' },
      }),
      { surfaceOp: 'append' },
    )
  }
}
