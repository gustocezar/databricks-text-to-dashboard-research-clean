// Leva um relatório do Power BI ao Databricks sem sair deste computador: lê o modelo publicado, converte e compara os resultados.
// As regras de conversão e de comparação são as do projeto; aqui ficam só a ordem do trabalho e a conversa com homologar.ps1.
import { strToU8, unzipSync, zipSync } from 'fflate'
import type { PowerBIPublishedModel, PowerBIReportSpec } from '@app/shared/powerbi'
import { buildGenieCertification, buildGenieSpace, certifiedChecks, genieQuestion, labelGenieAnswer } from '@app/server/databricks-genie'
import { compareWithPowerBI, DatabricksPlanError, planDatabricks, type Cell, type DatabricksPlan, type SourceRun, type TableResult, type ThreeWayOutcome } from '@app/server/databricks-plan'
import { renderDatabricksReport } from '@app/server/databricks-report'
import { loadPowerBISource, planPowerBIChecks } from '@app/server/powerbi-homologation'
import { PowerBIImportError } from '@app/server/powerbi'

type Json = Record<string, any>
type Arquivos = Record<string, Uint8Array>
type Caminho = 'sql' | 'metricView' | 'genie'
interface Relatorio { id: string; nome: string; nomeModelo?: string; area: string; modelo: string; semEndereco?: string }
interface Config { endereco: string; warehouse: string; catalogo: string; esquema: string; gruposPorPapel: Record<string, string>; grupoAcessoTotal: string; genie: string; criarVisoes: boolean; criarGenie: boolean; maximoDeConsultas: number; maximoDePerguntas: number }
interface Resumo { id: string; nome: string; estado: string; detalhe: string; pasta: boolean }

/** Situação esperada, com uma orientação para a pessoa. Não é defeito do kit. */
class Parada extends Error {}

