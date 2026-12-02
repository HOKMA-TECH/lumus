import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { redactStreamLog, startStreamServer } from '../src/stream-server.js'

test('supervisor waits for heartbeat, isolates env, restarts once and stops', async () => {
  process.env.LUMUS_SUPER_SECRET = 'nao-propagar'
  const calls = []
  let launches = 0
  let probes = 0
  const children = []
  const supervisor = await startStreamServer({
    command: process.execPath,
    dataDir: path.join(os.tmpdir(), `lumus-engine-${Date.now()}`),
    port: 4017,
    readyTimeoutMs: 500,
    pollMs: 5,
    killTimeoutMs: 20,
    fetchImpl: async () => {
      probes += 1
      if (launches < 2 || probes < 2) throw new Error('ainda iniciando')
      return { ok: true }
    },
    spawnImpl(_command, args, options) {
      launches += 1
      calls.push({ args, env: options.env })
      const listeners = { exit: [] }
      const child = {
        exitCode: null,
        stderr: { on() {} },
        stdout: { on() {} },
        once(name, fn) { listeners[name].push(fn) },
        kill() {
          child.exitCode = 0
          child.killed = true
          for (const fn of listeners.exit) fn(0)
        }
      }
      children.push(child)
      if (launches === 1) queueMicrotask(() => { child.exitCode = 1 })
      return child
    }
  })
  assert.equal(supervisor.restarts, 1)
  assert.equal(supervisor.baseUrl, 'http://127.0.0.1:4017')
  assert.equal(JSON.stringify(calls).includes('nao-propagar'), false)
  assert.equal(calls.at(-1).env.LUMUS_SUPER_SECRET, undefined)
  assert.equal(redactStreamLog('C:\\Users\\ada\\video.mp4 Bearer abc').includes('ada'), false)
  await supervisor.stop()
  delete process.env.LUMUS_SUPER_SECRET
})
