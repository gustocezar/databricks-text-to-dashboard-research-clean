import 'dotenv/config'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { strToU8, zipSync } from 'fflate'

const appRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const teamsRoot = path.join(appRoot, 'teams')

function requiredGuid(value, name) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '')) {
    throw new Error(`${name} deve ser um GUID/UUID válido.`)
  }
  return value.toLowerCase()
}

function externalHostname(value) {
  const url = new URL(value || '')
  if (url.protocol !== 'https:' || url.username || url.password || (url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw new Error('APP_BASE_URL deve ser uma origem HTTPS sem caminho para receber mensagens do Teams.')
  }
  if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('O Teams precisa de um endpoint HTTPS publicamente acessível; localhost vale somente para o Playground.')
  }
  return url.hostname
}

export function renderTeamsManifest(template, env) {
  const replacements = {
    '{{TEAMS_APP_ID}}': requiredGuid(env.TEAMS_APP_ID, 'TEAMS_APP_ID'),
    '{{TEAMS_CLIENT_ID}}': requiredGuid(env.TEAMS_CLIENT_ID || env.CLIENT_ID, 'TEAMS_CLIENT_ID'),
    '{{TEAMS_HOSTNAME}}': externalHostname(env.APP_BASE_URL),
  }
  const rendered = Object.entries(replacements).reduce((text, [key, value]) => text.replaceAll(key, value), template)
  const manifest = JSON.parse(rendered)
  if (manifest.bots[0].botId !== replacements['{{TEAMS_CLIENT_ID}}']) throw new Error('O botId deve corresponder ao TEAMS_CLIENT_ID.')
  return manifest
}

export async function packageTeamsApp(env = process.env) {
  const template = await readFile(path.join(teamsRoot, 'manifest.template.json'), 'utf8')
  const manifest = renderTeamsManifest(template, env)
  const [color, outline] = await Promise.all([
    readFile(path.join(teamsRoot, 'color.png')),
    readFile(path.join(teamsRoot, 'outline.png')),
  ])
  const archive = zipSync({
    'manifest.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
    'color.png': new Uint8Array(color),
    'outline.png': new Uint8Array(outline),
  }, { level: 9 })
  const outputDir = path.join(teamsRoot, 'dist')
  await mkdir(outputDir, { recursive: true })
  const output = path.join(outputDir, 'text-to-dashboard.zip')
  await writeFile(output, archive)
  return output
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
  packageTeamsApp().then((output) => {
    console.log(`Pacote Teams criado: ${path.relative(appRoot, output)}`)
    console.log('O pacote contém somente manifesto e ícones; nenhum segredo foi incluído.')
  }).catch((error) => {
    console.error(`Não foi possível gerar o pacote Teams: ${error.message}`)
    process.exitCode = 1
  })
}
