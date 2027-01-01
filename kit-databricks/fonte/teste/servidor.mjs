// Power BI, Fabric, Databricks e Genie de mentira, só com a Loja Fictícia. Nada sai do computador.
// Uso: node servidor.mjs <kit> <porta> <falha plantada> <pasta com os dados do teste> [endereço do Spark]
// Com Spark, as consultas rodam de verdade e ficam gravadas em spark.json; sem Spark, valem as respostas gravadas.
import http from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { desenhar, responder as simular } from './powerbi-simulado.mjs'

const [, , kit, porta, falha = 'nenhuma', dados, spark] = process.argv
const ler = (p) => JSON.parse(readFileSync(p, 'utf8'))
const powerbi = new Map(ler(join(dados, 'powerbi.json')).results.map((r) => [r.id, r]))
const gravadas = join(dados, 'spark.json'), respostas = existsSync(gravadas) ? ler(gravadas) : {}
const pastaDe = () => { const p = join(kit, 'resultados'); return join(p, readdirSync(p).sort().at(-1), 'loja') }
const ultimo = (nome) => ler(join(pastaDe(), nome))
// Situações da comparação da tela: "tela" sem erro, ou "tela-" e o erro plantado.
const tela = falha.startsWith('tela'), erroDaTela = falha.replace(/^tela-(?:prova-?)?/, '')
// Nas situações "tela-prova" as duas comparações rodam juntas, e o Power BI de mentira usa os números verdadeiros da Loja Fictícia.
const prova = falha.startsWith('tela-prova')
const reais = () => prova ? ultimo('plano.json').checks.filter((c) => c.kind !== 'measure' && powerbi.has(c.id)).map((c) => ({ dax: c.dax, rows: powerbi.get(c.id).rows })) : []
const PUBLICADOS = { original: ['aaaaaaaa-0000-4000-8000-000000000001', 'Loja'], replica: ['aaaaaaaa-0000-4000-8000-000000000002', 'Loja - replica'], outro: ['aaaaaaaa-0000-4000-8000-000000000003', 'Estoque'] }
const publicado = (papel) => { const [id, name] = PUBLICADOS[papel]; return { id, name, datasetId: papel === 'outro' ? OP : MODELO, datasetWorkspaceId: AREA, reportType: 'PowerBIReport', embedUrl: `http://127.0.0.1:${porta}/reportEmbed?papel=${papel}` } }
const base64 = (t) => Buffer.from(t).toString('base64')
const OP = '11111111-1111-4111-8111-111111111111', AREA = '22222222-2222-4222-8222-222222222222', MODELO = '33333333-3333-4333-8333-333333333333', chamadas = []
let lidas = 0, executou = 0, formato, desafio, visoes = !['criar', 'sem-visoes'].includes(falha), n = 0
const comandos = new Map(), conversas = new Map()

async function sql(texto) {
  const id = createHash('sha256').update(texto).digest('hex')
  if (spark) { respostas[id] = await (await fetch(spark, { method: 'POST', body: texto })).json(); writeFileSync(gravadas, JSON.stringify(respostas)) }
  return respostas[id] ?? { erro: 'consulta sem resposta gravada' }
}
const comando = (id, r) => ({ statement_id: id, status: { state: 'SUCCEEDED' }, manifest: { format: 'JSON_ARRAY', schema: { columns: r.colunas }, truncated: false }, result: { data_array: r.linhas } })
const erroSql = (id, codigo, texto) => ({ statement_id: id, status: { state: 'FAILED', error: { error_code: codigo, message: texto } } })

