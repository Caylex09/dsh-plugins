import en from '../locale/en.json'
import zh from '../locale/zh.json'
export const inject = ['commands']
type Host = {
  commands: {
    register(command: {
      name: string
      description: string
      recordInput: false
      handler: () => { kind: 'success'; text: string }
    }): void
  }
}
export function apply(ctx: Host, config: { language?: string } = {}) {
  const locale = config.language === 'zh' ? zh : en
  ctx.commands.register({
    name: 'dsh-__slug__',
    description: locale.meta.description,
    recordInput: false,
    handler: () => ({ kind: 'success', text: locale.greeting }),
  })
}