const $ = (id: string) => document.getElementById(id)!
const html = (valor: unknown) => String(valor ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const agora = () => new Date().toLocaleString('pt-BR')
const mensagem = (e: unknown) => e instanceof Error ? e.message : String(e)

async function api(nome: string, corpo: Json = {}): Promise<{ codigo: number; json: Json }> {
  const r = await fetch(`../api/${nome}`, { method: 'POST', body: JSON.stringify(corpo) })
  const json = await r.json().catch(() => ({}))
  if (json.erro) throw json.parar ? new Parada(json.erro) : new Error(json.erro)
  return { codigo: r.status, json }
}
const salvar = async (arquivo: string, conteudo: unknown) => {
  const r = await fetch(`../api/salvar?arquivo=${encodeURIComponent(arquivo)}`, { method: 'POST', body: typeof conteudo === 'string' ? conteudo : `${JSON.stringify(conteudo, null, 1)}\n` })
  if (!r.ok) throw new Error(`não consegui gravar ${arquivo}`)
}
const passo = (texto: string, fracao?: number) => { $('passo').textContent = texto; if (fracao !== undefined) ($('barra') as HTMLProgressElement).value = fracao }
let fila: Promise<unknown> = Promise.resolve()
const registrar = (texto: string) => { const li = document.createElement('li'); li.textContent = texto; $('registro').prepend(li); fila = fila.then(() => api('passo', { texto })).catch(() => {}) }
setInterval(() => { api('sinal').catch(() => {}) }, 15000)

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
const erroDe = (j: Json) => String(j?.error?.['pbi.error']?.details?.[0]?.detail?.value || j?.error?.message || j?.message || j?.error?.code || j?.errorCode || j?.error_code || 'sem detalhe').slice(0, 600)

// ---------- 1. definição do modelo ----------
const ehModelo = (caminho: string) => /\.tmdl$|(?:^|\/)model\.bim$|(?:^|\/)DataModelSchema$|^DataModel$/i.test(caminho)

/** Partes devolvidas por getDefinition, já com o caminho que o leitor do projeto espera. */
function partesDe(definicao: Json): Arquivos {
  return Object.fromEntries((definicao.definition?.parts ?? []).filter((p: Json) => ehModelo(p.path)).map((p: Json) => [`Modelo.SemanticModel/${p.path}`, bytes(p.payload)]))
}

const ehRelatorio = (caminho: string) => /(?:^|\/)Report\/Layout$|(?:^|\/)definition\/.+\.json$|\.Report\/report\.json$/i.test(caminho)

interface Entrada { nomes: string[]; relatorio: Arquivos; modelo: Arquivos; publicado?: PowerBIPublishedModel }

/** Separa as páginas do relatório e o modelo, venham no mesmo arquivo ou em arquivos diferentes. */
async function lerEntrada(r: Relatorio): Promise<Entrada> {
  const { json } = await api('entrada', { id: r.id })
  const saida: Entrada = { nomes: json.arquivos.map((a: Json) => a.nome), relatorio: {}, modelo: {} }
  const relatorios: { partes: Arquivos; publicado?: PowerBIPublishedModel }[] = []
  for (const { nome, conteudo } of json.arquivos as { nome: string; conteudo: string }[]) {
    const dados = bytes(conteudo)
    if (/\.bim$/i.test(nome)) { saida.modelo['Modelo.SemanticModel/model.bim'] = dados; continue }
    if (/\.tmdl$/i.test(nome)) { saida.modelo[`Modelo.SemanticModel/definition/${nome}`] = dados; continue }
    let dentro: Arquivos
    try { dentro = unzipSync(dados, { filter: (f) => { const c = f.name.replace(/\\/g, '/'); return ehModelo(c) || ehRelatorio(c) } }) } catch {
      throw new Parada(`Não consegui abrir ${nome}. Se ele tem rótulo de confidencialidade com criptografia, peça uma cópia que a sua conta possa abrir fora do Power BI.`)
    }
    const partes = Object.entries(dentro).map(([k, v]) => [k.replace(/\\/g, '/'), v] as const)
    Object.assign(saida.modelo, Object.fromEntries(partes.filter(([k]) => ehModelo(k))))
    const paginas = Object.fromEntries(partes.filter(([k]) => ehRelatorio(k)))
    // O endereço do modelo publicado vem do arquivo inteiro, e não só das páginas.
    if (Object.keys(paginas).length) relatorios.push({ partes: paginas, publicado: loadPowerBISource(dados, /\.(?:pbix|pbit|zip)$/i.test(nome) ? nome : `${nome}.zip`, 1024 ** 3).spec.source.publishedModel })
  }
  // Numa pasta com o relatório e o arquivo do modelo, as páginas são as do relatório ligado ao serviço.
  const ligados = relatorios.filter((x) => x.publicado), escolhidos = ligados.length ? ligados : relatorios
  if (!escolhidos.length) throw new Parada(`Não achei as páginas do relatório em ${saida.nomes.join(', ')}. Coloque também o PBIX do relatório na pasta entrada\\${r.id}.`)
  if (escolhidos.length > 1) throw new Parada(`A pasta entrada\\${r.id} tem mais de um relatório. Use uma pasta para cada um.`)
  saida.relatorio = escolhidos[0]!.partes
  saida.publicado = escolhidos[0]!.publicado
  return saida
}

/** Endereço do modelo publicado: o de config.json ou o que vem no próprio PBIX. */
async function localizar(r: Relatorio, entrada: Entrada): Promise<{ relatorio: Relatorio; avisos: string[] }> {
  const { json } = await api('localizar', { id: r.id, modelo: entrada.publicado?.id ?? '', area: entrada.publicado?.workspace ?? '' })
  if (json.falta) return { relatorio: { ...r, semEndereco: json.falta }, avisos: [] }
  const outro = entrada.publicado?.id && entrada.publicado.id.toLowerCase() !== String(json.modelo).toLowerCase()
  return { relatorio: { ...r, area: json.area, modelo: json.modelo, nomeModelo: entrada.publicado?.name }, avisos: outro ? ['O endereço em config.json aponta para um modelo diferente do que o PBIX usa. Confira se os dois são do mesmo relatório.'] : [] }
}

interface Modelo { origem: string; principal: Arquivos; conferencia?: Arquivos; avisos: string[] }

async function obterModelo(r: Relatorio, entrada: Entrada): Promise<Modelo> {
  // Um arquivo com o modelo vale mais que a chamada: é a saída para quem não tem permissão no serviço.
  if (Object.keys(entrada.modelo).length) return { origem: `arquivo da pasta entrada: ${entrada.nomes.join(', ')}`, principal: entrada.modelo, avisos: ['O modelo veio de um arquivo, e não do serviço. Confirme que é a versão publicada hoje.'] }
  if (r.semEndereco) throw new Parada(r.semEndereco)
  const tentar = async (formato: string) => (await api('modelo', { area: r.area, modelo: r.modelo, formato })).json
  const tmsl = await tentar('TMSL')
  const tmdl = tmsl.recusa && tmsl.recusa.codigo !== 400 ? tmsl : await tentar('TMDL')
  const a = tmsl.recusa ? {} : partesDe(tmsl), b = tmdl.recusa ? {} : partesDe(tmdl)
  if (Object.keys(a).length && Object.keys(b).length) return { origem: 'serviço do Fabric, nos formatos TMSL e TMDL', principal: a, conferencia: b, avisos: [] }
  if (Object.keys(a).length || Object.keys(b).length) return { origem: `serviço do Fabric, só no formato ${Object.keys(a).length ? 'TMSL' : 'TMDL'}`, principal: Object.keys(a).length ? a : b, avisos: ['O serviço entregou o modelo em um formato só. Falta a segunda leitura independente das fórmulas.'] }
  const recusa = tmdl.recusa ?? tmsl.recusa ?? { codigo: 0, texto: 'a resposta veio sem o modelo' }
  await salvar(`${r.id}/pedido-ao-administrador.md`, textoDoPedido(r, recusa))
  throw new Parada(`O Fabric não entregou a definição do modelo (${recusa.codigo || 'sem código'}). ${motivo(recusa)} O pedido pronto para enviar está em ${r.id}/pedido-ao-administrador.md.`)
}

function motivo({ codigo, texto }: { codigo: number; texto: string }): string {
  if (/label|protect|encrypt|MIP/i.test(texto)) return 'O rótulo de confidencialidade do modelo impede a leitura pela sua conta.'
  if (/InsufficientScopes/i.test(texto)) return 'O aplicativo de login usado não tem autorização para ler definições no Fabric.'
  if (codigo === 401 || codigo === 403) return 'Sua conta pode ver o relatório, mas não tem permissão de leitura e gravação no modelo.'
  if (codigo === 404) return 'O modelo não foi encontrado na área indicada ou não está visível para a sua conta.'
  if (/NotSupported/i.test(texto)) return 'O Fabric não exporta a definição deste tipo de modelo.'
  return 'Veja o detalhe no pedido.'
}

const textoDoPedido = (r: Relatorio, recusa: { codigo: number; texto: string }) => `# Pedido ao administrador do Fabric

Preciso da definição do modelo semântico usado pelo relatório **${r.nome}**, para conferir as regras de cálculo dele no Databricks. O uso é só interno.

- Área de trabalho: \`${r.area}\`
- Modelo semântico: \`${r.modelo}\`${r.nomeModelo ? ` (${r.nomeModelo})` : ''}
- Resposta do Fabric em ${agora()}: ${recusa.codigo} ${recusa.texto.replace(/\s+/g, ' ').slice(0, 500)}

${motivo(recusa).replace('Sua conta', 'Minha conta').replace('pela sua conta', 'pela minha conta').replace('para a sua conta', 'para a minha conta')}

## Qualquer uma destas opções resolve
1. **Entregar só o arquivo.** Quem administra o modelo exporta a definição (TMDL, model.bim ou PBIT, sem dados) e me entrega por um meio interno. Não muda nenhuma permissão minha. Eu coloco o arquivo em \`entrada\\${r.id}\`, junto com o PBIX do relatório, e rodo de novo.
2. **Dar permissão de leitura e gravação só neste modelo.** É a exigência da Microsoft para a chamada "Get Semantic Model Definition". O papel de Colaborador na área também serve, mas alcança mais itens.
3. **Copiar o modelo para uma área de testes** onde eu tenha essa permissão, e me passar os códigos da área e do modelo novos.

Se o modelo tiver rótulo de confidencialidade com criptografia, também preciso do direito de uso que permite remover o rótulo (Microsoft Purview). Sem isso, só a opção 1 funciona.
${/InsufficientScopes/i.test(recusa.texto) ? '\nO login usado não tem o escopo pedido pelo Fabric. Instalar o módulo oficial `Az.Accounts` no computador resolve: o kit passa a usá-lo sozinho.\n' : ''}
## O que ainda vou precisar para comparar os números
- Leitura e **Build** no modelo, e a opção do locatário "Dataset Execute Queries REST API" ligada.
- No Databricks: acesso ao SQL, "Can use" em um SQL warehouse e \`SELECT\` nas tabelas de origem.

Referência: https://learn.microsoft.com/rest/api/fabric/semanticmodel/items/get-semantic-model-definition
`

/** Duas leituras independentes da mesma definição. O que não bater é dito, com o nome. */
function diferencas(a: PowerBIReportSpec['model'], b: PowerBIReportSpec['model']): string[] {
  const limpo = (t?: string) => (t ?? '').replace(/\s+/g, ' ').trim()
  const itens = (m: PowerBIReportSpec['model']) => new Map<string, string>([
    ...m.tables.flatMap((t) => [
      ...t.measures.map((x) => [`medida ${x.name}`, limpo(x.expression)] as const),
      ...t.columns.map((x) => [`coluna ${t.name}[${x.name}]`, `${x.dataType}|${limpo(x.expression)}`.toLowerCase()] as const),
      ...t.partitions.map((x) => [`origem de ${t.name} (${x.name})`, limpo(x.expression)] as const),
    ]),
    ...m.relationships.map((x) => [`relacionamento ${x.fromTable}[${x.fromColumn}] com ${x.toTable}[${x.toColumn}]`, `${x.isActive}|${x.crossFilteringBehavior}`] as const),
    ...m.roles.flatMap((x) => x.permissions.map((p) => [`regra ${x.name} em ${p.table}`, limpo(p.filterExpression)] as const)),
  ])
  const x = itens(a), y = itens(b)
  return [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k))
}

