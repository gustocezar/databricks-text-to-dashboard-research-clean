// Empacota as páginas do kit em painel/, para rodarem no Edge, sem Node no computador do trabalho.
// databricks.js: telas, conversão e réplica. comparar.js: comparação da tela. relatorio-modelo.html: versão em HTML dos relatórios, ainda sem relatório.
// Uso, na raiz do repositório e com `npm ci` já feito em app: node kit-databricks/fonte/montar.mjs
import { createRequire } from 'node:module'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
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
// Biblioteca oficial da Microsoft que desenha o relatório publicado.
for (const [de, para] of [['dist/powerbi.min.js', 'powerbi.min.js'], ['LICENSE.txt', 'powerbi-client-LICENSE.txt']]) copyFileSync(join(app, 'node_modules/powerbi-client', de), join(kit, 'painel', para))
console.log(selar(kit), 'arquivos selados')
