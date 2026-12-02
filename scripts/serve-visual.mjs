import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }

const server = http.createServer((request, response) => {
  const url = new URL(request.url || '/', 'http://127.0.0.1')
  const relative = decodeURIComponent(url.pathname)
  const file = path.resolve(root, `.${relative}`)
  if (!file.startsWith(root)) {
    response.writeHead(403)
    response.end()
    return
  }
  fs.readFile(file, (error, body) => {
    if (error) {
      response.writeHead(404)
      response.end()
      return
    }
    response.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
    response.end(body)
  })
})

server.listen(4173, '127.0.0.1')