// ---------- 2. conversão ----------
interface Planos { entregue: DatabricksPlan; comparado: DatabricksPlan; filtros: string[]; avisos: string[] }

async function converter(r: Relatorio, entrada: Entrada, modelo: Modelo, c: Config): Promise<Planos> {
  const ler = (partes: Arquivos) => loadPowerBISource(zipSync({ ...entrada.relatorio, ...partes }, { level: 0 }), `${r.nome}.zip`, 1024 ** 3)
  const fonte = ler(modelo.principal), avisos = [...modelo.avisos]
  if (modelo.conferencia) {
    const nomes = diferencas(fonte.spec.model, ler(modelo.conferencia).spec.model)
    if (nomes.length) avisos.push(`As duas leituras da definição discordam em ${nomes.length} item(ns): ${nomes.slice(0, 12).join('; ')}${nomes.length > 12 ? '…' : ''}. Confira esses itens antes de aprovar.`)
  }
  const verificacoes = planPowerBIChecks(fonte)
  const alvo = { catalog: c.catalogo || 'catalogo_a_definir', schema: c.esquema || 'esquema_a_definir', groups: c.gruposPorPapel, fullAccessGroup: c.grupoAcessoTotal || undefined }
  const entregue = { ...planDatabricks(fonte.spec, verificacoes, alvo), report: r.nome }
  let comparado = entregue
  if (fonte.spec.model.roles.length) {
    // Quem pode ler a definição vê todas as linhas no Power BI. A comparação lê as tabelas direto, com a permissão da própria pessoa.
    comparado = { ...planDatabricks({ ...fonte.spec, model: { ...fonte.spec.model, roles: [] } }, verificacoes, alvo), report: r.nome }
    avisos.push('O modelo tem regras de acesso por linha. Os números foram comparados sem elas, como uma conta que edita o modelo os vê. As regras convertidas estão em 1-visoes-base.sql e precisam ser testadas com uma pessoa de cada papel.')
  }
  if (comparado.checks.some((x) => x.sql?.includes('UNICODE_CI'))) avisos.push('Há visuais com o primeiro ou o último valor de um texto. Essa tradução ainda não foi comprovada contra um Power BI de verdade: vale só onde a comparação abaixo der igual.')
  const bloqueadas = entregue.baseViews.filter((v) => v.reason)
  for (const v of bloqueadas) avisos.push(`A visão ${v.name} não pode ser criada: ${v.reason}`)
  const filtros = (fonte.spec.filterContext ?? []).filter((f) => f.scope === 'report').map((f) => f.description)
  return { entregue, comparado, filtros, avisos }
}

