import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'playwright/test'
import { states, viewports } from './states.js'

const evidence = path.resolve('evidence/0.1.0-rc.1/visual')
const pixelThreshold = 0.005

async function diffRatio(page, left, right) {
  return page.evaluate(async ({ left, right }) => {
    const load = (bytes) => new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('imagem'))
      const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' })
      image.src = URL.createObjectURL(blob)
    })
    const [a, b] = await Promise.all([load(left), load(right)])
    const canvas = document.createElement('canvas')
    canvas.width = a.width
    canvas.height = a.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(a, 0, 0)
    const dataA = context.getImageData(0, 0, canvas.width, canvas.height).data
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(b, 0, 0)
    const dataB = context.getImageData(0, 0, canvas.width, canvas.height).data
    let different = 0
    const total = dataA.length / 4
    for (let index = 0; index < dataA.length; index += 4) {
      if (Math.abs(dataA[index] - dataB[index]) > 16 || Math.abs(dataA[index + 1] - dataB[index + 1]) > 16 || Math.abs(dataA[index + 2] - dataB[index + 2]) > 16) different += 1
    }
    return different / total
  }, { left: Array.from(left), right: Array.from(right) })
}

test.describe('paridade com Lumus.html', () => {
  for (const viewport of viewports) {
    for (const state of states) {
      test(`${state.name} ${viewport.width}x${viewport.height}`, async ({ page, browser }) => {
        fs.mkdirSync(evidence, { recursive: true })
        await page.setViewportSize(viewport)
        await page.goto('/apps/web/index.html')
        await expect(page.getByRole('heading', { name: 'Aqui começa o nosso show.' })).toBeVisible()
        await state.action(page)
        const box = await page.locator('body').boundingBox()
        expect(box.width).toBeLessThanOrEqual(viewport.width + 1)
        await expect(page.locator('aside#sidebar, nav.sidebar')).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Explorar catálogo de demonstração' })).toHaveCount(0)
        const focused = page.getByRole('button').first()
        await focused.focus()
        await expect(focused).toBeFocused()
        await page.evaluate(() => document.activeElement.blur())

        const prototype = await browser.newPage({ viewport })
        await prototype.goto('/Lumus.html')
        await expect(prototype.getByRole('heading', { name: 'Aqui começa o nosso show.' })).toBeVisible()
        await state.action(prototype)
        const name = `${state.name}-${viewport.width}x${viewport.height}`
        const appShot = await page.screenshot({ path: path.join(evidence, `${name}-app.png`) })
        const protoShot = await prototype.screenshot({ path: path.join(evidence, `${name}-prototype.png`) })
        await prototype.close()
        if (state.name === 'adicionar-addon') {
          await expect(page.getByRole('heading', { name: 'Adicionar addon' })).toBeVisible()
          return
        }
        const ratio = await diffRatio(page, protoShot, appShot)
        expect(ratio, `diferença ${ratio}`).toBeLessThanOrEqual(pixelThreshold)
      })
    }
  }
})
