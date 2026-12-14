import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { prompts, safe, sensitive } from './prompts'

const id = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .refine((s) => !sensitive(s) && !/[\s\p{Cc}]/u.test(s))
export const route = z.strictObject({ provider: id, model: id })
export const configSchema = z.strictObject({
  timeoutMs: z.number().int().min(100).max(60000).default(20000),
  maxTokens: z.number().int().min(64).max(2048).default(800),
  retries: z.number().int().min(0).max(1).default(0),
  route: route.optional(),
  reasoningEffort: id.optional(),
  rules: safe(600).default(''),
})
export type Config = z.infer<typeof configSchema>
type Chunk = { type: string; block?: { type: string; text?: string }; reason?: { kind: string } }
export type Llm = {
  prepareCall(
    opts: object,
    signal: AbortSignal,
  ): Promise<{ config: object; stream(opts: object): AsyncIterable<Chunk> }>
}
export async function generate(
  llm: Llm,
  sessionId: string,
  selected: z.infer<typeof route>,
  config: Config,
  job: 'review' | 'optimize' | 'check',
  payload: object,
  parent: AbortSignal,
) {
  const timer = AbortSignal.timeout(config.timeoutMs),
    signal = AbortSignal.any([parent, timer])
  const text = JSON.stringify(payload)
  if (sensitive(text) || text.length > 20000) throw Error('Private or oversized input')
  const system = [
    prompts.system,
    job === 'check' ? prompts.check : [prompts[job], prompts.format, prompts.memory].join(' '),
    config.rules,
  ].join('\n')
  const messages = [
    {
      id: randomUUID(),
      role: 'user',
      source: { kind: 'dsh-prompt-supervisor' },
      content: [{ type: 'text', text }],
    },
  ]
  const attempt = async () => {
    signal.throwIfAborted()
    const call = await llm.prepareCall(
      {
        ...selected,
        maxTokens: config.maxTokens,
        ...(config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}),
      },
      signal,
    )
    signal.throwIfAborted()
    let output = '',
      done = false
    for await (const chunk of call.stream({
      ...call.config,
      messages,
      system,
      sessionId,
      purpose: 'prompt-supervisor',
      signal,
    })) {
      signal.throwIfAborted()
      if (chunk.type === 'block-end' && chunk.block?.type === 'text') output += chunk.block.text
      if (
        output.length > 6000 ||
        chunk.type.startsWith('tool-') ||
        chunk.block?.type === 'tool-call'
      )
        throw Error('Invalid stream')
      if (chunk.type === 'finish') done = chunk.reason?.kind === 'stop'
    }
    if (!done) throw Error('Incomplete')
    return output
  }
  const interrupted = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(Error('Stopped')), { once: true }),
  )
  for (let i = 0; ; i++)
    try {
      return await Promise.race([attempt(), interrupted])
    } catch (e) {
      if (signal.aborted || i >= config.retries) throw e
    }
}