async function gravarConversao(id: string, p: DatabricksPlan) {
  const sql = (itens: string[]) => `${itens.join(';\n\n')}${itens.length ? ';\n' : ''}`
  await salvar(`${id}/plano.json`, p)
  await salvar(`${id}/1-visoes-base.sql`, sql(p.baseViews.map((v) => v.sql ?? `-- ${v.base}: ${v.reason}`)))
  await salvar(`${id}/2-metric-views.sql`, sql(p.metricViews.map((v) => v.sql)))
  await salvar(`${id}/3-verificacoes-dos-dados.sql`, sql(p.integrity.map((v) => `-- ${v.title}: precisa dar 0\n${v.sql}`)))
  await salvar(`${id}/4-linhagem-no-unity-catalog.sql`, sql(p.catalogChecks))
  await salvar(`${id}/5-consultas-de-conferencia.sql`, sql(p.checks.map((v) => `-- ${v.title}\n${v.sql ?? `-- não convertida: ${v.reason}`}`)))
  const linha = (nome: string, motivo?: string) => `- **${nome}**: ${motivo || 'sem motivo registrado'}`
  await salvar(`${id}/nao-converte.md`, [
    `# ${p.report}: o que não converte`, '',
    '## Medidas sem tradução', '', ...(p.measures.filter((m) => m.status === 'not-converted').map((m) => linha(m.name, m.reason))), '',
    '## Medidas só em SQL (não cabem na metric view)', '', ...(p.measures.filter((m) => m.status === 'sql-only').map((m) => linha(m.name, m.reason))), '',
    '## Tabelas', '', ...(p.tables.filter((t) => t.reason).map((t) => linha(t.table, t.reason))), '',
    '## Colunas', '', ...(p.unavailableColumns.map((t) => linha(t.column, t.reason))), '',
    '## Visuais e consultas', '', ...(p.visuals.filter((v) => v.reason).map((v) => linha(v.title, v.reason))), ...(p.checks.filter((v) => !v.sql).map((v) => linha(v.title, v.reason))), '',
  ].join('\n'))
}

// ---------- 3. resultados ----------
interface Corrida extends SourceRun { faltas: Map<string, string> }
const corrida = (engine: string): Corrida => ({ engine, results: [], faltas: new Map() })

async function lerPowerBI(r: Relatorio, plano: DatabricksPlan, limite: number): Promise<{ corrida: Corrida; avisos: string[] }> {
  const c = corrida(`Power BI, modelo publicado, em ${agora()}`), avisos: string[] = []
  const atualizado = async () => { const { codigo, json } = await api('atualizacao', { area: r.area, modelo: r.modelo }); return codigo === 200 ? json.value?.[0] : undefined }
  const antes = await atualizado()
  let seguidas = 0
  for (const [i, check] of plano.checks.entries()) {
    if (!check.sql) continue
    if (c.results.length + c.faltas.size >= limite) { c.faltas.set(check.id, `passa do limite de ${limite} consultas em config.json`); continue }
    passo(`${r.nome}: consultando o Power BI (${i + 1} de ${plano.checks.length})`)
    const { json } = await api('consulta', { area: r.area, modelo: r.modelo, dax: check.dax })
    const tabela = json.results?.[0]?.tables?.[0], erro = json.results?.[0]?.error || tabela?.error || (tabela ? undefined : json.error || { message: 'resposta sem tabela' })
    if (erro) {
      c.faltas.set(check.id, `o Power BI não respondeu: ${erroDe({ error: erro })}`)
      if (++seguidas === 4 && !c.results.length) throw new Parada(`Sem acesso aos valores do modelo. É preciso Leitura e Build no modelo e a opção "Dataset Execute Queries REST API" ligada. Resposta: ${erroDe({ error: erro })}`)
      continue
    }
    const linhas = (tabela.rows ?? []).map((l: Json) => Object.values(l) as Cell[])
    const colunas = check.keys.length + check.values.length
    // O serviço corta em 100 mil linhas ou 1 milhão de valores, sem dar erro.
    c.results.push({ id: check.id, columns: colunas, rows: linhas, truncated: linhas.length >= 100_000 || linhas.length * colunas >= 1_000_000 })
  }
  const depois = await atualizado()
  if (antes?.endTime) c.engine += `; dados atualizados em ${new Date(antes.endTime).toLocaleString('pt-BR')}`
  if (antes?.requestId !== depois?.requestId) avisos.push('O modelo foi atualizado durante a leitura. Rode de novo antes de concluir algo.')
  return { corrida: c, avisos }
}

