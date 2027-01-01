// Confere que o projeto React entregue pelo kit compila e mostra, em cada página, exatamente o mesmo que a versão em HTML, que é a comparada com o Power BI.
// Uso: PROJETO=<pasta vazia> node testar.mjs tela, e depois node projeto-react.mjs <pasta>. Com a situação catalogo, confere o catálogo de relatórios do mesmo jeito. Baixa os pacotes do npm. Variável: NAVEGADOR.
import { execSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'

const pasta = resolve(process.argv[2]), app = resolve(import.meta.dirname, '../../../app')
const catalogo = existsSync(join(pasta, 'catalogo-react.zip')), nomeDoProjeto = catalogo ? 'catalogo-react' : 'projeto-react'
const { unzipSync } = createRequire(join(app, 'package.json'))('fflate')
for (const [nome, dados] of Object.entries(unzipSync(new Uint8Array(readFileSync(join(pasta, `${nomeDoProjeto}.zip`)))))) {
  const destino = join(pasta, nome)
  mkdirSync(dirname(destino), { recursive: true }); writeFileSync(destino, dados)
}
const projeto = join(pasta, nomeDoProjeto), dist = join(projeto, 'dist')
for (const c of ['npm ci --no-audit --no-fund', 'npm run build']) execSync(c, { cwd: projeto, stdio: 'inherit' })

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
const servidor = createServer((req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const arquivo = caminho === '/original.html' ? join(pasta, catalogo ? 'catalogo-de-relatorios.html' : 'relatorio-em-html.html') : join(dist, caminho === '/' ? 'index.html' : caminho)
  if (!existsSync(arquivo) || !(arquivo.startsWith(dist + sep) || caminho === '/original.html')) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'Content-Type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' }); createReadStream(arquivo).pipe(res)
})
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok))
const EDGE = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((p) => join(p, 'Microsoft/Edge/Application/msedge.exe')).find(existsSync)
const perfil = mkdtempSync(join(tmpdir(), 'projeto-react-'))
const navegador = spawn(process.env.NAVEGADOR || EDGE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--window-size=1400,1000', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
const porta = await new Promise((ok, erro) => {
  let texto = ''
  const prazo = setTimeout(() => erro(new Error(`o navegador não abriu: ${texto}`)), 30_000)
  navegador.on('error', erro).stderr.on('data', (b) => { texto += b; const m = texto.match(/ws:\/\/127\.0\.0\.1:(\d+)/); if (m) { clearTimeout(prazo); ok(m[1]) } })
})

/** Abre um endereço e devolve o que cada página do relatório mostra. */
async function ver(endereco) {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${porta}/json/new?about:blank`, { method: 'PUT' })).json()
  const canal = new WebSocket(webSocketDebuggerUrl), espera = new Map(), erros = []
  let n = 0
  await new Promise((ok, erro) => { canal.onopen = ok; canal.onerror = erro })
  canal.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); espera.get(m.id)?.(m) }
  const pedir = (method, params = {}) => new Promise((ok) => { espera.set(++n, ok); canal.send(JSON.stringify({ id: n, method, params })) })
  await pedir('Runtime.enable')
  // Só pergunta depois de carregar: no Edge, a pergunta feita antes se perde quando a página troca.
  await pedir('Page.navigate', { url: endereco })
  for (let i = 0; i < 150; i++) {
    const r = await pedir('Runtime.evaluate', { returnByValue: true, expression: `location.protocol === 'http:' && document.readyState === 'complete'` })
    if (r.result?.result?.value) break
    await new Promise((ok) => setTimeout(ok, 200))
  }
  // No catálogo há animação: compara o texto de cada modelo depois que ela para.
  const { result, error } = await pedir('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: catalogo ? `(async () => {
    const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms)), saida = {}
    for (const id of ['resumo', 'historia', 'agente', 'ponte', 'fluxo', 'simulador', 'bolhas', 'explorador']) {
      location.hash = 'modelo-' + id
      for (let i = 0; i < 50 && !document.querySelector('.folha .' + id + ', .folha .m-' + id + ', .m-' + id); i++) await pausa(100)
      await pausa(1500)
      const area = document.querySelector('.folha')
      saida[id] = { visuais: area.querySelectorAll('svg, canvas').length, texto: area.innerText, html: '', aparencia: '' }
    }
    return saida
  })()` : `(async () => {
    const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms)), saida = {}
    for (let i = 0; i < 100 && !document.querySelector('.pagina'); i++) await pausa(100)
    const lista = document.querySelector('.barra select'), paginas = lista ? [...lista.options].map((o) => o.value) : ['unica']
    for (const p of paginas) {
      if (lista) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(lista, p); lista.dispatchEvent(new Event('change', { bubbles: true })) }
      await pausa(1500)
      const area = document.querySelector('.pagina')
      saida[p] = { visuais: area.querySelectorAll('[data-visual]').length, texto: area.innerText, html: area.outerHTML,
        aparencia: [...area.querySelectorAll('*')].map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [r.x, r.y, r.width, r.height, s.color, s.backgroundColor, s.font].join(' ') }).join('|') }
    }
    return saida
  })()` })
  canal.close()
  if (!result?.result?.value) throw new Error(`a página não abriu: ${JSON.stringify(error ?? result)}`)
  return { paginas: result.result.value, erros }
}

try {
  const base = `http://127.0.0.1:${servidor.address().port}`, original = await ver(`${base}/original.html`), react = await ver(`${base}/`), falhas = [...original.erros, ...react.erros]
  // Os gráficos numeram as próprias peças em ordem de criação; o número não aparece na tela.
  const limpo = (t) => t.replace(/zr\d+-(?:cls-|c|g)?\d+|_echarts_instance_="[^"]*"/g, 'peça')
  if (JSON.stringify(Object.keys(original.paginas)) !== JSON.stringify(Object.keys(react.paginas))) falhas.push('as páginas são outras')
  for (const [p, o] of Object.entries(original.paginas)) {
    const r = react.paginas[p] ?? {}
    if (!o.visuais || !/\d/.test(o.texto)) falhas.push(`${p}: sem visuais ou sem números`)
    for (const k of ['texto', 'html', 'aparencia']) if (limpo(String(o[k])) !== limpo(String(r[k]))) { const a = limpo(o[k]), b = limpo(String(r[k])), i = [...a].findIndex((c, j) => c !== b[j]); falhas.push(`${p}: ${k} diferente: ${a.slice(Math.max(0, i - 60), i + 80)} >>> ${b.slice(Math.max(0, i - 60), i + 80)}`) }
  }
  console.log(falhas.length ? `FALHOU\n${falhas.join('\n')}` : `ok ${Object.values(original.paginas).map((p) => p.visuais).join(', ')} visuais por página, iguais no projeto React e no HTML`)
  process.exitCode = falhas.length ? 1 : 0
} finally {
  navegador.kill(); servidor.close(); servidor.closeAllConnections()
  await new Promise((ok) => setTimeout(ok, 1000))
  rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
