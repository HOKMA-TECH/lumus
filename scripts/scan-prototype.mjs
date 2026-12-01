import fs from 'node:fs'
const s = fs.readFileSync(new URL('../apps/web/prototype.js', import.meta.url), 'utf8')
const markers = ['let page', 'var page', 'page=', 'save=', 'remote=', 'source=', 'items=', 'seq=', 'tab=']
for (const key of markers) {
  const i = s.indexOf(key)
  console.log('---', key, i)
  if (i >= 0) {
    const slice = s.slice(Math.max(0, i - 40), i + 120)
    console.log(slice.replace(/data:[^,]{30,}/g, '[data]'))
  }
}
const fn = s.indexOf('function safe')
console.log('safeAt', fn, 'len', s.length)
console.log(s.slice(fn, fn + 900).replace(/data:[^"']{30,}/g, '[data]'))