const NUMERO = /^(?:BYTE|SHORT|INT|LONG|FLOAT|DOUBLE|DECIMAL|TINYINT|SMALLINT|BIGINT)$/
/** O Databricks devolve tudo como texto; o tipo vem no manifesto. */
function tabelaDe(manifesto: Json, dados: (string | null)[][]): { columns: string[]; rows: Cell[][] } {
  const colunas: Json[] = manifesto?.schema?.columns ?? []
  return { columns: colunas.map((c) => c.name), rows: dados.map((l) => l.map((v, i) => v === null ? null : NUMERO.test(colunas[i]?.type_name) ? Number(v) : colunas[i]?.type_name === 'BOOLEAN' ? v === 'true' : v)) }
}

class ErroSql extends Error { constructor(texto: string, readonly codigo: string) { super(texto) } }

async function executar(sql: string, rota = 'databricks/consulta') {
  let { codigo, json } = await api(rota, { sql })
  for (let i = 0; json.status && ['PENDING', 'RUNNING'].includes(json.status.state); i++) {
    if (i > 200) throw new Error('a consulta passou de 10 minutos')
    await pausa(Math.min(5000, 1000 + i * 250));
    ({ codigo, json } = await api('databricks/estado', { id: json.statement_id }))
  }
  if (codigo >= 400) throw new Parada(`O Databricks recusou a consulta (${codigo}): ${erroDe(json)}`)
  if (json.status?.state !== 'SUCCEEDED') throw new ErroSql(erroDe(json.status ?? {}), String(json.status?.error?.error_code ?? json.status?.state ?? ''))
  const dados: (string | null)[][] = [...(json.result?.data_array ?? [])]
  for (let parte = json.result?.next_chunk_index; parte !== undefined && parte !== null;) {
    const proxima = (await api('databricks/parte', { id: json.statement_id, parte })).json
    if (!proxima.data_array) throw new Error('uma parte do resultado não chegou')
    dados.push(...proxima.data_array)
    parte = proxima.next_chunk_index
  }
  return { ...tabelaDe(json.manifest, dados), truncated: json.manifest?.truncated === true }
}

const SEM_ACESSO = /PERMISSION|INSUFFICIENT_PRIV|does not have|not authorized|UNAUTHORIZED/i
const NAO_EXISTE = /TABLE_OR_VIEW_NOT_FOUND|SCHEMA_NOT_FOUND|CATALOG_NOT_FOUND/

/** Troca cada visão base pela consulta que a define. Assim nada precisa ser criado no Unity Catalog. */
export function semVisoes(plano: DatabricksPlan, sql: string): string {
  return plano.baseViews.reduce((texto, v) => {
    const nome = `\`${plano.target.catalog}\`.\`${plano.target.schema}\`.\`${v.name}\``
    return v.sql && texto.includes(nome) ? texto.replaceAll(nome, () => `(\n${v.sql.replace(/^CREATE OR REPLACE VIEW [^\n]+ AS\n/, '')}\n)`) : texto
  }, sql)
}

async function lerDatabricks(r: Relatorio, plano: DatabricksPlan, referencia: Corrida, caminho: 'sql' | 'metricView', config: Config): Promise<Corrida> {
  const c = corrida(`Databricks, ${caminho === 'sql' ? 'direto nas tabelas de origem, sem criar nada' : 'metric views no Unity Catalog'}, em ${agora()}`)
  const prontos = new Map(referencia.results.filter((x) => !x.truncated).map((x) => [x.id, x]))
  const checks = plano.checks.filter((x) => x[caminho] && prontos.has(x.id))
  for (const [i, check] of checks.entries()) {
    passo(`${r.nome}: consultando o Databricks, ${caminho === 'sql' ? 'SQL' : 'metric view'} (${i + 1} de ${checks.length})`)
    const sql = caminho === 'sql' ? semVisoes(plano, check.sql!) : check.metricView!
    try { c.results.push({ id: check.id, ...await executar(sql), sql }) } catch (e) {
      if (!(e instanceof ErroSql)) { if (e instanceof Parada) throw e; c.faltas.set(check.id, mensagem(e)); continue }
      const texto = `${e.codigo} ${e.message}`
      if (NAO_EXISTE.test(texto) && caminho === 'metricView') { c.faltas.set('*', `as metric views ainda não existem em ${config.catalogo}.${config.esquema}`); return c }
      if (NAO_EXISTE.test(texto)) c.faltas.set(check.id, `tabela de origem não encontrada: ${e.message}`)
      else if (SEM_ACESSO.test(texto)) c.faltas.set(check.id, `sem permissão no Unity Catalog: ${e.message}`)
      else if (/too large|exceed|limit/i.test(texto)) c.faltas.set(check.id, `o resultado é grande demais: ${e.message}`)
      else c.results.push({ id: check.id, rows: [], error: e.message, sql })
    }
  }
  return c
}

