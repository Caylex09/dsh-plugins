import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plugins, scope, valid } from './catalog.mjs'

test('valid names and unique packages', () => {
  for (const value of ['-', '../x', 'X', 'a--b', 'dsh-x', 'x/y', '@x', ''])
    assert.throws(() => valid(value))
  assert.equal(valid('hello-world'), '@' + scope + '/dsh-hello-world')
  assert.ok(plugins().length)
})
