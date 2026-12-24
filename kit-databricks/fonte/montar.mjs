// Empacota as regras de conversão do projeto em painel/databricks.js, para rodarem no Edge, sem Node no computador do trabalho.
// Uso, na raiz do repositório e com `npm ci` já feito em app: node kit-databricks/fonte/montar.mjs
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url)), kit = resolve(aqui, '..'), app = resolve(kit, '../app')
const { build } = createRequire(join(app, 'package.json'))('esbuild')
const trocar = (texto, de, para) => { if (!texto.includes(de)) throw new Error(`powerbi-datamodel.ts mudou: não achei "${de}"`); return texto.replace(de, para) }

await build({
  // O caminho de cada arquivo aparece no resultado: a pasta fixa deixa o resultado igual em qualquer computador.
  absWorkingDir: resolve(kit, '..'),
  entryPoints: [join(aqui, 'pagina.ts')], outfile: join(kit, 'painel/databricks.js'), bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'inline', logLevel: 'warning',
  nodePaths: [join(app, 'node_modules')], loader: { '.wasm': 'binary' },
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
await import('./selar.mjs')