async function perguntarGenie(r: Relatorio, plano: DatabricksPlan, certificadas: DatabricksPlan['checks'], espaco: string, limite: number): Promise<Corrida> {
  const c = corrida(`Genie ${espaco}, em ${agora()}`)
  // Visuais primeiro e, entre eles, os que a Genie não recebeu como exemplo.
  const visuais = certificadas.filter((x) => x.kind === 'visual')
  const ordem = [...visuais.filter((_, i) => i % 2), ...certificadas.filter((x) => x.kind !== 'visual'), ...visuais.filter((_, i) => i % 2 === 0)]
  for (const [i, check] of ordem.entries()) {
    if (i >= limite) { c.faltas.set(check.id, `passa do limite de ${limite} perguntas em config.json`); continue }
    passo(`${r.nome}: perguntando à Genie (${i + 1} de ${Math.min(limite, ordem.length)})`)
    try {
      const inicio = await api('genie/perguntar', { espaco, pergunta: genieQuestion(check) })
      if (inicio.codigo >= 400) throw new Parada(`A Genie recusou a pergunta (${inicio.codigo}): ${erroDe(inicio.json)}`)
      const conversa = inicio.json.conversation_id ?? inicio.json.conversation?.id, id = inicio.json.message_id ?? inicio.json.message?.id
      let m: Json = {}
      for (let n = 0; n < 120 && !['COMPLETED', 'FAILED', 'CANCELLED', 'QUERY_RESULT_EXPIRED'].includes(m.status); n++) { await pausa(Math.min(15000, 1000 * 1.3 ** n)); m = (await api('genie/mensagem', { espaco, conversa, mensagem: id })).json }
      if (m.status !== 'COMPLETED') { c.faltas.set(check.id, `a Genie não concluiu a resposta: ${m.error?.error ?? m.status ?? 'sem estado'}`); continue }
      const anexo = (m.attachments ?? []).filter((x: Json) => x.query?.query).at(-1)
      if (!anexo) { c.faltas.set(check.id, 'a Genie respondeu sem consultar os dados'); continue }
      const { json } = await api('genie/resultado', { espaco, conversa, mensagem: id, anexo: anexo.attachment_id ?? anexo.id })
      const s = json.statement_response
      if (s?.status?.state !== 'SUCCEEDED') { c.faltas.set(check.id, `o resultado da Genie não chegou: ${erroDe(s?.status ?? json)}`); continue }
      if (s.result?.next_chunk_index) { c.faltas.set(check.id, 'o resultado da Genie veio em mais de uma parte'); continue }
      c.results.push({ id: check.id, ...tabelaDe(s.manifest, s.result?.data_array ?? []), truncated: s.manifest?.truncated === true, sql: anexo.query.query } as TableResult)
    } catch (e) { if (e instanceof Parada) throw e; c.faltas.set(check.id, mensagem(e)) }
  }
  return c
}

/** Falta de permissão, limite e resposta incompleta não são diferença de número: saem como "não conferido", com o motivo. */
function comparar(plano: DatabricksPlan, corridas: Partial<Record<'powerbi' | Caminho, Corrida>>): ThreeWayOutcome[] {
  return compareWithPowerBI(plano, corridas).map((o) => ({ ...o, routes: Object.fromEntries(Object.entries(o.routes).map(([rota, v]) => {
    const falta = corridas.powerbi?.faltas.get(o.id) ?? corridas[rota as Caminho]?.faltas.get(o.id) ?? corridas[rota as Caminho]?.faltas.get('*')
    return [rota, v.status === 'pending' && falta ? { status: 'pending', reason: falta } : v]
  })) as ThreeWayOutcome['routes'] }))
}

// ---------- 4. origem dos dados no Databricks ----------
interface Origem { titulo: string; valor: string; tom: string }
async function conferirOrigem(r: Relatorio, plano: DatabricksPlan): Promise<{ itens: Origem[]; bruto: Json[] }> {
  const itens: Origem[] = [], bruto: Json[] = []
  const rodar = async (titulo: string, sql: string, ler: (t: { columns: string[]; rows: Cell[][] }) => Omit<Origem, 'titulo'>) => {
    try { const t = await executar(sql); itens.push({ titulo, ...ler(t) }); bruto.push({ titulo, ...t }) } catch (e) { itens.push({ titulo, valor: `não conferido: ${mensagem(e)}`, tom: 'wait' }) }
  }
  for (const [i, v] of plano.integrity.entries()) {
    passo(`${r.nome}: conferindo a qualidade das chaves e dos textos (${i + 1} de ${plano.integrity.length})`)
    await rodar(v.title, semVisoes(plano, v.sql), (t) => { const n = Number(t.rows[0]?.[0] ?? Number.NaN); return n === 0 ? { valor: 'sem problemas', tom: 'ok' } : { valor: `${n} caso(s); os números podem divergir por isso`, tom: 'bad' } })
  }
  passo(`${r.nome}: procurando a origem no Unity Catalog`)
  for (const sql of plano.catalogChecks) {
    const linhagem = /table_lineage/.test(sql), tabela = /table_schema = '([^']*)' AND table_name = '([^']*)'/.exec(sql)
    await rodar(linhagem ? 'De onde as tabelas de origem recebem dados' : `Colunas de ${tabela?.slice(1).join('.') ?? 'uma tabela'}`, sql, (t) => t.rows.length
      ? { valor: linhagem ? t.rows.slice(0, 20).map((l) => `${l[0] ?? '?'} alimenta ${l[1]}`).join('; ') : `${t.rows.length} coluna(s) encontradas`, tom: 'ok' }
      : { valor: linhagem ? 'nenhum registro nos últimos 90 dias' : 'tabela não encontrada, ou sem permissão para vê-la', tom: 'wait' })
  }
  return { itens, bruto }
}

