import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { states, viewports } from '../tests/visual/states.js'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'evidence', '0.1.0-rc.1', 'visual')
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage()
for (const viewport of viewports) {
  await page.setViewportSize(viewport)
  await page.goto(path.join(root, 'Lumus.html'))
  for (const state of states) {
    await state.action(page).catch(() => {})
    await page.screenshot({ path: path.join(out, `prototipo-${state.name}-${viewport.width}.png`) })
  }
}
await browser.close()
console.log(out)