/** O que o Unity Catalog diz das tabelas da Loja: quatro tabelas, uma chave estrangeira e uma origem. */
function catalogo(texto) {
  const lugar = (t) => ['loja_ficticia', 'vendas', t], colunas = { fato_vendas: ['dt_venda', 'id_produto', 'id_loja'], dim_produto: ['id_produto'], dim_loja: ['id_loja'], dim_calendario: ['dt_dia'] }
  const tabela = (nomes, linhas) => ({ colunas: nomes.map((name) => ({ name, type_name: 'STRING' })), linhas })
  const local = ['table_catalog', 'table_schema', 'table_name']
  if (/key_column_usage/.test(texto)) return tabela([...local, 'constraint_name', 'constraint_type', 'column_name', 'parent_catalog', 'parent_schema', 'parent_table', 'parent_column'], [[...lugar('dim_produto'), 'pk', 'PRIMARY KEY', 'id_produto', null, null, null, null], [...lugar('fato_vendas'), 'fk', 'FOREIGN KEY', 'id_produto', ...lugar('dim_produto'), 'id_produto']])
  if (/information_schema\.tables t/.test(texto)) return tabela([...local, 'table_type'], Object.keys(colunas).map((t) => [...lugar(t), 'MANAGED']))
  if (/information_schema\.columns c/.test(texto)) return tabela([...local, 'column_name', 'full_data_type'], Object.entries(colunas).flatMap(([t, nomes]) => nomes.map((x) => [...lugar(t), x, 'bigint'])))
  if (/lower\(target_table_full_name\)/.test(texto)) return tabela(['source_table_full_name', 'target_table_full_name'], [['origem.bruta.t', 'loja_ficticia.vendas.fato_vendas']])
}

