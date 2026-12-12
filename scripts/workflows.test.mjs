import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

const file = (path) => (existsSync(path) ? parse(readFileSync(path, 'utf8')) : null)
test('only approved publish job can request an identity token', {
  skip: !existsSync('.github/workflows'),
}, () => {
  for (const name of ['ci', 'version-pr', 'compatibility', 'publish']) {
    const flow = file('.github/workflows/' + name + '.yml')
    assert.ok(flow.jobs)
    assert.ok(!flow.permissions['id-token'])
    for (const [id, job] of Object.entries(flow.jobs)) {
      if (job.permissions?.['id-token']) {
        assert.equal(name, 'publish')
        assert.equal(id, 'publish')
        assert.equal(job.environment, 'npm-production')
        assert.equal(job.needs, 'verify')
        assert.deepEqual(Object.keys(flow.on), ['workflow_dispatch'])
        assert.match(flow.jobs.verify.if, /refs\/heads\/main/)
      }
    }
  }
  assert.ok(file('.github/dependabot.yml').updates.length)
})
test('release command rejects incomplete local requests', () => {
  const result = spawnSync(process.execPath, ['scripts/release.mjs'], {
    env: { ...process.env, RELEASE_PACKAGE: 'unknown' },
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Set RELEASE_PACKAGE/)
})
