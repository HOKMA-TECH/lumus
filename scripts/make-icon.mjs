import fs from 'node:fs'
import path from 'node:path'

const sizes = [16, 24, 32, 48, 256]

function rgba(size) {
  const data = Buffer.alloc(size * size * 4)
  const cx = (size - 1) / 2
  const radius = size * 0.38
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4
      const dx = x - cx
      const dy = y - cx
      const inside = dx * dx + dy * dy <= radius * radius
      data[offset] = inside ? 215 : 12
      data[offset + 1] = inside ? 228 : 16
      data[offset + 2] = inside ? 255 : 22
      data[offset + 3] = 255
    }
  }
  return data
}

function dib(size, pixels) {
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8)
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  const xor = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const src = ((size - 1 - y) * size + x) * 4
      const dst = (y * size + x) * 4
      xor[dst] = pixels[src + 2]
      xor[dst + 1] = pixels[src + 1]
      xor[dst + 2] = pixels[src]
      xor[dst + 3] = pixels[src + 3]
    }
  }
  const row = Math.ceil(size / 32) * 4
  return Buffer.concat([header, xor, Buffer.alloc(row * size)])
}

const images = sizes.map((size) => dib(size, rgba(size)))
const header = Buffer.alloc(6 + images.length * 16)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = header.length
images.forEach((image, index) => {
  const entry = 6 + index * 16
  const size = sizes[index] >= 256 ? 0 : sizes[index]
  header.writeUInt8(size, entry)
  header.writeUInt8(size, entry + 1)
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(image.length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += image.length
})
const target = path.join(import.meta.dirname, '..', 'apps', 'desktop', 'assets', 'lumus.ico')
fs.mkdirSync(path.dirname(target), { recursive: true })
fs.writeFileSync(target, Buffer.concat([header, ...images]))
console.log(target)
