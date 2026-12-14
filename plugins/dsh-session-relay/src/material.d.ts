// Interface to the MIT-licensed formatting and pressure helpers in material.js.
export type Config = {
  language: 'zh' | 'en'
  handoffDir: string
  handoffPrompt: string
  autoOpenNewSession: boolean
  transferGoal: boolean
  transcript: boolean
  subagents: 'off' | 'keep' | 'interrupt'
  contextSoft: number
  stepsSoft: number
  turnsSoft: number
}
export type Report = { error?: string; interruptFailed: number; running: number }
export type Preset = { id: string; name: string; broken: boolean }
export function normalizeConfig(value: unknown): Config
export function assess(state: object, config: Config): { ratio: number; level: string }
export function pressureText(state: object, a: ReturnType<typeof assess>, config: Config): string
export function policyText(config: Config): string
export function listAgentPresets(ctx: object): Promise<Preset[]>
export function workspaceFor(ctx: object, cwd: string): { id: string; path: string } | undefined
export function collectSubagents(
  ctx: object,
  session: object,
  config: Config,
  agent: object,
  signal: AbortSignal,
): Promise<Report>
export function subagentCounters(
  report: Report | undefined,
  config: Config,
): { total: number; interrupted: number; takeover: number }
export function buildHandoffMarkdown(options: object): string
export function buildTranscriptMarkdown(options: object): string
export function buildContinuationPrompt(options: object): string
