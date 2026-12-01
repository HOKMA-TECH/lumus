import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { argon2id } from 'hash-wasm'

export const PRODUCTION_ARGON = { memorySize: 19456, iterations: 2, parallelism: 1 }

export function opaqueToken() {
  return randomBytes(32).toString('base64url')
}

export function hashSecret(value) {
  return createHash('sha256').update(value).digest('hex')
}

export async function hashPassword(password, params = PRODUCTION_ARGON) {
  const salt = randomBytes(16)
  const hash = await argon2id({
    password,
    salt,
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memorySize,
    hashLength: 32,
    outputType: 'binary'
  })
  return `argon2id$m=${params.memorySize},t=${params.iterations},p=${params.parallelism}$${salt.toString('base64url')}$${Buffer.from(hash).toString('base64url')}`
}

export async function verifyPassword(password, encoded, params = PRODUCTION_ARGON) {
  const parts = encoded.split('$')
  if (parts.length !== 4 || parts[0] !== 'argon2id') return false
  const salt = Buffer.from(parts[2], 'base64url')
  const expected = Buffer.from(parts[3], 'base64url')
  const actual = await argon2id({
    password,
    salt,
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memorySize,
    hashLength: expected.length,
    outputType: 'binary'
  })
  const left = Buffer.from(actual)
  if (left.length !== expected.length) return false
  return timingSafeEqual(left, expected)
}

export function signAccess(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function readAccess(token, secret) {
  const [body, sig] = String(token || '').split('.')
  if (!body || !sig) return null
  const expected = createHmac('sha256', secret).update(body).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString())
  if (!payload?.sid || !payload?.exp || payload.exp * 1000 <= Date.now()) return null
  return payload
}
