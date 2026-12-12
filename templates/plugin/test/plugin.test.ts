import { expect, it } from 'vitest'
import { apply } from '../src'

it('registers a localized command', () => {
  let message = ''
  apply(
    {
      commands: {
        register(c) {
          message = c.handler().text
        },
      },
    },
    { language: 'zh' },
  )
  expect(message).toBe('你好')
})
