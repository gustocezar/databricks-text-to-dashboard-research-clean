// Empacota as páginas do kit em painel/, para rodarem no Edge, sem Node no computador do trabalho.
// databricks.js: telas, conversão e réplica. comparar.js: comparação da tela. relatorio-modelo.html: versão em HTML dos relatórios, ainda sem relatório. projeto-react.json: o código dela. catalogo-modelo.html e projeto-catalogo.json: o catálogo de relatórios, do mesmo jeito.
// Uso, na raiz do repositório e com `npm ci` já feito em app: node kit-databricks/fonte/montar.mjs
import { createRequire } from 'node:module'
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { selar } from './selar.mjs'

const aqui = dirname(fileURLToPath(import.meta.url)), kit = resolve(aqui, '..'), app = resolve(kit, '../app')
const { build } = createRequire(join(app, 'package.json'))('esbuild')
const trocar = (texto, de, para) => { if (!texto.includes(de)) throw new Error(`powerbi-datamodel.ts mudou: não achei "${de}"`); return texto.replace(de, para) }

const comum = {
  // O caminho de cada arquivo aparece no resultado: a pasta fixa deixa o resultado igual em qualquer computador.
  absWorkingDir: resolve(kit, '..'), bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'inline', logLevel: 'warning', nodePaths: [join(app, 'node_modules')],
}

await build({
  ...comum, entryPoints: [join(aqui, 'pagina.ts')], outfile: join(kit, 'painel/databricks.js'), loader: { '.wasm': 'binary' },
  plugins: [{
    name: 'navegador',
    setup(b) {
      b.onResolve({ filter: /^@app\// }, ({ path }) => ({ path: join(app, `${path.slice(5)}.ts`) }))
      b.onResolve({ filter: /^node:crypto$/ }, () => ({ path: join(aqui, 'resumo.ts') }))
      b.onResolve({ filter: /^node:perf_hooks$/ }, () => ({ path: 'perf', namespace: 'vazio' }))
      b.onResolve({ filter: /^(?:fs|path|crypto)$/ }, () => ({ path: 'nada', namespace: 'vazio' }))
      b.onLoad({ filter: /.*/, namespace: 'vazio' }, ({ path }) => ({ contents: path === 'perf' ? 'export const performance = globalThis.performance' : 'module.exports = {}' }))
      // No servidor os dois leitores em WebAssembly vêm do disco; aqui vão dentro do próprio arquivo.
      b.onLoad({ filter: /powerbi-datamodel\.ts$/ }, ({ path }) => {
        let texto = readFileSync(path, 'utf8')
        texto = trocar(texto, "import { readFileSync } from 'node:fs'", "import xpress9 from './vendor/xpress9/xpress9.wasm'\nimport sqlite from 'sql.js/dist/sql-wasm.wasm'")
        texto = trocar(texto, "readFileSync(new URL('./vendor/xpress9/xpress9.wasm', import.meta.url))", 'xpress9')
        texto = trocar(texto, 'await initSqlJs()', 'await initSqlJs({ wasmBinary: sqlite })')
        return { contents: texto, loader: 'ts' }
      })
    },
  }],
})

const visual = join(aqui, 'visual')
await build({ ...comum, entryPoints: [join(visual, 'comparar.js')], outfile: join(kit, 'painel/comparar.js') })
// O leitor de texto também roda dentro do quadro do Power BI, a pedido de homologar.ps1: vai como uma função solta.
writeFileSync(join(kit, 'painel/textos.js'), `(${readFileSync(join(visual, 'textos.js'), 'utf8').replaceAll('\r', '').replace(/^[^]*?export default /, '').trim()})\n`)

const { outputFiles } = await build({
  ...comum, entryPoints: [join(visual, 'react/main.jsx')], outdir: 'nada', write: false, minify: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
})
const parte = (fim) => outputFiles.find((f) => f.path.endsWith(fim)).text.trim()
writeFileSync(join(kit, 'painel/relatorio-modelo.html'), `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Relatório</title><style>${parte('.css')}</style></head><body><div id="raiz"></div><!--relatorio--><script type="module">${parte('.js').replaceAll('</script', '<\\/script')}</script></body></html>
`)
const { outputFiles: doCatalogo } = await build({
  ...comum, entryPoints: [join(visual, 'catalogo/main.jsx')], outdir: 'nada', write: false, minify: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'dataurl' },
})
const parteDoCatalogo = (fim) => doCatalogo.find((f) => f.path.endsWith(fim)).text.trim()
// A fonte vai dentro da página, e a licença dela (OFL) pede que o aviso vá junto.
const licencaDaFonte = readFileSync(join(app, 'node_modules/@fontsource-variable/geist/LICENSE'), 'utf8').replaceAll('\r', '').trim()
writeFileSync(join(kit, 'painel/catalogo-modelo.html'), `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Catálogo de relatórios</title><style>/*
${licencaDaFonte}
*/
${parteDoCatalogo('.css')}</style></head><body><div id="raiz"></div><!--dados--><script type="module">${parteDoCatalogo('.js').replaceAll('</script', '<\\/script')}</script></body></html>
`)
// O mesmo código de cada página, como projeto para continuar em React. O kit junta o relatório e os números.
const textoDe = (p) => readFileSync(p, 'utf8').replaceAll('\r', '')
for (const [codigo, base, saida] of [['react', 'projeto', 'projeto-react.json'], ['catalogo', 'projeto-catalogo', 'projeto-catalogo.json']]) {
  const projeto = {}
  for (const [pasta, destino] of [[join(visual, codigo), 'src/'], [join(visual, base), '']]) for (const e of readdirSync(pasta, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || /node_modules|dist/.test(e.parentPath)) continue
    const nome = destino + relative(pasta, join(e.parentPath, e.name)).replaceAll('\\', '/')
    projeto[nome === 'gitignore' ? '.gitignore' : nome] = textoDe(join(e.parentPath, e.name))
  }
  // As mesmas versões do aplicativo, que são as usadas para montar a página.
  const { dependencies, devDependencies } = JSON.parse(projeto['package.json'])
  for (const [nome, versao] of Object.entries({ ...dependencies, ...devDependencies })) {
    const usada = JSON.parse(readFileSync(join(app, 'node_modules', nome, 'package.json'), 'utf8')).version
    if (usada !== versao) throw new Error(`visual/${base}/package.json pede ${nome} ${versao}, e o aplicativo usa ${usada}. Atualize o projeto e o package-lock.json dele.`)
  }
  writeFileSync(join(kit, 'painel', saida), `${JSON.stringify(Object.fromEntries(Object.entries(projeto).sort(([a], [b]) => a < b ? -1 : 1)), null, 1)}\n`)
}
// Biblioteca oficial da Microsoft que desenha o relatório publicado.
for (const [de, para] of [['dist/powerbi.min.js', 'powerbi.min.js'], ['LICENSE.txt', 'powerbi-client-LICENSE.txt']]) copyFileSync(join(app, 'node_modules/powerbi-client', de), join(kit, 'painel', para))
console.log(selar(kit), 'arquivos selados')
