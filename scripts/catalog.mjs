import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
export const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
export const { scope } = json('repo.json')
export function valid(slug) {
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
    slug.startsWith('dsh-') ||
    slug.length > 48 ||
    !/^[a-z0-9][a-z0-9-]{0,63}$/.test(scope)
  )
    throw Error('Invalid slug or npm scope')
  return '@' + scope + '/dsh-' + slug
}
export function plugins() {
  return readdirSync('plugins')
    .sort()
    .map((dir) => {
      const path = 'plugins/' + dir,
        pkg = json(path + '/package.json')
      if (pkg.name !== valid(dir.slice(4)) || !dir.startsWith('dsh-')) throw Error(dir)
      return { path, pkg }
    })
}
export function sync(check = false) {
  for (const lang of ['en', 'zh']) {
    const file = lang === 'en' ? 'README.md' : 'README.zh-CN.md',
      old = readFileSync(file, 'utf8')
    const rows = plugins()
      .map(
        ({ path, pkg }) =>
          '| [' +
          pkg.name +
          '](' +
          path +
          '/' +
          file +
          ') | ' +
          json(path + '/locale/' + lang + '.json').meta.description +
          ' | ' +
          pkg.version +
          ' | ' +
          pkg.engines.dsh.replaceAll(' || ', ' / ') +
          ' | ' +
          (lang === 'zh' ? '实验中' : 'Experimental') +
          ' | ' +
          path +
          ' |',
      )
      .join('\n')
    const output = old.replace(
      /(<!-- plugins -->\n[^\n]+\n[^\n]+\n)[\s\S]*?<!-- end -->/,
      '$1' + rows + '\n<!-- end -->',
    )
    if (!output.includes(rows) || (check && old !== output))
      throw Error('Run pnpm catalog for ' + file)
    if (!check) writeFileSync(file, output)
  }
}
if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  sync(process.argv.includes('--check'))
