import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const html = fs.readFileSync(path.join(root, 'Lumus.html'), 'utf8')
const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1]
if (!style) throw new Error('CSS do protótipo ausente')
const after = html.slice(html.indexOf('</style>') + 8)
const markup = after.slice(0, after.indexOf('<script>'))
const script = after.slice(after.indexOf('<script>') + 8)
const postersAt = script.indexOf('posters=')
const namesAt = script.indexOf('names=', postersAt + 8)
const pageAt = script.indexOf(';let page=', namesAt)
if (postersAt < 0 || namesAt < 0 || pageAt < 0) throw new Error('Dados de demonstração ausentes no protótipo')
const postersRaw = script.slice(postersAt + 'posters='.length, namesAt).replace(/,\s*$/, '')
const namesRaw = script.slice(namesAt + 'names='.length, pageAt)
const posters = JSON.parse(postersRaw)
const names = JSON.parse(namesRaw.replaceAll("'", '"'))
const web = path.join(root, 'apps', 'web')
fs.mkdirSync(web, { recursive: true })
fs.writeFileSync(path.join(web, 'styles.css'), style)
fs.copyFileSync(path.join(root, 'packages', 'protocol', 'src', 'index.js'), path.join(web, 'protocol.js'))
fs.writeFileSync(path.join(web, 'demo-data.js'), `globalThis.LUMUS_DEMO=${JSON.stringify({ names, posters })};\n`)
const page = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lumus · Central de mídia</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="a11y.css">${markup}<script src="demo-data.js"></script><script type="module" src="app.js"></script></html>\n`
fs.writeFileSync(path.join(web, 'index.html'), page)
console.log(`web atualizado: ${names.length} títulos de demonstração, css ${style.length} bytes`)
