import assert from 'node:assert/strict'
import net from 'node:net'
import test from 'node:test'
import { createProductionMailer } from '../src/mailer.js'

test('SMTP de produção entrega verificação sem registrar o token', async () => {
  assert.throws(() => createProductionMailer({ url: 'smtp://127.0.0.1:2525', from: 'Lumus <nao-responda@example.com>', production: true }), /TLS/)
  const messages = []
  const server = net.createServer((socket) => {
    socket.write('220 localhost ESMTP\r\n')
    let mode = 'command'
    let buffer = ''
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      if (mode === 'data') {
        if (!buffer.includes('\r\n.\r\n')) return
        messages.push(buffer)
        buffer = ''
        mode = 'command'
        socket.write('250 queued\r\n')
        return
      }
      const lines = buffer.split(/\r\n/)
      buffer = lines.pop() || ''
      for (const line of lines) {
        const verb = line.toUpperCase()
        if (verb.startsWith('EHLO') || verb.startsWith('HELO')) socket.write('250-localhost\r\n250 OK\r\n')
        else if (verb === 'DATA') {
          mode = 'data'
          buffer = ''
          socket.write('354 continue\r\n')
        } else if (verb === 'QUIT') socket.end('221 bye\r\n')
        else socket.write('250 OK\r\n')
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const logged = []
  const original = console.log
  console.log = (...args) => logged.push(args.join(' '))
  try {
    const mailer = createProductionMailer({
      url: `smtp://127.0.0.1:${port}`,
      from: 'Lumus <nao-responda@example.com>',
      production: false
    })
    await mailer.send({ to: 'ada@example.com', subject: 'Confirme seu acesso ao Lumus', text: 'código único token-secreto-123' })
    assert.equal(messages.length, 1)
    assert.match(messages[0], /token-secreto-123/)
    assert.equal(logged.some((line) => line.includes('token-secreto-123')), false)
  } finally {
    console.log = original
    server.close()
  }
})
