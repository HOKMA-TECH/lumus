import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const html = fs.readFileSync(path.join(root, 'Lumus.html'), 'utf8')
const style = html.match(/<style>([\s\S]*?)<\/style>/)
if (!style) throw new Error('CSS ausente')
const outDir = path.join(root, 'apps', 'web')
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'prototype.css'), style[1])

const after = html.slice(html.indexOf('</style>') + 8)
const scriptAt = after.indexOf('<script>')
const markup = after.slice(0, scriptAt)
const script = after.slice(scriptAt).replace(/^<script>/, '').replace(/<\/script>\s*<\/html>\s*$/i, '').replace(/<\/script>\s*$/i, '')
fs.writeFileSync(path.join(outDir, 'prototype.js'), script)

const markupSafe = markup.replace(/src="data:[^"]+"/g, 'src="[embedded]"')
fs.writeFileSync(path.join(outDir, 'prototype-markup.html'), markupSafe)

const names = script.match(/names=\[([\s\S]*?)\]/)
const nameList = names ? [...names[1].matchAll(/'([^']*)'/g)].map((m) => m[1]) : []
fs.writeFileSync(path.join(outDir, 'prototype-names.json'), JSON.stringify(nameList, null, 2))
console.log(JSON.stringify({
  styleBytes: style[1].length,
  markupBytes: markup.length,
  scriptBytes: script.length,
  names: nameList.length,
  markupPreview: markupSafe.slice(0, 2500)
}, null, 2))
