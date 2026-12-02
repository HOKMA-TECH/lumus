const base = process.env.LUMUS_API_PUBLIC_URL
if (!base) {
  console.error('LUMUS_API_PUBLIC_URL ausente. Smoke remoto não executado.')
  process.exit(2)
}
const live = await fetch(`${base}/health/live`)
if (!live.ok) {
  console.error('readiness HTTPS falhou')
  process.exit(1)
}
const email = `lumus-smoke-${Date.now()}@example.com`
const register = await fetch(`${base}/v1/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, senha: 'senha-de-ensaio', nome: 'Ensaio' })
})
console.log(`SMOKE_REGISTER ${register.status}`)
if (register.status !== 202 && register.status !== 200) process.exit(1)
console.log('SMOKE_OK dados de ensaio não são impressos')
