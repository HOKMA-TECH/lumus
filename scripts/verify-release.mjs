import fs from 'node:fs'
import path from 'node:path'

const version = process.argv.includes('--version') ? process.argv[process.argv.indexOf('--version') + 1] : ''
const errors = []
if (version !== '0.1.0-rc.1') errors.push('versão ausente')
const root = process.cwd()
const must = [
  'compliance/THIRD-PARTY-NOTICES.md',
  'compliance/source-offer.md',
  'compliance/inventory.json',
  'compliance/sbom.cdx.json',
  `evidence/${version}/results.json`,
  '.github/workflows/ci.yml',
  '.github/workflows/release.yml'
]
for (const file of must) if (!fs.existsSync(path.join(root, file))) errors.push(`ausente ${file}`)
const workflows = fs.readdirSync('.github/workflows').map((name) => fs.readFileSync(path.join('.github/workflows', name), 'utf8')).join('\n')
if (/uses:\s*[^@\n]+@v\d/.test(workflows)) errors.push('action sem SHA')
const evidence = fs.existsSync(`evidence/${version}/results.json`) ? JSON.parse(fs.readFileSync(`evidence/${version}/results.json`, 'utf8')) : { rows: [] }
for (const id of ['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08', 'P09', 'P10']) {
  const row = (evidence.rows || []).find((item) => item.id === id)
  if (!row) errors.push(`sem ${id}`)
  else if (row.status === 'não executado') errors.push(`${id} não executado`)
}
const joined = [
  fs.existsSync('compliance/inventory.json') ? fs.readFileSync('compliance/inventory.json', 'utf8') : '',
  fs.existsSync(`evidence/${version}/results.json`) ? fs.readFileSync(`evidence/${version}/results.json`, 'utf8') : ''
].join('\n')
if (/AKIA[0-9A-Z]{16}|BEGIN (RSA |OPENSSH )?PRIVATE KEY|TOKEN_SECRET=[A-Za-z0-9]{8,}/.test(joined)) errors.push('padrão de segredo')
const releaseDir = path.join(root, 'dist', 'release')
const installer = fs.existsSync(releaseDir) ? fs.readdirSync(releaseDir).find((name) => name.endsWith('.exe')) : ''
if (!installer) errors.push('instalador ausente')
else if (!fs.readdirSync(releaseDir).some((name) => name.endsWith('.sha256'))) errors.push('checksum ausente')
if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(`release ${version} verificado`)