// ---------- condução ----------
async function criarVisoes(plano: DatabricksPlan, avisos: string[]) {
  if (plano.baseViews.some((v) => v.reason)) { avisos.push('As visões não foram criadas, porque uma delas não pôde ser convertida por inteiro.'); return }
  for (const v of [...plano.baseViews, ...plano.metricViews]) {
    passo(`Criando ${v.name}`)
    // Sem OR REPLACE: uma visão que já existe nunca é trocada.
    try { await executar(v.sql!.replace(/^CREATE OR REPLACE VIEW/, 'CREATE VIEW'), 'databricks/criar'); registrar(`Criada: ${v.name}`) } catch (e) {
      if (e instanceof ErroSql && /ALREADY_EXISTS/.test(`${e.codigo} ${e.message}`)) avisos.push(`${v.name} já existia e não foi trocada. Se ela for de uma versão anterior, apague-a no Databricks e rode de novo.`)
      else { avisos.push(`${v.name} não foi criada: ${mensagem(e)}`); return }
    }
  }
}

function pagina(plano: DatabricksPlan, resultado: ThreeWayOutcome[], motores: Json, modelo: string, avisos: string[], origem: Origem[]) {
  const extra = `<h2>Como o modelo foi obtido</h2><p>${html(modelo)}.</p>
${avisos.length ? `<h2>Leia antes de concluir</h2><ul>${avisos.map((a) => `<li>${html(a)}</li>`).join('')}</ul>` : ''}
${origem.length ? `<h2>Dados de origem no Databricks</h2><div class="scroll"><table><thead><tr><th scope="col">Verificação</th><th scope="col">Resultado</th></tr></thead><tbody>${origem.map((o) => `<tr><td>${html(o.titulo)}</td><td class="${o.tom}">${html(o.valor)}</td></tr>`).join('')}</tbody></table></div>` : ''}
`
  return renderDatabricksReport(plano, resultado, { engines: motores, generatedAt: agora() }).replace('<h2>Onde cada caminho rodou</h2>', (t) => `${extra}${t}`)
}

async function tratar(pedido: Relatorio, c: Config): Promise<Resumo> {
  passo(`${pedido.nome}: lendo a definição do modelo`)
  const entrada = await lerEntrada(pedido)
  const { relatorio: r, avisos: doEndereco } = await localizar(pedido, entrada)
  const modelo = await obterModelo(r, entrada)
  registrar(`${r.nome}: modelo obtido (${modelo.origem})`)
  passo(`${r.nome}: convertendo as medidas`)
  const { entregue, comparado, filtros, avisos } = await converter(r, entrada, modelo, c)
  avisos.unshift(...doEndereco)
  await gravarConversao(r.id, entregue)
  const conta = (s: string) => entregue.measures.filter((m) => m.status === s).length
  registrar(`${r.nome}: ${conta('converted')} medida(s) convertida(s), ${conta('sql-only')} só em SQL, ${conta('not-converted')} não convertida(s)`)

  const corridas: Partial<Record<'powerbi' | Caminho, Corrida>> = {}
  let origem: Origem[] = []
  const motores = () => Object.fromEntries(Object.entries(corridas).filter(([, x]) => x.results.length).map(([k, x]) => [k, x.engine]))
  // Cada etapa grava o que já tem: uma parada no meio não perde o que foi feito.
  const gravar = async () => {
    const resultado = comparar(comparado, corridas), certificadas = certifiedChecks(comparado, resultado), data = new Date().toISOString()
    await salvar(`${r.id}/relatorio.html`, pagina(comparado, resultado, motores(), modelo.origem, avisos, origem))
    await salvar(`${r.id}/evidencia.json`, { kind: 'PowerBIDatabricksEvidence', version: 1, generatedAt: data, report: r.nome, engines: motores(), avisos, outcomes: resultado, ...(corridas.genie ? { genieLabels: corridas.genie.results.map((x) => ({ id: x.id, ...labelGenieAnswer(comparado, certificadas, x.sql) })) } : {}) })
    await salvar(`${r.id}/genie-espaco.json`, buildGenieSpace(comparado, certificadas, filtros))
    await salvar(`${r.id}/genie-selo.json`, buildGenieCertification(comparado, certificadas, data))
    await salvar(`${r.id}/genie-perguntas.json`, certificadas.map((x) => ({ id: x.id, question: genieQuestion(x) })))
    for (const [nome, x] of Object.entries(corridas)) await salvar(`${r.id}/valores-${nome}.json`, { engine: x.engine, results: x.results, faltas: Object.fromEntries(x.faltas) })
    return { resultado, certificadas }
  }
  let parada = ''
  try {
    if (!comparado.checks.some((x) => x.sql)) throw new Parada('Nenhuma consulta pôde ser convertida, então não há o que comparar. Os motivos estão em nao-converte.md; o mais comum é a origem de uma tabela não ter sido reconhecida.')
    if (r.semEndereco) throw new Parada(`As medidas foram convertidas, mas os números não foram comparados. ${r.semEndereco}`)
    const pbi = await lerPowerBI(r, comparado, c.maximoDeConsultas)
    corridas.powerbi = pbi.corrida; avisos.push(...pbi.avisos)
    if (!pbi.corrida.results.length) throw new Parada('O Power BI não devolveu nenhum valor para comparar.')
    await gravar()
    if (!c.endereco || !c.warehouse) throw new Parada('A comparação com o Databricks não rodou: preencha "endereco" e "warehouse" em config.json.')
    // Um modelo importado mostra os dados da última atualização; o Databricks mostra os de agora.
    avisos.push('O Databricks foi lido agora. Se o modelo do Power BI for importado, os dados dele são os da última atualização. Uma diferença só nos dias mais recentes costuma vir daí.')
    corridas.sql = await lerDatabricks(r, comparado, corridas.powerbi, 'sql', c)
    ;({ itens: origem } = await conferirOrigem(r, comparado).then(async (x) => { await salvar(`${r.id}/origem-no-unity-catalog.json`, x.bruto); return x }))
    if (!c.catalogo || !c.esquema) throw new Parada('O SQL foi comparado. A metric view e a Genie ficaram de fora: preencha "catalogo" e "esquema" em config.json com o lugar onde as visões estão ou serão criadas.')
    if (c.criarVisoes) await criarVisoes(entregue, avisos)
    corridas.metricView = await lerDatabricks(r, comparado, corridas.powerbi, 'metricView', c)
    const { certificadas } = await gravar()
    if (!corridas.metricView.results.length) avisos.push('A metric view e a Genie não foram comparadas, porque as visões ainda não existem no Unity Catalog. Quem administra o esquema pode criá-las com 1-visoes-base.sql e 2-metric-views.sql.')
    else {
      let espaco = c.genie
      if (!espaco && c.criarGenie && certificadas.length) {
        const { codigo, json } = await api('genie/criar', buildGenieSpace(comparado, certificadas, filtros))
        if (codigo >= 400 || !json.space_id) avisos.push(`A Genie não foi criada (${codigo}): ${erroDe(json)}`)
        else { espaco = json.space_id; avisos.push(`Genie criada: ${espaco}. Ponha esse código em "genie", no config.json, e volte "criarGenie" para false.`) }
      }
      if (!espaco) avisos.push('A Genie não foi comparada: falta o código dela em "genie", no config.json.')
      else if (!certificadas.length) avisos.push('A Genie não foi perguntada, porque nenhuma consulta da metric view bateu com o Power BI ainda.')
      else corridas.genie = await perguntarGenie(r, comparado, certificadas, espaco, c.maximoDePerguntas)
    }
  } catch (e) { parada = mensagem(e); avisos.unshift(parada); registrar(`${r.nome}: ${parada}`) }
  const { resultado } = await gravar()
  const rota = (k: Caminho, s: string) => resultado.filter((o) => o.routes[k].status === s).length
  const linha = ([['sql', 'SQL'], ['metricView', 'Metric view'], ['genie', 'Genie']] as const).map(([k, t]) => `${t}: ${rota(k, 'passed')} iguais, ${rota(k, 'divergent')} diferentes, ${rota(k, 'pending')} não conferidas`).join('. ')
  registrar(`${r.nome}: ${linha}`)
  const diferentes = (['sql', 'metricView', 'genie'] as const).some((k) => rota(k, 'divergent'))
  const estado = diferentes ? 'Há diferenças' : parada ? 'Parou antes do fim' : !rota('sql', 'passed') || rota('sql', 'pending') ? 'Conferido em parte' : 'SQL igual ao Power BI'
  return { id: r.id, nome: r.nome, estado, detalhe: `${parada ? `${parada} ` : ''}${linha}.`, pasta: true }
}

