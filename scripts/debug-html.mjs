import fs from 'node:fs'
const html = fs.readFileSync(new URL('../Lumus.html', import.meta.url), 'utf8')
const proto = fs.readFileSync(new URL('../apps/web/prototype.js', import.meta.url), 'utf8')
for (const [name, text] of [['html', html], ['proto', proto]]) {
  console.log(name, {
    posters: text.indexOf('posters='),
    namesComma: text.indexOf(',names='),
    names: text.indexOf('names='),
    page: text.indexOf(';let page=')
  })
}