async function executar(texto) {
  const id = `cmd-${++n}`
  if (/^CREATE VIEW /.test(texto)) { if (falha === 'criar') visoes = true; return visoes ? comando(id, { colunas: [], linhas: [] }) : erroSql(id, 'PERMISSION_DENIED', 'sem CREATE') }
  if (/information_schema|system\.access/.test(texto)) return falha === 'sem-tabela' ? erroSql(id, 'BAD_REQUEST', '[INSUFFICIENT_PERMISSIONS] User does not have USE SCHEMA') : comando(id, catalogo(texto) ?? { colunas: [{ name: 'a', type_name: 'STRING' }, { name: 'b', type_name: 'STRING' }], linhas: [['origem.bruta.t', 'loja_ficticia.vendas.t']] })
  if (falha === 'sem-tabela') return erroSql(id, 'BAD_REQUEST', '[INSUFFICIENT_PERMISSIONS] Insufficient privileges: User does not have SELECT on Table fato_vendas')
  if (/MEASURE\(/.test(texto) && !visoes) return erroSql(id, 'BAD_REQUEST', '[TABLE_OR_VIEW_NOT_FOUND] The table or view cannot be found')
  const r = await sql(texto)
  if (r.erro) return erroSql(id, 'BAD_REQUEST', r.erro)
  const pronto = comando(id, structuredClone(r))
  if (falha === 'valor' && /`base_|vendas_valor/.test(texto) && !/problemas/.test(texto)) for (const l of pronto.result.data_array) if (/^\d+\.\d+$/.test(l.at(-1))) l[l.length - 1] = String(Number(l.at(-1)) + 0.01)
  // Só o total por região da matriz sai errado: as células continuam certas.
  if (falha === 'tela-prova-total' && /SELECT `lojas_regiao`, SUM\(`vendas_valor`\) AS a1\n[^]*`calendario_data`/.test(texto)) pronto.result.data_array[0][1] = '1.00'
  // Uma em cada três respostas vem em duas partes, e outra ainda em andamento, como no serviço real.
  if (n % 3 === 0 && pronto.result.data_array.length > 1) { const t = pronto.result.data_array; pronto.result = { data_array: t.slice(0, 1), next_chunk_index: 1 }; comandos.set(`${id}/1`, { data_array: t.slice(1) }) }
  if (n % 7 === 0) { comandos.set(id, pronto); return { statement_id: id, status: { state: 'PENDING' } } }
  return pronto
}

const rotas = [
  [/^GET \/v1\.0\/myorg\/groups\/[\w-]+\/reports$/, () => falha === 'tela-sem-lista' ? [403, { error: { code: 'PowerBINotAuthorizedException' } }] : [200, { value: Object.keys(PUBLICADOS).map(publicado) }]],
  ...(tela ? [[/^GET \/v1\.0\/myorg\/groups\/[\w-]+\/reports\/([\w-]+)$/, (m) => { const papel = Object.keys(PUBLICADOS).find((p) => PUBLICADOS[p][0] === m[1]); return papel ? [200, publicado(papel)] : [404, {}] }]] : []),
  [/^GET \/v1\.0\/myorg\/groups\?\$filter=(.*)$/, (m) => [200, { value: decodeURIComponent(m[1]) === "name eq 'Loja Teste'" && !['sem-area', 'endereco'].includes(falha) ? [{ id: AREA, name: 'Loja Teste' }] : [] }]],
  [/^GET \/v1\.0\/myorg\/groups\/[\w-]+\/reports\/[\w-]+$/, () => [200, { datasetId: MODELO, datasetWorkspaceId: AREA }]],
  [/^POST \/v1\/workspaces\/[\w-]+\/semanticModels\/[\w-]+\/getDefinition\?format=(\w+)$/, (m) => {
    formato = m[1]
    if (['sem-permissao', 'modelo-pela-tela', 'copia-sem-modelo'].includes(falha)) return [403, { errorCode: 'InsufficientPrivileges', message: 'The caller does not have sufficient permissions to perform this operation' }]
    if (falha === 'rotulo') return [403, { errorCode: 'ItemProtected', message: 'The item is protected by an encrypted sensitivity label' }]
    if (falha === 'escopo') return [403, { errorCode: 'InsufficientScopes', message: 'The caller does not have the required scopes' }]
    return [202, null, { 'x-ms-operation-id': OP, 'Retry-After': '1', Location: 'https://endereco-que-nao-deve-ser-usado.example/' }]
  }],
  [/^GET \/v1\/operations\/[\w-]+$/, () => [200, { status: ++n % 2 ? 'Running' : 'Succeeded' }]],
  [/^GET \/v1\/operations\/[\w-]+\/result$/, () => {
    const partes = formato === 'TMSL' ? [{ path: 'model.bim', payload: base64(readFileSync(join(dados, 'model.bim'))) }] : ler(join(dados, 'tmdl.json')).map(([path, texto]) => ({ path, payload: base64(falha === 'leituras' ? texto.replace('SUM(Vendas[Valor])', 'SUM(Vendas[Quantidade])') : texto) }))
    return [200, { definition: { parts: partes.map((p) => ({ ...p, payloadType: 'InlineBase64' })) } }]
  }],
  [/^GET .*\/refreshes/, () => [200, { value: [{ requestId: 'a', endTime: '2026-12-24T09:00:00Z', status: 'Completed' }] }]],
  [/^POST .*\/executeQueries$/, (_m, corpo) => {
    if (falha === 'sem-build') return [401, { error: { code: 'PowerBINotAuthorizedException', message: 'sem Build' } }]
    if (falha.startsWith('catalogo')) return [200, simular(corpo.queries[0].query)]
    if (tela && !executou++) return [429, null, { 'Retry-After': '1' }]
    const doPlano = prova && ultimo('plano.json').checks.some((c) => c.kind === 'measure' && c.dax === corpo.queries[0].query)
    if (tela && !doPlano) return erroDaTela === 'sem-build' ? [401, { error: { code: 'PowerBINotAuthorizedException' } }] : [200, simular(corpo.queries[0].query, erroDaTela, reais())]
    // Consultas da cópia, que não estão no plano da conversão.
    const daCopia = () => [200, simular(corpo.queries[0].query, 'sem-info')]
    if (falha === 'copia-sem-modelo') return daCopia()
    const dax = corpo.queries[0].query, check = ultimo('plano.json').checks.find((c) => c.dax === dax), r = check && powerbi.get(check.id)
    if (!check && falha === 'tudo') return daCopia()
    if (!r) return [400, { error: { code: 'DatasetExecuteQueriesError', message: `consulta sem referência: ${check?.id}` } }]
    if (r.error) return [400, { error: { code: 'DatasetExecuteQueriesError', message: r.error } }]
    const nomes = [...check.keys.map((k) => `T[${k.name}]`), ...check.values.map((_, i) => `[v${i + 1}]`)]
    return [200, { results: [{ tables: [{ rows: r.rows.map((l) => Object.fromEntries(l.map((v, i) => [nomes[i], v]))) }] }] }]
  }],
  [/^GET \/oidc\/v1\/authorize\?(.*)$/, (m) => {
    const q = new URLSearchParams(m[1]); desafio = q.get('code_challenge')
    return [302, null, { Location: `${q.get('redirect_uri')}/?${falha === 'login' ? 'error=access_denied&error_description=bloqueado' : 'code=abc'}&state=${encodeURIComponent(q.get('state'))}` }]
  }],
  // Na situação "renovar", o acesso do login vence no meio e só o código de renovação, usado uma vez, dá outro.
  [/^POST \/oidc\/v1\/token$/, (_m, _c, texto) => {
    const q = new URLSearchParams(texto)
    if (q.get('grant_type') === 'refresh_token') return falha === 'renovar' && q.get('refresh_token') === `ficticio-renovar-${renovado}` ? [200, { access_token: `ficticio-dbx-${++renovado}`, refresh_token: `ficticio-renovar-${renovado}`, expires_in: 3600 }] : [400, { error: 'invalid_grant' }]
    return createHash('sha256').update(q.get('code_verifier')).digest('base64url') === desafio && q.get('scope') === 'all-apis offline_access' ? [200, { access_token: 'ficticio-dbx', refresh_token: 'ficticio-renovar-0', expires_in: 3600 }] : [400, { error: 'invalid_grant' }]
  }],
  // "retomar": o acesso é recusado uma vez, no meio das consultas de SQL. "uma-recusa": só uma consulta é recusada. "consulta-longa": uma consulta nunca termina.
  [/^POST \/api\/2\.0\/sql\/statements$/, async (_m, corpo) => {
    if (/`vendas_valor`/.test(corpo.statement) && ++lidas === 30) {
      if (falha === 'retomar') return [403, { error_code: 'PERMISSION_DENIED', message: 'acesso suspenso' }]
      if (falha === 'consulta-longa') { comandos.set('sem-fim', { statement_id: 'sem-fim', status: { state: 'RUNNING' } }); return [200, comandos.get('sem-fim')] }
      if (falha === 'uma-recusa') return [400, { error_code: 'INVALID_PARAMETER_VALUE', message: 'consulta recusada' }]
    }
    return [200, await executar(corpo.statement)]
  }],
  [/^GET \/api\/2\.0\/sql\/statements\/([\w-]+)$/, (m) => [200, comandos.get(m[1])]],
  [/^POST \/api\/2\.0\/sql\/statements\/([\w-]+)\/cancel$/, () => [200, {}]],
  [/^GET \/api\/2\.0\/sql\/statements\/([\w-]+)\/result\/chunks\/(\d+)$/, (m) => [200, comandos.get(`${m[1]}/${m[2]}`)]],
  ...(falha === 'sem-listas' ? [[/^GET \/api\/2\.\d\/(?:sql\/warehouses|unity-catalog|genie\/spaces\?|preview\/scim)/, () => [403, { error_code: 'PERMISSION_DENIED', message: 'sem acesso' }]]] : []),
  // Cada lista vem em duas páginas, e uma página pode vir vazia, como a documentação do Unity Catalog avisa.
  [/^GET \/api\/2\.0\/sql\/warehouses(\?page_token=p2)?$/, (m) => [200, m[1] ? { warehouses: [{ id: 'abc123', name: 'Pequeno', state: 'RUNNING' }] } : { warehouses: [{ id: 'def456', name: 'Grande', state: 'STOPPED' }], next_page_token: 'p2' }]],
  [/^GET \/api\/2\.1\/unity-catalog\/catalogs\?max_results=0(&page_token=p2)?$/, (m) => [200, m[1] ? { catalogs: [{ name: 'loja_ficticia' }, { name: 'system' }] } : { next_page_token: 'p2' }]],
  [/^GET \/api\/2\.1\/unity-catalog\/schemas\?max_results=0&catalog_name=loja_ficticia$/, () => [200, { schemas: [{ name: 'information_schema' }, { name: 'power_bi' }, { name: 'vendas' }] }]],
  [/^GET \/api\/2\.0\/genie\/spaces\?page_size=100$/, () => [200, { spaces: [{ space_id: 'genie1', title: 'Loja' }] }]],
  [/^GET \/api\/2\.0\/preview\/scim\/v2\/Groups\?attributes=displayName&count=100(&startIndex=101)?$/, (m) => [200, { totalResults: 101, Resources: m[1] ? [{ id: '101', displayName: 'Vendas Sul' }] : Array.from({ length: 100 }, (_, i) => ({ id: `${i}`, displayName: `Grupo ${i}` })) }]],
  [/^POST \/api\/2\.0\/genie\/spaces$/, (_m, corpo) => { JSON.parse(corpo.serialized_space); return [200, { space_id: 'genie1' }] }],
  [/^POST .*\/start-conversation$/, (_m, corpo) => {
    const id = ultimo('genie-perguntas.json').find((q) => q.question === corpo.content)?.id
    conversas.set(`m${++n}`, id); return [200, { conversation_id: 'c1', message_id: `m${n}` }]
  }],
  [/^GET .*\/messages\/(m\d+)$/, (m) => {
    const check = ultimo('plano.json').checks.find((c) => c.id === conversas.get(m[1]))
    const consulta = falha === 'genie' ? check.metricView.replace('LOWER', 'UPPER').replace(/SELECT/, 'SELECT /* genie */') : check.metricView
    comandos.set(`g-${m[1]}`, check.metricView)
    return [200, { status: 'COMPLETED', attachments: [{ text: { content: 'ok' } }, { attachment_id: `g-${m[1]}`, query: { query: consulta } }] }]
  }],
  [/^GET .*\/attachments\/([\w-]+)\/query-result$/, async (m) => {
    const r = structuredClone(await sql(comandos.get(m[1])))
    if (falha === 'genie') for (const l of r.linhas) if (/^\d+(\.\d+)?$/.test(l.at(-1))) l[l.length - 1] = String(Number(l.at(-1)) * 2)
    return [200, { statement_response: comando('g', r) }]
  }],
]
// O acesso vence depois de 30 e de 60 chamadas ao Databricks.
let renovado = 0, chamadasDbx = 0
const acessoDbx = () => { const vencidos = falha === 'renovar' ? Math.min(2, Math.floor(++chamadasDbx / 30)) : 0; return vencidos > renovado ? 'vencido' : `Bearer ficticio-dbx${renovado ? `-${renovado}` : ''}` }
http.createServer(async (req, res) => {
  let texto = ''
  for await (const p of req) texto += p
  const rota = `${req.method} ${req.url}`, dbx = /\/api\/2\.[01]\//.test(req.url), acesso = req.headers.authorization
  chamadas.push(rota); writeFileSync(join(kit, 'chamadas.json'), JSON.stringify(chamadas))
  // O quadro do relatório publicado e as consultas do visual, como no Power BI, não levam o acesso do kit.
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/reportEmbed') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(desenhar(pastaDe(), readFileSync(join(kit, 'painel/relatorio-modelo.html'), 'utf8'), Object.fromEntries(u.searchParams), erroDaTela, reais())); return }
  if (u.pathname === '/simular') { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }).end(JSON.stringify(simular(texto, '', reais()))); return }
  // Cada serviço só pode receber o acesso dele.
  if (!/oidc/.test(req.url) && acesso !== (dbx ? acessoDbx() : 'Bearer ficticio')) { res.writeHead(401).end('{"error":{"message":"acesso trocado"}}'); return }
  for (const [padrao, responder] of rotas) {
    const m = padrao.exec(rota)
    if (!m) continue
    let corpo; try { corpo = JSON.parse(texto) } catch { /* formulário */ }
    const [codigo, json, cabecalhos = {}] = await responder(m, corpo, texto)
    res.writeHead(codigo, { 'Content-Type': 'application/json', ...cabecalhos }).end(json ? JSON.stringify(json) : ''); return
  }
  res.writeHead(404).end('{"error":{"message":"rota desconhecida"}}')
}).listen(Number(porta), '127.0.0.1', () => console.log('pronto'))
