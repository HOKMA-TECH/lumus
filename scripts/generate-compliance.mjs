import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'))
const packages = lock.packages || {}
const components = []
for (const [name, meta] of Object.entries(packages)) {
  if (!name || !meta.version) continue
  components.push({
    type: 'library',
    name: name.replace(/^node_modules\//, ''),
    version: meta.version,
    purl: `pkg:npm/${name.replace(/^node_modules\//, '')}@${meta.version}`,
    licenses: meta.license ? [{ license: { id: String(meta.license) } }] : []
  })
}
components.push({
  type: 'application',
  name: 'stream-server',
  version: 'f585ab6eda9b1411034548c131bb0dc30c6f5f9e',
  purl: 'pkg:github/stremio-native/stream-server@f585ab6eda9b1411034548c131bb0dc30c6f5f9e',
  licenses: [{ license: { id: 'MIT' } }]
})
const bom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  version: 1,
  metadata: { component: { type: 'application', name: 'lumus', version: '0.1.0-rc.1' } },
  components
}
fs.mkdirSync(path.join(root, 'compliance'), { recursive: true })
fs.writeFileSync(path.join(root, 'compliance', 'sbom.cdx.json'), JSON.stringify(bom, null, 2))
const inventory = {
  product: 'Lumus',
  version: '0.1.0-rc.1',
  components: [
    { name: 'Lumus', version: '0.1.0-rc.1', license: 'proprietário', usage: 'aplicativo' },
    { name: 'Electron', version: '45.5.0', license: 'MIT', usage: 'shell' },
    { name: 'stream-server', version: 'f585ab6eda9b1411034548c131bb0dc30c6f5f9e', license: 'MIT', usage: 'motor torrent, não incluído até a compilação' },
    { name: 'Fastify', version: '5.12.8', license: 'MIT', usage: 'API' },
    { name: 'PostgreSQL', version: '16+', license: 'PostgreSQL', usage: 'contas, fora do instalador' },
    { name: 'nodemailer', version: '10.6.2', license: 'MIT', usage: 'e-mail' }
  ]
}
fs.writeFileSync(path.join(root, 'compliance', 'inventory.json'), JSON.stringify(inventory, null, 2))
console.log(`SBOM ${components.length} componentes`)