const indice = (itens: Resumo[]) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Do Power BI ao Databricks</title><style>
:root{color-scheme:light dark}body{font:16px/1.55 "Segoe UI",system-ui,sans-serif;max-width:880px;margin:auto;padding:40px 20px}h1{font-size:1.8rem;margin:0 0 8px}article{border-top:1px solid #8886;padding:18px 0}h2{font-size:1.15rem;margin:0}p{margin:4px 0;max-width:72ch}</style></head><body>
<h1>Do Power BI ao Databricks</h1><p>Rodado em ${agora()}. O Power BI é a referência. Estes arquivos têm dados internos e ficam só nesta pasta.</p>
${itens.map((i) => `<article><h2>${html(i.nome)}</h2><p><strong>${html(i.estado)}</strong></p><p>${html(i.detalhe)}</p>${i.pasta ? `<p><a href="${i.id}/relatorio.html">Abrir a comparação</a> · <a href="${i.id}/nao-converte.md">O que não converte</a></p>` : ''}</article>`).join('')}</body></html>`

async function principal() {
  const { json } = await api('config')
  const padrao: Config = { endereco: '', warehouse: '', catalogo: '', esquema: '', gruposPorPapel: {}, grupoAcessoTotal: '', genie: '', criarVisoes: false, criarGenie: false, maximoDeConsultas: 400, maximoDePerguntas: 20 }
  const c: Config = { ...padrao, ...json.config.databricks }
  const pedidos: Relatorio[] = (json.relatorios as Json[]).map((x) => ({ id: x.id, nome: x.nome, area: '', modelo: '' }))
  const resumos: Resumo[] = []
  for (const [i, r] of pedidos.entries()) {
    passo('Preparando…', i / pedidos.length)
    try { resumos.push(await tratar(r, c)) } catch (e) {
      const esperado = e instanceof Parada || e instanceof PowerBIImportError || e instanceof DatabricksPlanError
      registrar(`${r.nome}: ${mensagem(e)}`)
      resumos.push({ id: r.id, nome: r.nome, estado: esperado ? 'Parou antes do fim' : 'Falhou', detalhe: mensagem(e), pasta: false })
    }
    await salvar('relatorio.html', indice(resumos))
  }
  passo('Pronto. O relatório abre em seguida.', 1)
  await fila
  await api('fim')
}
principal().catch(async (e) => { passo(`Parei: ${mensagem(e)}`); registrar(`Parei: ${mensagem(e)}`); await fila; await api('fim').catch(() => {}) })
