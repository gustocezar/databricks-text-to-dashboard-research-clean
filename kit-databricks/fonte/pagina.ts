// Leva um relatório do Power BI ao Databricks sem sair deste computador: lê o modelo publicado, converte e compara os resultados.
// Também recria o próprio relatório e compara a tela de cada versão com a do original (copia.ts e a pasta visual).
// As regras de conversão e de comparação são as do projeto; aqui ficam só a ordem do trabalho e a conversa com homologar.ps1.
import { unzipSync, zipSync } from 'fflate'
import type { PowerBIPublishedModel, PowerBIReportSpec } from '@app/shared/powerbi'
import { buildGenieCertification, buildGenieSpace, certifiedChecks, genieQuestion, labelGenieAnswer } from '@app/server/databricks-genie'
import { compareWithPowerBI, DatabricksPlanError, planDatabricks, type Cell, type DatabricksPlan, type SourceRun, type TableResult, type ThreeWayOutcome } from '@app/server/databricks-plan'
import { proveVisuals, renderVisualProof } from '@app/server/databricks-proof'
import { renderDatabricksReport } from '@app/server/databricks-report'
import { applyUnityCatalog, buildEntityMap, summarizeEntityMap, unityQueries, type EntityMap } from '@app/server/powerbi-entity-map'
import { renderEntityMap } from '@app/server/powerbi-entity-map-html'
import { loadPowerBISource, planPowerBIChecks } from '@app/server/powerbi-homologation'
import { PowerBIImportError } from '@app/server/powerbi'
import { useServiceDay } from '@app/server/powerbi-filters'
import { avisoDeFiltros, camposDisponiveis, filtrosGravados, lerDados, montarCatalogo, telaCatalogo, type DadosDoCatalogo, type Mapa } from './catalogo'
import { copiar, type Comparacao, type Copia, type Publicado } from './copia'
import { arquivos, el, FaltaResposta, lista, marcar, numero, responderSozinho, tela, texto, type Campo, type Item } from './telas'
import { converterRelatorio } from './visual/converter.js'

type Json = Record<string, any>
type Arquivos = Record<string, Uint8Array>
type Caminho = 'sql' | 'metricView' | 'genie'
interface Relatorio { id: string; nome: string; nomeModelo?: string; area: string; modelo: string; semEndereco?: string; areaDoRelatorio?: string; publicado?: Publicado }
interface Config { endereco: string; warehouse: string; catalogo: string; esquema: string; gruposPorPapel: Record<string, string>; grupoAcessoTotal: string; genies: Record<string, string>; criarVisoes: boolean; continuar: boolean; maximoDeConsultas: number; maximoDePerguntas: number }
interface Resumo { id: string; nome: string; estado: string; detalhe: string; paginas: [string, string][] }
interface Fazer { databricks: boolean; copia: boolean; catalogo: boolean }

/** Situação esperada, com uma orientação para a pessoa. Não é defeito do kit. */
class Parada extends Error {}
/** O serviço recusou ou não respondeu a uma consulta. Uma sozinha não encerra o trabalho. */
class FalhaDoServico extends Error {}
/** O serviço não entregou o modelo, mas a pessoa pode ter o arquivo dele. */
class SemModelo extends Parada {}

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
const gravar = async (arquivo: string, dados: Uint8Array) => {
  const r = await fetch(`../api/gravar?arquivo=${encodeURIComponent(arquivo)}`, { method: 'POST', body: dados as BodyInit })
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

interface Original { nome: string; dados: Uint8Array }
interface Entrada { /** PBIX grande demais: vieram as páginas, sem o modelo e os dados. */ semDados?: boolean; nomes: string[]; relatorio: Arquivos; modelo: Arquivos; publicado?: PowerBIPublishedModel; original: Original }

/** Separa as páginas do relatório e o modelo, venham no mesmo arquivo ou em arquivos diferentes. */
async function lerEntrada(r: Relatorio): Promise<Entrada> {
  const { json } = await api('entrada', { id: r.id })
  const saida: Entrada = { nomes: json.arquivos.map((a: Json) => a.nome), relatorio: {}, modelo: {}, original: { nome: '', dados: new Uint8Array() } }
  const relatorios: { partes: Arquivos; publicado?: PowerBIPublishedModel; original: Original }[] = []
  for (const { nome, conteudo, semDados } of json.arquivos as { nome: string; conteudo: string; semDados?: boolean }[]) {
    if (semDados) saida.semDados = true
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
    const original = { nome: /\.(?:pbix|pbit|zip)$/i.test(nome) ? nome : `${nome}.zip`, dados }
    if (Object.keys(paginas).length) relatorios.push({ partes: paginas, original, publicado: loadPowerBISource(dados, original.nome, 1024 ** 3).spec.source.publishedModel })
  }
  // Numa pasta com o relatório e o arquivo do modelo, as páginas são as do relatório ligado ao serviço.
  const ligados = relatorios.filter((x) => x.publicado), escolhidos = ligados.length ? ligados : relatorios
  if (!escolhidos.length) throw new Parada(`Não achei as páginas do relatório em ${saida.nomes.join(', ')}. Coloque também o PBIX do relatório na pasta entrada\\${r.id}.`)
  if (escolhidos.length > 1) throw new Parada(`A pasta entrada\\${r.id} tem mais de um relatório. Use uma pasta para cada um.`)
  saida.relatorio = escolhidos[0]!.partes
  saida.publicado = escolhidos[0]!.publicado
  saida.original = escolhidos[0]!.original
  return saida
}

/** Todas as partes do relatório, com o mesmo caminho venham de um PBIX ou de um projeto em .zip. */
const partesDoRelatorio = ({ dados }: Original): Arquivos => Object.fromEntries(Object.entries(unzipSync(dados, { filter: (f) => /(?:^|\/)(?:[^/]+\.)?Report\/(?:definition|StaticResources)\//.test(f.name.replace(/\\/g, '/')) }))
  .map(([k, v]) => [k.replace(/\\/g, '/').replace(/^.*?(?:[^/]+\.)?Report\/(?=definition|StaticResources)/, 'Report/'), v]))

/** Endereço do modelo publicado: o informado na tela ou o que vem no próprio PBIX. */
async function localizar(r: Relatorio, entrada: Entrada, endereco: string): Promise<{ relatorio: Relatorio; avisos: string[] }> {
  const { json } = await api('localizar', { id: r.id, modelo: entrada.publicado?.id ?? '', area: entrada.publicado?.workspace ?? '', endereco })
  if (json.falta) return { relatorio: { ...r, semEndereco: json.falta }, avisos: [] }
  const outro = entrada.publicado?.id && entrada.publicado.id.toLowerCase() !== String(json.modelo).toLowerCase()
  return { relatorio: { ...r, area: json.area, modelo: json.modelo, nomeModelo: entrada.publicado?.name, areaDoRelatorio: json.areaDoRelatorio, publicado: json.publicado }, avisos: outro ? ['O endereço informado aponta para um modelo diferente do que o PBIX usa. Confira se os dois são do mesmo relatório.'] : [] }
}

interface Modelo { origem: string; principal: Arquivos; conferencia?: Arquivos; avisos: string[] }

async function obterModelo(r: Relatorio, entrada: Entrada): Promise<Modelo> {
  // Um arquivo com o modelo vale mais que a chamada: é a saída para quem não tem permissão no serviço.
  if (Object.keys(entrada.modelo).length) return { origem: `arquivo da pasta entrada: ${entrada.nomes.join(', ')}`, principal: entrada.modelo, avisos: ['O modelo veio de um arquivo, e não do serviço. Confirme que é a versão publicada hoje.'] }
  const grande = entrada.semDados ? 'O PBIX é grande: o kit leu só as páginas dele, e não o modelo que está dentro.' : ''
  if (r.semEndereco) throw new Parada([grande, r.semEndereco, grande && 'Outra saída é juntar um PBIT, que traz o modelo sem os dados.'].filter(Boolean).join(' '))
  const tentar = async (formato: string) => (await api('modelo', { area: r.area, modelo: r.modelo, formato })).json
  const tmsl = await tentar('TMSL')
  const tmdl = tmsl.recusa && tmsl.recusa.codigo !== 400 ? tmsl : await tentar('TMDL')
  const a = tmsl.recusa ? {} : partesDe(tmsl), b = tmdl.recusa ? {} : partesDe(tmdl)
  if (Object.keys(a).length && Object.keys(b).length) return { origem: 'serviço do Fabric, nos formatos TMSL e TMDL', principal: a, conferencia: b, avisos: grande ? [`${grande} O modelo veio do serviço: confirme que o relatório usa ele.`] : [] }
  if (Object.keys(a).length || Object.keys(b).length) return { origem: `serviço do Fabric, só no formato ${Object.keys(a).length ? 'TMSL' : 'TMDL'}`, principal: Object.keys(a).length ? a : b, avisos: ['O serviço entregou o modelo em um formato só. Falta a segunda leitura independente das fórmulas.'] }
  const recusa = tmdl.recusa ?? tmsl.recusa ?? { codigo: 0, texto: 'a resposta veio sem o modelo' }
  await salvar(`${r.id}/pedido-ao-administrador.md`, textoDoPedido(r, recusa))
  throw new SemModelo(`O Fabric não entregou a definição do modelo (${recusa.codigo || 'sem código'}). ${motivo(recusa)} O pedido pronto para enviar está em ${r.id}/pedido-ao-administrador.md.`)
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
1. **Entregar só o arquivo.** Quem administra o modelo exporta a definição (TMDL, model.bim ou PBIT, sem dados) e me entrega por um meio interno. Não muda nenhuma permissão minha. Eu escolho esse arquivo na tela do kit e sigo.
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
    ...m.relationships.map((x) => [`relacionamento ${x.fromTable}[${x.fromColumn}] com ${x.toTable}[${x.toColumn}]`, `${x.isActive}|${x.crossFilteringBehavior}|${x.securityFilteringBehavior ?? ''}`] as const),
    ...(m.unreadSecurity ?? []).map((x) => [`regra de acesso que não foi lida por inteiro em ${x}`, 'sim'] as const),
    ...m.roles.map((x) => [`papel ${x.name}`, `${x.noRead ?? ''}`] as const),
    ...m.roles.flatMap((x) => x.permissions.map((p) => [`regra ${x.name} em ${p.table}`, `${limpo(p.filterExpression)}|${[...p.blocked ?? []].sort().join(',')}`] as const)),
  ])
  const x = itens(a), y = itens(b)
  return [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k))
}

// ---------- 2. conversão ----------
interface Planos { mapa: EntityMap; entregue: DatabricksPlan; comparado: DatabricksPlan; filtros: string[]; avisos: string[] }

const abrirModelo = (r: Relatorio, entrada: Entrada, partes: Arquivos) => loadPowerBISource(zipSync({ ...entrada.relatorio, ...partes }, { level: 0 }), `${r.nome}.zip`, 1024 ** 3)

async function converter(r: Relatorio, entrada: Entrada, modelo: Modelo, c: Config): Promise<Planos> {
  const ler = (partes: Arquivos) => abrirModelo(r, entrada, partes)
  const fonte = ler(modelo.principal), avisos = [...modelo.avisos]
  if (modelo.conferencia) {
    const nomes = diferencas(fonte.spec.model, ler(modelo.conferencia).spec.model)
    if (nomes.length) avisos.push(`As duas leituras da definição discordam em ${nomes.length} item(ns): ${nomes.slice(0, 12).join('; ')}${nomes.length > 12 ? '…' : ''}. Confira esses itens antes de aprovar.`)
  }
  // O mesmo pacote que o conversor leu. Com ele, uma correção do conversor é conferida sem entrar de novo na conta. O modelo com dados não é copiado: ele já está na pasta entrada.
  if (!('DataModel' in modelo.principal)) await gravar(`${r.id}/conversao.zip`, zipSync({ ...entrada.relatorio, ...modelo.principal }))
  const verificacoes = planPowerBIChecks(fonte)
  const alvo = { catalog: c.catalogo || 'catalogo_a_definir', schema: c.esquema || 'esquema_a_definir', groups: c.gruposPorPapel, fullAccessGroup: c.grupoAcessoTotal || undefined }
  const entregue = { ...planDatabricks(fonte.spec, verificacoes, alvo), report: r.nome }
  let comparado = entregue
  if (fonte.spec.model.roles.length || fonte.spec.model.unreadSecurity) {
    // Quem pode ler a definição vê todas as linhas no Power BI. A comparação lê as tabelas direto, com a permissão da própria pessoa.
    comparado = { ...planDatabricks({ ...fonte.spec, model: { ...fonte.spec.model, roles: [], unreadSecurity: undefined } }, verificacoes, alvo), report: r.nome }
    avisos.push('O modelo tem regras de acesso por linha. Os números foram comparados sem elas, como uma conta que edita o modelo os vê. As regras convertidas estão em 1-visoes-base.sql e precisam ser testadas com uma pessoa de cada papel.')
  }
  if (entregue.missingFields.length) avisos.push(`O relatório usa ${entregue.missingFields.length} campo(s) que o modelo lido não tem: ${[...new Set(entregue.missingFields.map((x) => x.field))].slice(0, 12).join('; ')}${entregue.missingFields.length > 12 ? '…' : ''}. O relatório e o modelo podem ser de versões diferentes. Nada foi trocado por um nome parecido.`)
  const novas = entregue.measures.filter((m) => m.unproven?.length)
  if (novas.length) avisos.push(`${novas.length} medida(s) usam traduções feitas pela documentação e ainda não comprovadas contra um Power BI de verdade: ${novas.slice(0, 12).map((m) => m.name).join('; ')}${novas.length > 12 ? '…' : ''}. Valem só onde a comparação abaixo der igual.`)
  const escolhidos = comparado.checks.filter((x) => x.kind === 'visual' && /\nVAR __f1 = /.test(x.dax))
  if (escolhidos.length) avisos.push(`${escolhidos.length} visual(is) mostram só os N maiores ou os itens que passam em um filtro sobre medida: ${escolhidos.slice(0, 12).map((x) => x.title).join('; ')}${escolhidos.length > 12 ? '…' : ''}. A consulta foi montada como o Power BI monta a dele, mas isso ainda não foi comprovado em um relatório de verdade. Confira na tela se os itens são os mesmos.`)
  if (comparado.checks.some((x) => x.sql?.includes('UNICODE_CI'))) avisos.push('Há visuais com o primeiro ou o último valor de um texto. Essa tradução ainda não foi comprovada contra um Power BI de verdade: vale só onde a comparação abaixo der igual.')
  const bloqueadas = entregue.baseViews.filter((v) => v.reason)
  for (const v of bloqueadas) avisos.push(`A visão ${v.name} não pode ser criada: ${v.reason}`)
  const filtros = (fonte.spec.filterContext ?? []).filter((f) => f.scope === 'report').map((f) => f.description)
  return { mapa: buildEntityMap(fonte, r.nome), entregue, comparado, filtros, avisos }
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
    '## Campos do relatório que o modelo não tem', '', ...(p.missingFields.map((f) => linha(f.field, `página ${f.page}, visual ${f.title}`))), '',
    '## Colunas', '', ...(p.unavailableColumns.map((t) => linha(t.column, t.reason))), '',
    '## Visuais e consultas', '', ...(p.visuals.filter((v) => v.reason).map((v) => linha(v.title, v.reason))), ...(p.checks.filter((v) => !v.sql).map((v) => linha(v.title, v.reason))), '',
  ].join('\n'))
}

// ---------- 3. resultados ----------
interface Corrida extends SourceRun { faltas: Map<string, string> }
const corrida = (engine: string, plan?: string): Corrida => ({ engine, plan, results: [], faltas: new Map() })

/** O que já foi lido, gravado de tempos em tempos. Se a execução parar, a próxima pode continuar daqui. */
interface Parcial { version: 1; plano: string; modelo: string; atualizacao: string; endereco: string; concluido: boolean; corridas: Partial<Record<'powerbi' | 'sql' | 'metricView', { engine: string; results: TableResult[] }>> }
type Avancar = () => Promise<void>

/** Só reaproveita com o mesmo relatório, o mesmo modelo e a mesma atualização dos dados. */
async function lerParcial(r: Relatorio, plano: DatabricksPlan, atualizacao: string, c: Config, avisos: string[]): Promise<Parcial['corridas']> {
  if (!c.continuar) return {}
  const p = (await api('parcial', { id: r.id })).json as Partial<Parcial>
  if (p.version !== 1 || p.concluido || !p.corridas?.powerbi) return {}
  const mudou = p.plano !== plano.id || p.modelo !== r.modelo ? 'o relatório, o modelo ou as consultas mudaram' : p.atualizacao !== atualizacao ? 'os dados do modelo foram atualizados depois dela' : ''
  if (mudou) { avisos.push(`A execução anterior não foi aproveitada, porque ${mudou}. Tudo foi consultado de novo.`); return {} }
  const { powerbi, sql, metricView } = p.corridas
  avisos.push(`Parte dos resultados veio da execução anterior, que parou no meio (${[powerbi, sql, metricView].filter((x) => x?.results.length).map((x) => x!.engine).join('; ')}). Se os dados do Databricks mudaram desde então, uma diferença pode vir daí: rode tudo de novo antes de concluir.`)
  return p.endereco === c.endereco ? p.corridas : { powerbi }
}

async function ultimaAtualizacao(r: Relatorio): Promise<Json | undefined> {
  const { codigo, json } = await api('atualizacao', { area: r.area, modelo: r.modelo })
  return codigo === 200 ? json.value?.[0] : undefined
}

async function lerPowerBI(r: Relatorio, plano: DatabricksPlan, limite: number, c: Corrida, antes: Json | undefined, avancar: Avancar): Promise<string[]> {
  const avisos: string[] = [], prontos = new Set(c.results.map((x) => x.id))
  let seguidas = 0
  for (const [i, check] of plano.checks.entries()) {
    if (!check.sql || prontos.has(check.id)) continue
    if (c.results.length + c.faltas.size >= limite) { c.faltas.set(check.id, `passa do limite de ${limite} consultas escolhido na tela`); continue }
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
    await avancar()
  }
  const depois = await ultimaAtualizacao(r)
  if (antes?.endTime) c.engine += `; dados atualizados em ${new Date(antes.endTime).toLocaleString('pt-BR')}`
  if (antes?.requestId !== depois?.requestId) avisos.push('O modelo foi atualizado durante a leitura. Rode de novo antes de concluir algo.')
  return avisos
}

const NUMERO = /^(?:BYTE|SHORT|INT|LONG|FLOAT|DOUBLE|DECIMAL|TINYINT|SMALLINT|BIGINT)$/
/** O Databricks devolve tudo como texto; o tipo vem no manifesto. */
function tabelaDe(manifesto: Json, dados: (string | null)[][]): { columns: string[]; rows: Cell[][] } {
  const colunas: Json[] = manifesto?.schema?.columns ?? []
  return { columns: colunas.map((c) => c.name), rows: dados.map((l) => l.map((v, i) => v === null ? null : NUMERO.test(colunas[i]?.type_name) ? Number(v) : colunas[i]?.type_name === 'BOOLEAN' ? v === 'true' : v)) }
}

class ErroSql extends Error {
  readonly codigo: string
  constructor(texto: string, codigo: string) { super(texto); this.codigo = codigo }
}

async function executar(sql: string, rota = 'databricks/consulta') {
  let { codigo, json } = await api(rota, { sql })
  const inicio = Date.now()
  for (let i = 0; json.status && ['PENDING', 'RUNNING'].includes(json.status.state); i++) {
    if (Date.now() - inicio > 600_000) {
      // Sem cancelar, ela continuaria gastando o warehouse.
      const pedido = await api('databricks/cancelar', { id: json.statement_id }).catch(() => undefined)
      throw new Error(pedido && pedido.codigo < 400 ? 'a consulta passou de 10 minutos e foi cancelada' : `a consulta passou de 10 minutos, e o Databricks não aceitou o cancelamento: confira no histórico de consultas se ela parou (código ${json.statement_id})`)
    }
    await pausa(Math.min(5000, 1000 + i * 250));
    ({ codigo, json } = await api('databricks/estado', { id: json.statement_id }))
  }
  if (codigo === 401 || codigo === 403) throw new Parada(`O Databricks recusou a consulta (${codigo}): ${erroDe(json)}`)
  if (codigo >= 400) throw new FalhaDoServico(`o Databricks recusou a consulta (${codigo}): ${erroDe(json)}`)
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
    const { sql: base } = v
    return base && texto.includes(nome) ? texto.replaceAll(nome, () => `(\n${base.replace(/^CREATE OR REPLACE VIEW [^\n]+ AS\n/, '')}\n)`) : texto
  }, sql)
}

async function lerDatabricks(r: Relatorio, plano: DatabricksPlan, referencia: Corrida, caminho: 'sql' | 'metricView', config: Config, c: Corrida, avancar: Avancar): Promise<void> {
  const prontos = new Map(referencia.results.filter((x) => !x.truncated).map((x) => [x.id, x]))
  const checks = plano.checks.filter((x) => x[caminho] && prontos.has(x.id)).map((check) => ({ check, sql: caminho === 'sql' ? semVisoes(plano, check.sql!) : check.metricView! }))
  // O texto da consulta também precisa ser o mesmo: uma versão nova do kit pode gerar outro.
  const textos = new Map(checks.map(({ check, sql }) => [check.id, sql]))
  c.results = c.results.filter((x) => !x.error && x.sql === textos.get(x.id))
  const lidos = new Set(c.results.map((x) => x.id))
  let seguidas = 0
  for (const [i, { check, sql }] of checks.entries()) {
    if (lidos.has(check.id)) continue
    passo(`${r.nome}: consultando o Databricks, ${caminho === 'sql' ? 'SQL' : 'metric view'} (${i + 1} de ${checks.length})`)
    try { c.results.push({ id: check.id, ...await executar(sql), sql }); seguidas = 0 } catch (e) {
      if (!(e instanceof ErroSql)) {
        if (e instanceof Parada) throw e
        c.faltas.set(check.id, mensagem(e))
        if (e instanceof FalhaDoServico && ++seguidas === 3) throw new Parada(`O Databricks falhou em três consultas seguidas, e o kit parou para não insistir. Última resposta: ${e.message}. O que já foi lido está guardado: rode de novo e marque para continuar.`)
        continue
      }
      seguidas = 0
      const texto = `${e.codigo} ${e.message}`
      if (NAO_EXISTE.test(texto) && caminho === 'metricView') { c.faltas.set('*', `as metric views ainda não existem em ${config.catalogo}.${config.esquema}`); return }
      if (NAO_EXISTE.test(texto)) c.faltas.set(check.id, `tabela de origem não encontrada: ${e.message}`)
      else if (SEM_ACESSO.test(texto)) c.faltas.set(check.id, `sem permissão no Unity Catalog: ${e.message}`)
      else if (/too large|exceed|limit/i.test(texto)) c.faltas.set(check.id, `o resultado é grande demais: ${e.message}`)
      else c.results.push({ id: check.id, rows: [], error: e.message, sql })
    }
    await avancar()
  }
}

async function perguntarGenie(r: Relatorio, plano: DatabricksPlan, certificadas: DatabricksPlan['checks'], espaco: string, limite: number): Promise<Corrida> {
  const c = corrida(`Genie ${espaco}, em ${agora()}`)
  // Visuais primeiro e, entre eles, os que a Genie não recebeu como exemplo.
  const visuais = certificadas.filter((x) => x.kind === 'visual')
  const ordem = [...visuais.filter((_, i) => i % 2), ...certificadas.filter((x) => x.kind !== 'visual'), ...visuais.filter((_, i) => i % 2 === 0)]
  for (const [i, check] of ordem.entries()) {
    if (i >= limite) { c.faltas.set(check.id, `passa do limite de ${limite} perguntas escolhido na tela`); continue }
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

async function salvarMapa(id: string, mapa: EntityMap) {
  await salvar(`${id}/mapa-de-tabelas.json`, mapa)
  await salvar(`${id}/mapa-de-tabelas.html`, renderEntityMap(mapa, agora()))
}

/** Pergunta ao Unity Catalog pelas tabelas do mapa. Uma recusa não impede a comparação dos números. */
async function conferirMapa(r: Relatorio, mapa: EntityMap): Promise<void> {
  const consultas = unityQueries(mapa), results: TableResult[] = []
  for (const [i, { id, sql }] of consultas.entries()) {
    passo(`${r.nome}: procurando as tabelas no Unity Catalog (${i + 1} de ${consultas.length})`)
    try { results.push({ id, ...await executar(sql) }) } catch (e) { results.push({ id, rows: [], error: mensagem(e) }) }
  }
  if (!consultas.length) return
  const conferido = applyUnityCatalog(mapa, { engine: `Databricks, em ${agora()}`, results }), total = summarizeEntityMap(conferido)
  await salvarMapa(r.id, conferido)
  registrar(`${r.nome}: ${total.found} de ${total.objects} tabela(s) de origem encontradas no Unity Catalog`)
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

/** O que a comparação com o Databricks deixou pronto para ser juntado à da tela. */
interface Primeira { plano: DatabricksPlan; resultado: ThreeWayOutcome[]; powerbi: SourceRun }
const primeiras = new Map<string, Primeira>()

/** Junta as duas comparações em um resultado só por visual. Precisa das duas feitas nesta execução. */
async function provar(r: Relatorio): Promise<string> {
  const primeira = primeiras.get(r.id)
  if (!primeira) return ''
  const ler = async (nome: string) => (await fetch(`../resultados/${r.id}/${nome}`)).json()
  const { itens } = await ler('comparacao-visual.json')
  const provas = proveVisuals(primeira.plano, primeira.resultado, primeira.powerbi, itens, await ler('valores-visual.json'))
  await salvar(`${r.id}/prova-por-visual.json`, { kind: 'PowerBIVisualProof', version: 1, generatedAt: new Date().toISOString(), report: r.nome, visuals: provas })
  await salvar(`${r.id}/prova-por-visual.html`, renderVisualProof(r.nome, provas, agora()))
  return `Por visual: ${provas.filter((x) => x.status === 'ok').length} de ${provas.length} aprovados no Databricks e na tela.`
}

async function tratar({ r, entrada, avisos: doEndereco }: Preparado, modelo: Modelo, c: Config): Promise<Resumo> {
  passo(`${r.nome}: convertendo as medidas`)
  const { mapa, entregue, comparado, filtros, avisos } = await converter(r, entrada, modelo, c)
  avisos.unshift(...doEndereco)
  await salvarMapa(r.id, mapa)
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
    for (const [nome, x] of Object.entries(corridas)) await salvar(`${r.id}/valores-${nome}.json`, { engine: x.engine, plan: x.plan, results: x.results, faltas: Object.fromEntries(x.faltas) })
    return { resultado, certificadas }
  }
  let parada = '', atualizacao = '', gravado = Date.now(), completo = false
  const guardarParcial = async (concluido = false) => {
    if (!corridas.powerbi) return
    gravado = Date.now()
    const de = (x?: Corrida) => x && { engine: x.engine, results: x.results }
    await salvar(`${r.id}/parcial.json`, JSON.stringify({ version: 1, plano: comparado.id, modelo: r.modelo, atualizacao, endereco: c.endereco, concluido, corridas: concluido ? {} : { powerbi: de(corridas.powerbi), sql: de(corridas.sql), metricView: de(corridas.metricView) } } satisfies Parcial))
  }
  const avancar = async () => { if (Date.now() - gravado > 30_000) await guardarParcial() }
  try {
    // Antes da comparação: o mapa vale mesmo quando nenhuma medida converte.
    if (c.endereco && c.warehouse) await conferirMapa(r, mapa)
    if (!comparado.checks.some((x) => x.sql)) throw new Parada('Nenhuma consulta pôde ser convertida, então não há o que comparar. Os motivos estão em nao-converte.md; o mais comum é a origem de uma tabela não ter sido reconhecida.')
    if (r.semEndereco) throw new Parada(`As medidas foram convertidas, mas os números não foram comparados. ${r.semEndereco}`)
    const antes = await ultimaAtualizacao(r)
    atualizacao = String(antes?.requestId ?? '')
    const anterior = await lerParcial(r, comparado, atualizacao, c, avisos)
    // A corrida já fica registrada antes de começar: uma parada no meio não perde o que foi lido.
    const comecar = (caminho: 'powerbi' | 'sql' | 'metricView', onde: string) => { const x = corrida(`${onde}, em ${agora()}`, comparado.id); x.results = [...anterior[caminho]?.results ?? []]; corridas[caminho] = x; return x }
    const powerbi = comecar('powerbi', 'Power BI, modelo publicado')
    avisos.push(...await lerPowerBI(r, comparado, c.maximoDeConsultas, powerbi, antes, avancar))
    await guardarParcial()
    if (!powerbi.results.length) throw new Parada('O Power BI não devolveu nenhum valor para comparar.')
    await gravar()
    if (!c.endereco || !c.warehouse) throw new Parada('Só o Power BI foi lido. A comparação com o Databricks ficou de fora, como você escolheu na tela.')
    // Um modelo importado mostra os dados da última atualização; o Databricks mostra os de agora.
    avisos.push('O Databricks foi lido agora. Se o modelo do Power BI for importado, os dados dele são os da última atualização. Uma diferença só nos dias mais recentes costuma vir daí.')
    await lerDatabricks(r, comparado, powerbi, 'sql', c, comecar('sql', 'Databricks, direto nas tabelas de origem, sem criar nada'), avancar)
    await guardarParcial()
    ;({ itens: origem } = await conferirOrigem(r, comparado).then(async (x) => { await salvar(`${r.id}/origem-no-unity-catalog.json`, x.bruto); return x }))
    completo = !c.catalogo || !c.esquema
    if (completo) throw new Parada('O SQL foi comparado. A metric view e a Genie ficaram de fora: na tela, escolha o catálogo e o esquema onde as visões estão ou serão criadas.')
    if (c.criarVisoes) await criarVisoes(entregue, avisos)
    const metricView = comecar('metricView', 'Databricks, metric views no Unity Catalog')
    await lerDatabricks(r, comparado, powerbi, 'metricView', c, metricView, avancar)
    await guardarParcial()
    const { certificadas } = await gravar()
    if (!metricView.results.length) avisos.push('A metric view e a Genie não foram comparadas, porque as visões ainda não existem no Unity Catalog. Quem administra o esquema pode criá-las com 1-visoes-base.sql e 2-metric-views.sql.')
    else {
      const criar = c.genies[r.id] === CRIAR
      let espaco = criar ? '' : c.genies[r.id] ?? ''
      if (criar && certificadas.length) {
        const { codigo, json } = await api('genie/criar', buildGenieSpace(comparado, certificadas, filtros))
        if (codigo >= 400 || !json.space_id) avisos.push(`A Genie não foi criada (${codigo}): ${erroDe(json)}`)
        else { espaco = json.space_id; c.genies[r.id] = espaco; await api('genie/lembrar', { id: r.id, espaco }); avisos.push(`Genie criada: ${espaco}. Ela já vem escolhida na próxima vez.`) }
      }
      if (!certificadas.length) avisos.push('A Genie não foi perguntada, porque nenhuma consulta da metric view bateu com o Power BI ainda.')
      else if (!espaco) { if (!criar) avisos.push('A Genie não foi comparada, porque nenhum espaço foi escolhido na tela.') }
      else corridas.genie = await perguntarGenie(r, comparado, certificadas, espaco, c.maximoDePerguntas)
    }
  } catch (e) { parada = mensagem(e); avisos.unshift(parada); registrar(`${r.nome}: ${parada}`) }
  // Quem ficou só com o SQL, por escolha, também terminou: não há o que continuar.
  await guardarParcial(!parada || completo)
  const { resultado } = await gravar()
  if (corridas.sql && corridas.powerbi) primeiras.set(r.id, { plano: comparado, resultado, powerbi: corridas.powerbi })
  const rota = (k: Caminho, s: string) => resultado.filter((o) => o.routes[k].status === s).length
  const linha = ([['sql', 'SQL'], ['metricView', 'Metric view'], ['genie', 'Genie']] as const).map(([k, t]) => `${t}: ${rota(k, 'passed')} iguais, ${rota(k, 'divergent')} diferentes, ${rota(k, 'pending')} não conferidas`).join('. ')
  registrar(`${r.nome}: ${linha}`)
  const diferentes = (['sql', 'metricView', 'genie'] as const).some((k) => rota(k, 'divergent'))
  const estado = diferentes ? 'Há diferenças' : parada ? 'Parou antes do fim' : !rota('sql', 'passed') || rota('sql', 'pending') ? 'Conferido em parte' : 'SQL igual ao Power BI'
  return { id: r.id, nome: r.nome, estado, detalhe: `${parada ? `${parada} ` : ''}${linha}.`, paginas: [['relatorio.html', 'Abrir a comparação dos números'], ['mapa-de-tabelas.html', 'Abrir o mapa de tabelas e linhagem'], ['nao-converte.md', 'O que não converte']] }
}

const indice = (itens: Resumo[]) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Do Power BI ao Databricks</title><style>
:root{color-scheme:light dark}body{font:16px/1.55 "Segoe UI",system-ui,sans-serif;max-width:880px;margin:auto;padding:40px 20px}h1{font-size:1.8rem;margin:0 0 8px}article{border-top:1px solid #8886;padding:18px 0}h2{font-size:1.15rem;margin:0}p{margin:4px 0;max-width:72ch}</style></head><body>
<h1>Do Power BI ao Databricks</h1><p>Rodado em ${agora()}. O Power BI é a referência. Estes arquivos têm dados internos e ficam só nesta pasta.</p>
${itens.map((i) => `<article><h2>${html(i.nome)}</h2><p><strong>${html(i.estado)}</strong></p><p>${html(i.detalhe)}</p>${i.paginas.length ? `<p>${i.paginas.map(([arquivo, nome]) => `<a href="${i.id}/${arquivo}">${html(nome)}</a>`).join(' · ')}</p>` : ''}</article>`).join('')}</body></html>`

// ---------- telas ----------
/** Execução automática: repete as últimas respostas e para no que só a pessoa pode responder. */
let sozinho = false
const CRIAR = 'criar'
interface Preparado { r: Relatorio; entrada: Entrada; modelo?: Modelo; semModelo?: string; avisos: string[]; papeis: string[] }

/** Só para formatos e ordem na versão em HTML: usa o modelo que já foi lido ou tenta ler, sem parar se não der. */
async function tabelasDoModelo({ r, entrada, modelo }: Preparado) {
  let partes = modelo?.principal ?? entrada.modelo
  if (!Object.keys(partes).length) {
    const { json } = await api('modelo', { area: r.area, modelo: r.modelo, formato: 'TMSL' })
    if (json.recusa) return undefined
    partes = partesDe(json)
  }
  return abrirModelo(r, entrada, partes).spec.model.tables
}

/** O arquivo vai para a pasta entrada deste computador, e para nenhum outro lugar. */
async function adicionar(arquivo: File, relatorio = ''): Promise<string> {
  const r = await fetch(`../api/adicionar?${new URLSearchParams({ nome: arquivo.name, relatorio })}`, { method: 'POST', body: arquivo })
  const json = await r.json().catch(() => ({ erro: `não consegui gravar ${arquivo.name}` }))
  if (json.erro) throw new Error(json.erro)
  return json.id
}

async function telaFazer(antes: Fazer): Promise<Fazer> {
  const databricks = marcar('Converter para o Databricks e comparar os números', antes.databricks, 'Precisa da definição do modelo. Compara SQL, metric views e Genie com o Power BI.')
  const copia = marcar('Recriar o relatório e comparar a tela com a do original', antes.copia, 'Cria uma réplica para o Power BI Desktop e uma versão em HTML.')
  const catalogo = marcar('Criar o catálogo de relatórios modernos', antes.catalogo, 'Abre modelos prontos, do resumo da diretoria à simulação, com os números deste relatório. Não substitui a versão fiel.')
  return tela('O que você quer fazer?', [databricks.no, copia.no, catalogo.no], [{ nome: 'Continuar', fazer: async () => {
    const x = { databricks: databricks.valor(), copia: copia.valor(), catalogo: catalogo.valor() }
    if (!x.databricks && !x.copia && !x.catalogo) throw new Error('Marque pelo menos uma opção.')
    await api('fazer', x)
    return x
  } }])
}

async function telaRelatorios(disponiveis: Relatorio[], marcados: Set<string>): Promise<Relatorio[]> {
  for (;;) {
    const campos = disponiveis.map((r) => [r, marcar(r.nome, marcados.has(r.id))] as const)
    const escolhidos = await new Promise<Relatorio[] | undefined>((ok) => {
      const adicionarVarios = async (novos: File[]) => {
        for (const [r, c] of campos) if (c.valor()) marcados.add(r.id); else marcados.delete(r.id)
        try { for (const f of novos) marcados.add(await adicionar(f)) } finally { disponiveis = (await api('relatorios')).json.relatorios }
        ok(undefined)
      }
      void tela('Quais relatórios?', [
        el('p', {}, disponiveis.length ? 'Marque os que quer usar, ou adicione outros.' : 'Escolha o PBIX do relatório. Ele é copiado só para a pasta do kit, neste computador.'),
        ...campos.map(([, c]) => c.no),
        arquivos('Adicionar relatório (PBIX, PBIT ou projeto PBIP em .zip)', '.pbix,.pbit,.zip', true, adicionarVarios),
      ], [{ nome: 'Continuar', fazer: () => { const x = campos.filter(([, c]) => c.valor()).map(([r]) => r); if (!x.length) throw new Error('Escolha pelo menos um relatório.'); return x } }]).then(ok)
    })
    if (escolhidos) return escolhidos
  }
}

/** Lê o relatório e o modelo. O que faltar é perguntado na hora, e a pessoa pode pular o relatório. */
async function preparar(pedido: Relatorio, enderecos: Record<string, string>, fazer: Fazer): Promise<Preparado> {
  passo(`${pedido.nome}: lendo o relatório`)
  let entrada = await lerEntrada(pedido)
  let achado = await localizar(pedido, entrada, enderecos[pedido.id] ?? '')
  if (achado.relatorio.semEndereco) {
    if (sozinho) throw new FaltaResposta(achado.relatorio.semEndereco)
    const segue = fazer.copia || fazer.catalogo || Object.keys(entrada.modelo).length > 0
    const campo = texto('Endereço do relatório no Power BI', enderecos[pedido.id], 'Abra o relatório no Power BI, no navegador, dentro da área de trabalho, e copie o endereço inteiro.')
    achado = await tela(`Onde está publicado ${pedido.nome}?`, [el('p', {}, achado.relatorio.semEndereco), campo.no], [
      { nome: 'Continuar', enquanto: 'Procurando no Power BI…', fazer: async () => {
        if (!campo.valor()) throw new Error('Cole o endereço do relatório.')
        const x = await localizar(pedido, entrada, campo.valor())
        if (x.relatorio.semEndereco) throw new Error(x.relatorio.semEndereco)
        return x
      } },
      segue
        ? { nome: 'Seguir sem comparar os números', fazer: () => achado }
        : { nome: 'Pular este relatório', fazer: () => ({ ...achado, pular: true }) },
    ])
    if ('pular' in achado) throw new Parada(achado.relatorio.semEndereco)
  }
  const r = achado.relatorio
  if (!fazer.databricks) return { r, entrada, avisos: achado.avisos, papeis: [] }
  // Sem o modelo não há conversão, mas o relatório ainda pode ser recriado.
  const semModelo = (e: unknown): Preparado => {
    if (!(fazer.copia || fazer.catalogo) || !(e instanceof Parada)) throw e
    registrar(`${r.nome}: ${mensagem(e)}`)
    return { r, entrada, semModelo: mensagem(e), avisos: achado.avisos, papeis: [] }
  }
  passo(`${r.nome}: lendo a definição do modelo`)
  let modelo: Modelo
  try { modelo = await obterModelo(r, entrada) } catch (e) {
    if (!(e instanceof SemModelo)) return semModelo(e)
    if (sozinho) throw new FaltaResposta(e.message)
    const chegou = await new Promise<boolean>((ok) => {
      void tela<void>(`O modelo de ${r.nome} não foi entregue`, [
        el('p', {}, e.message),
        el('p', {}, 'Se você já tem o arquivo do modelo, escolha aqui e o kit continua. Se não, envie o pedido e volte quando ele chegar.'),
        arquivos('Arquivo do modelo (.bim, .pbit, .pbix ou projeto em .zip)', '.bim,.pbit,.pbix,.zip', false, async ([f]) => {
          if (!f) return
          await adicionar(f, r.id)
          entrada = await lerEntrada(r)
          if (!Object.keys(entrada.modelo).length) throw new Error(`${f.name} não traz o modelo. Peça a definição em .bim, .pbit ou .zip.`)
          ok(true)
        }),
      ], [{ nome: fazer.copia || fazer.catalogo ? 'Seguir sem converter para o Databricks' : 'Pular este relatório', fazer: () => {} }]).then(() => ok(false))
    })
    if (!chegou) return semModelo(e)
    modelo = await obterModelo(r, entrada)
  }
  registrar(`${r.nome}: modelo obtido (${modelo.origem})`)
  return { r, entrada, modelo, avisos: achado.avisos, papeis: abrirModelo(r, entrada, modelo.principal).spec.model.roles.map((x) => x.name) }
}

const buscar = async (tipo: string, catalogo = ''): Promise<{ itens: Item[]; falta: string }> => {
  try { const { json } = await api('databricks/listar', { tipo, catalogo }); return { itens: json.itens ?? [], falta: json.falta ?? '' } } catch (e) { return { itens: [], falta: mensagem(e) } }
}

/** Entra no Databricks. `false`: a pessoa preferiu seguir sem ele. */
async function telaEntrar(c: Config): Promise<boolean> {
  const campo = texto('Endereço do Databricks', c.endereco, 'Abra o Databricks no navegador e copie o endereço, como https://adb-123.4.azuredatabricks.net. Pode colar o endereço inteiro de qualquer página dele.')
  return tela('Comparar com o Databricks?', [el('p', {}, 'O login abre no navegador, com a sua conta. O kit não pede nem guarda a senha.'), campo.no], [
    { nome: 'Entrar no Databricks', enquanto: 'Termine o login na aba do navegador que abriu. O kit espera até 5 minutos.', fazer: async () => {
      if (!campo.valor()) throw new Error('Informe o endereço do Databricks.')
      c.endereco = (await api('databricks/entrar', { endereco: campo.valor() })).json.endereco
      return true
    } },
    { nome: 'Seguir sem o Databricks', fazer: () => false },
  ])
}

async function telaEscolhas(c: Config, prontos: Preparado[]): Promise<void> {
  passo('Buscando o que a sua conta vê no Databricks')
  const papeis = [...new Set(prontos.flatMap((p) => p.papeis))]
  const [warehouses, catalogos, genies, grupos] = [await buscar('warehouses'), await buscar('catalogos'), await buscar('genies'), papeis.length ? await buscar('grupos') : { itens: [], falta: '' }]
  passo('Escolha como comparar')
  const sem = (x: { itens: Item[]; falta: string }, ajuda: string) => x.falta ? `A lista não veio: ${x.falta} Escolha "Outro: digitar". ${ajuda}` : ajuda
  const warehouse = lista('SQL warehouse', warehouses.itens, c.warehouse, { fixos: [{ id: '', nome: 'Escolha' }], digitar: 'Código do SQL warehouse', ajuda: sem(warehouses, 'As consultas ligam este warehouse, e isso tem custo.') })
  const lugarEsquema = el('div')
  let esquema: Campo<string>, vez = 0
  const mostrarEsquemas = async (nome: string, valor: string) => {
    const minha = ++vez, x = nome ? await buscar('esquemas', nome) : { itens: [], falta: '' }
    // Se a pessoa já trocou de catálogo, esta resposta chegou tarde.
    if (minha !== vez) return
    esquema = lista('Esquema das visões', x.itens, valor, { fixos: [{ id: '', nome: nome ? 'Escolha' : 'Escolha antes o catálogo' }], digitar: 'Nome do esquema', ajuda: sem(x, '') })
    lugarEsquema.replaceChildren(esquema.no)
  }
  const catalogo = lista('Catálogo das visões', catalogos.itens, c.catalogo, { fixos: [{ id: '', nome: 'Nenhum: comparar só o SQL' }], digitar: 'Nome do catálogo', ajuda: sem(catalogos, 'Onde as visões estão ou serão criadas.'), mudou: (v) => { void mostrarEsquemas(v, '') } })
  await mostrarEsquemas(c.catalogo, c.esquema)
  // Só aparece quando a execução anterior de algum destes relatórios parou no meio.
  const parados: string[] = []
  for (const { r } of prontos) { const { json } = await api('parcial', { id: r.id }).catch(() => ({ json: {} as Json })); if (json.version === 1 && !json.concluido) parados.push(r.nome) }
  const continuar = marcar('Continuar de onde a última execução parou', parados.length > 0, `Vale para ${parados.join(', ')}. Só reaproveita o que já foi lido se o relatório, o modelo e a atualização dos dados forem os mesmos.`)
  const visoes = marcar('Criar as visões que faltarem nesse esquema', false, 'Grava no Unity Catalog. Uma visão que já existe nunca é trocada. Esta escolha não fica guardada.')
  const espacos = prontos.map(({ r }) => [r.id, lista(prontos.length > 1 ? `Genie para ${r.nome}` : 'Genie', genies.itens, c.genies[r.id] ?? '', {
    fixos: [{ id: '', nome: 'Não perguntar à Genie' }, { id: CRIAR, nome: 'Criar um espaço novo com as perguntas que baterem' }], digitar: 'Código do espaço da Genie', ajuda: sem(genies, 'Precisa das visões. As perguntas ficam no histórico da Genie, com o seu nome.'),
  })] as const)
  const nomes = grupos.itens.map((g) => g.nome)
  const porPapel = papeis.map((p) => [p, texto(`Grupo do papel ${p}`, c.gruposPorPapel[p], '', nomes)] as const)
  const total = texto('Grupo que vê todas as linhas', c.grupoAcessoTotal, 'Se ficar vazio, o SQL sai com um nome começado por pbi_, para trocar depois.', nomes)
  const consultas = numero('Máximo de consultas por relatório', c.maximoDeConsultas, 5000), perguntas = numero('Máximo de perguntas à Genie por relatório', c.maximoDePerguntas, 500)
  const guardar = async () => {
    const x: Config = { ...c, warehouse: warehouse.valor(), catalogo: catalogo.valor(), esquema: catalogo.valor() ? esquema.valor() : '', criarVisoes: visoes.valor(), continuar: parados.length > 0 && continuar.valor(), grupoAcessoTotal: papeis.length ? total.valor() : c.grupoAcessoTotal,
      gruposPorPapel: { ...c.gruposPorPapel, ...Object.fromEntries(porPapel.map(([p, f]) => [p, f.valor()])) }, genies: { ...c.genies, ...Object.fromEntries(espacos.map(([id, f]) => [id, f.valor()])) }, maximoDeConsultas: consultas.valor(), maximoDePerguntas: perguntas.valor() }
    if (!x.warehouse) throw new Error('Escolha o SQL warehouse.')
    if (x.catalogo && !x.esquema) throw new Error('Escolha o esquema das visões, ou deixe o catálogo em "Nenhum".')
    if (!x.catalogo && (x.criarVisoes || espacos.some(([, f]) => f.valor()))) throw new Error('Para criar visões ou usar a Genie, escolha o catálogo e o esquema.')
    await api('escolhas', x)
    // Um grupo em branco não vai para o SQL: vale o nome padrão.
    Object.assign(c, x, { gruposPorPapel: Object.fromEntries(Object.entries(x.gruposPorPapel).filter(([, g]) => g)) })
  }
  await tela('Como comparar no Databricks?', [
    parados.length ? continuar.no : false, warehouse.no, catalogo.no, lugarEsquema, visoes.no, ...espacos.map(([, f]) => f.no),
    papeis.length ? el('div', {}, el('h3', {}, 'Quem vê o quê'), el('p', {}, 'O modelo tem regras de acesso por linha. Diga qual grupo do Databricks corresponde a cada papel.'), ...porPapel.map(([, f]) => f.no), total.no) : false,
    el('h3', {}, 'Limites'), consultas.no, perguntas.no,
  ], [{ nome: 'Continuar', fazer: guardar }])
  const nomeDe = (itens: Item[], id: string) => itens.find((i) => i.id === id)?.nome ?? id
  const linhas: [string, string][] = [
    ['Relatórios', prontos.map((p) => p.r.nome).join(', ')], ['Databricks', c.endereco], ['SQL warehouse, com custo', nomeDe(warehouses.itens, c.warehouse)],
    ['O que será gravado no Databricks', [c.criarVisoes && `visões novas em ${c.catalogo}.${c.esquema}`, ...prontos.map((p) => c.genies[p.r.id] === CRIAR && `um espaço da Genie para ${p.r.nome}`)].filter(Boolean).join('; ') || 'Nada. Só leitura.'],
    ['Genie', prontos.map((p) => { const g = c.genies[p.r.id]; return `${p.r.nome}: ${!g ? 'sem perguntas' : `até ${c.maximoDePerguntas} perguntas em ${g === CRIAR ? 'um espaço novo' : nomeDe(genies.itens, g)}`}` }).join('; ')],
  ]
  const comecar = await tela('Tudo certo?', [el('dl', {}, ...linhas.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)]))], [{ nome: 'Começar', fazer: () => true }, { nome: 'Voltar', fazer: () => false }])
  if (!comecar) await telaEscolhas(c, prontos)
}

const semSinais = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()

/** Com o que comparar a tela. A lista traz os relatórios da área que usam o mesmo modelo; os outros podem ser informados pelo endereço. */
async function telaComparar({ r }: Preparado, antes: Json = {}): Promise<Comparacao> {
  if (r.semEndereco || (sozinho && antes.comparar === 'nao')) return { periodo: false }
  passo(`${r.nome}: procurando os relatórios publicados`)
  const vistos = new Map<string, Publicado>(r.publicado ? [[r.publicado.id, r.publicado]] : [])
  let falta = ''
  for (const area of new Set([r.areaDoRelatorio ?? r.area, r.area])) {
    const { codigo, json } = await api('publicados', { area })
    if (codigo !== 200) { falta = `A lista não veio (${codigo}): ${erroDe(json)}. Escolha "Outro: digitar".`; continue }
    for (const x of json.value ?? []) if (String(x.datasetId).toLowerCase() === r.modelo.toLowerCase() && x.reportType !== 'PaginatedReport') vistos.set(x.id, { id: x.id, name: x.name, embedUrl: x.embedUrl })
  }
  const ehReplica = (x: Publicado) => /\breplica\b/.test(semSinais(x.name)), todos = [...vistos.values()]
  const originais = todos.filter((x) => !ehReplica(x)), nomes = [r.nome, r.nomeModelo ?? ''].map(semSinais)
  const provavel = r.publicado ?? originais.find((x) => nomes.includes(semSinais(x.name))) ?? (originais.length === 1 ? originais[0] : undefined)
  const itens = todos.map((x) => ({ id: x.id, nome: x.name }))
  const original = lista('Relatório original publicado', itens, antes.original || (provavel?.id ?? ''), { fixos: [{ id: '', nome: 'Escolha' }], digitar: 'Endereço do relatório original', ajuda: falta || 'É ele que será fotografado e comparado.' })
  const replica = lista('Réplica publicada', itens, antes.replica || (todos.find((x) => ehReplica(x) && semSinais(x.name).startsWith(semSinais(r.nome)))?.id ?? ''), { fixos: [{ id: '', nome: 'Ainda não publiquei' }], digitar: 'Endereço da réplica', ajuda: 'O kit cria a réplica, mas não a publica. Abra-a no Power BI Desktop, publique e rode o kit de novo para compará-la aqui.' })
  let analisador: Json | undefined
  const recebido = el('small', { role: 'status' })
  const gravacao = arquivos('Gravação do Analisador de Desempenho (opcional)', '.json', false, async ([f]) => {
    if (!f) return
    const j = await f.text().then((t) => JSON.parse(t.replace(/^\uFEFF/, ''))).catch(() => null)
    if (!Array.isArray(j?.events)) throw new Error('Este arquivo não é uma gravação do Analisador de Desempenho. No Power BI Desktop: Otimizar, Analisador de Desempenho, Atualizar visuais, Exportar.')
    analisador = j; recebido.textContent = `Recebido: ${f.name}`
  })
  const periodo = marcar('Repetir com outro período', true, 'Muda o filtro de data para o primeiro mês e compara de novo. Nada fica gravado no relatório.')
  const achar = async (valor: string): Promise<Publicado | undefined> => {
    if (!valor || vistos.has(valor)) return vistos.get(valor)
    const { json } = await api('publicado', { endereco: valor })
    if (json.falta) throw new Error(json.falta)
    if (String(json.modelo).toLowerCase() !== r.modelo.toLowerCase() && valor === original.valor()) throw new Error('Esse relatório usa outro modelo. Confira o endereço.')
    return json.publicado
  }
  const lembrar = (escolha: Json) => api('comparar/lembrar', { id: r.id, escolha })
  return tela<Comparacao>(`Comparar a tela de ${r.nome}?`, [
    el('p', {}, 'O kit abre uma segunda janela com o seu acesso, passa por cada página, tira fotos e lê os textos. Tudo fica na pasta de resultados.'),
    original.no, replica.no, gravacao, recebido, periodo.no,
  ], [
    { nome: 'Continuar', enquanto: 'Procurando no Power BI…', fazer: async () => {
      const o = await achar(original.valor()), x = await achar(replica.valor())
      if (!o) throw new Error('Escolha o relatório original, ou siga sem comparar a tela.')
      if (o.id === x?.id) throw new Error('O original e a réplica não podem ser o mesmo relatório.')
      await lembrar({ comparar: 'sim', original: original.valor(), replica: replica.valor() })
      return { original: o, replica: x, analisador, periodo: periodo.valor() }
    } },
    { nome: 'Só criar os arquivos', fazer: async () => { await lembrar({ comparar: 'nao' }); return { periodo: false } } },
  ])
}

/** Lê os números do catálogo com a tela aberta. `undefined`: a pessoa preferiu seguir sem ele. */
async function prepararCatalogo({ r, entrada, modelo }: Preparado, antes: Mapa): Promise<DadosDoCatalogo | undefined> {
  if (r.semEndereco) throw new Parada(`O catálogo não foi criado, porque depende dos números do modelo publicado. ${r.semEndereco}`)
  const partes = partesDoRelatorio(entrada.original)
  // No formato antigo não há páginas para ler: os campos vêm do modelo ou são digitados.
  const relatorio = 'Report/definition/report.json' in partes ? (converterRelatorio(partes, r.id, r.nome) as { relatorio: Json }).relatorio : undefined
  const { spec } = abrirModelo(r, entrada, modelo?.principal ?? {})
  const campos = camposDisponiveis(relatorio, modelo ? spec.model.tables : [])
  passo('Responda à tela abaixo')
  return telaCatalogo(r.nome, campos, filtrosGravados(spec.filterContext), antes, (mapa) => api('catalogo/lembrar', { id: r.id, mapa }), (mapa) => lerDados(r.nome, mapa, async (dax) => (await api('consulta', { area: r.area, modelo: r.modelo, dax })).json, passo))
}

/** Abre a segunda janela e espera o resultado. */
async function compararTelas(trabalhos: Json[]): Promise<Json[]> {
  passo('Comparando a tela dos relatórios na outra janela. Deixe as duas abertas.')
  await api('comparar/abrir', { trabalhos })
  for (;;) {
    await pausa(3000)
    const { json } = await api('comparar/estado')
    if (json.fechada) return trabalhos.map((t) => ({ id: t.id, erro: 'a janela da comparação foi fechada antes do fim' }))
    if (json.resumos) return trabalhos.map((t) => json.resumos.find((x: Json) => x.id === t.id) ?? { id: t.id, erro: json.falha ?? 'a comparação não terminou' })
  }
}

function resumirCopia(r: Relatorio, c: Copia, tela?: Json): Resumo {
  const d = c.replica?.definicao, igual = d && !d.diferencas.length && !d.arquivosAlterados.length
  const replica = !c.replica ? '' : igual ? `Réplica criada, com a definição idêntica à do original (${d!.arquivosIguais} arquivos).` : `Réplica criada, com ${d!.diferencas.length} diferença(s) de definição.`
  const comparada = !tela ? '' : tela.erro ? `Tela não comparada: ${tela.erro}.` : `Tela: ${tela.ok} itens iguais, ${tela.diverge} diferentes, ${tela.falta} não conferidos.`
  const estado = !c.replica && !c.html ? 'O relatório não foi recriado' : tela?.erro ? 'Parou antes do fim' : tela?.diverge ? 'A tela tem diferenças' : tela ? tela.falta ? 'Tela conferida em parte' : 'Tela igual à do original' : 'Relatório recriado'
  return { id: r.id, nome: r.nome, estado, detalhe: [replica, comparada, ...(tela ? [] : c.avisos)].filter(Boolean).join(' '), paginas: [
    ...(tela && !tela.erro ? [['comparacao-visual.html', 'Abrir a comparação da tela']] : []), ...(c.html ? [['relatorio-em-html.html', 'Abrir o relatório em HTML'], ['projeto-react.zip', 'Projeto React do relatório']] : []), ...(c.replica ? [['replica-power-bi.zip', 'Réplica para o Power BI Desktop']] : []),
  ] as [string, string][] }
}

async function principal() {
  useServiceDay()
  const { json } = await api('config')
  const { relatorios: enderecos = {}, databricks = {}, catalogos: mapas = {}, comparacoes: comparadas = {}, fazer: antes } = json.escolhas as Json
  const padrao: Config = { endereco: '', warehouse: '', catalogo: '', esquema: '', gruposPorPapel: {}, grupoAcessoTotal: '', genies: {}, criarVisoes: false, continuar: false, maximoDeConsultas: 400, maximoDePerguntas: 20 }
  const c: Config = { ...padrao, ...databricks, criarVisoes: false, continuar: false }
  passo('Responda às telas abaixo. As escolhas ficam guardadas para a próxima vez, só neste computador.')
  if (json.automatico) {
    sozinho = true; responderSozinho()
    if (!json.respondido) throw new FaltaResposta('O kit ainda não tem as suas respostas. Rode uma vez pelo INICIAR.cmd e responda às telas.')
    if (!antes.databricks && !antes.copia) throw new FaltaResposta('Na última vez, nem converter nem recriar o relatório estava marcado.')
    $('passo').textContent = 'Execução automática, com as suas últimas respostas. Nada será criado no Databricks.'
  }
  // O catálogo não conta para a homologação e pede escolhas próprias: fica de fora da execução automática.
  const fazer: Fazer = sozinho ? { ...antes, catalogo: false } : await telaFazer(antes)
  const pedidos = sozinho ? (json.relatorios as Relatorio[]).filter((r) => json.pedidos.includes(r.id)) : await telaRelatorios(json.relatorios, new Set(json.pedidos as string[]))
  const resumos: Resumo[] = [], prontos: Preparado[] = []
  const tentar = async (r: Relatorio, fazer: () => Promise<void>) => {
    try { await fazer() } catch (e) {
      if (e instanceof FaltaResposta) throw e
      const esperado = e instanceof Parada || e instanceof PowerBIImportError || e instanceof DatabricksPlanError
      registrar(`${r.nome}: ${mensagem(e)}`)
      resumos.push({ id: r.id, nome: r.nome, estado: esperado ? 'Parou antes do fim' : 'Falhou', detalhe: mensagem(e), paginas: [] })
    }
    if (resumos.length) await salvar('relatorio.html', indice(resumos))
  }
  for (const r of pedidos) await tentar(r, async () => { prontos.push(await preparar(r, enderecos, fazer)) })
  const comModelo = prontos.filter((p) => p.modelo)
  // Só vale entrar no Databricks se houver números do Power BI para comparar.
  if (comModelo.some((p) => !p.r.semEndereco)) {
    passo('Falta dizer onde comparar')
    if (await telaEntrar(c)) await telaEscolhas(c, comModelo.filter((p) => !p.r.semEndereco))
    else c.endereco = ''
  }
  const comparacoes = new Map<Preparado, Comparacao>()
  if (fazer.copia) for (const p of prontos) await tentar(p.r, async () => { comparacoes.set(p, await telaComparar(p, comparadas[p.r.id])) })
  const catalogos: [Preparado, DadosDoCatalogo][] = []
  if (fazer.catalogo) for (const p of prontos) await tentar(p.r, async () => { const d = await prepararCatalogo(p, mapas[p.r.id] ?? {}); if (d) catalogos.push([p, d]) })
  const copias: [Preparado, Copia][] = []
  for (const [i, p] of prontos.entries()) {
    passo('Começando…', i / prontos.length)
    if (p.modelo) await tentar(p.r, async () => { resumos.push(await tratar(p, p.modelo!, c)) })
    else if (p.semModelo) resumos.push({ id: p.r.id, nome: p.r.nome, estado: 'Não convertido para o Databricks', detalhe: p.semModelo, paginas: [] })
    const comparacao = comparacoes.get(p)
    if (comparacao) await tentar(p.r, async () => {
      const { r, entrada } = p, { original } = entrada
      copias.push([p, await copiar({ id: r.id, nome: r.nome, area: r.area, modelo: r.modelo, semNumeros: Boolean(r.semEndereco), arquivo: { ...original, semDados: entrada.semDados, partes: partesDoRelatorio(original) }, comparacao, definicao: () => tabelasDoModelo(p) }, { api, salvar, gravar, passo })])
    })
  }
  for (const [{ r }, dados] of catalogos) await tentar(r, async () => {
    passo(`${r.nome}: criando o catálogo`)
    const { html: pagina, projeto } = await montarCatalogo(dados)
    await salvar(`${r.id}/catalogo-de-relatorios.html`, pagina)
    await gravar(`${r.id}/catalogo-react.zip`, projeto)
    resumos.push({ id: r.id, nome: r.nome, estado: 'Catálogo criado', detalhe: `Os totais de cada mês e do período são iguais aos do modelo no Power BI. ${[...(dados.filtros.length ? [avisoDeFiltros(dados.filtros)] : []), ...dados.avisos].join(' ')}`, paginas: [['catalogo-de-relatorios.html', 'Abrir o catálogo de relatórios'], ['catalogo-react.zip', 'Projeto React do catálogo']] })
  })
  const trabalhos = copias.flatMap(([, x]) => x.trabalho ?? [])
  const telas = trabalhos.length ? await compararTelas(trabalhos).catch((e) => trabalhos.map((t) => ({ id: t.id, erro: mensagem(e) }))) : []
  for (const [p, x] of copias) {
    const vista = telas.find((t) => t.id === p.r.id), resumo = resumirCopia(p.r, x, vista)
    const prova = vista && !vista.erro ? await provar(p.r).catch((e) => { registrar(`${p.r.nome}: o resultado por visual não foi gravado. ${mensagem(e)}`); return '' }) : ''
    if (prova) { resumo.detalhe += ` ${prova}`; resumo.paginas.unshift(['prova-por-visual.html', 'Abrir o resultado por visual']) }
    registrar(`${p.r.nome}: ${resumo.estado}. ${resumo.detalhe}`)
    resumos.push(resumo)
  }
  if (resumos.length) await salvar('relatorio.html', indice(resumos))
  passo('Pronto. O relatório abre em seguida.', 1)
  await fila
  await api('fim')
}
principal().catch(async (e) => { passo(`Parei: ${mensagem(e)}`); registrar(`Parei: ${mensagem(e)}`); await fila; await api(e instanceof FaltaResposta ? 'falta' : 'fim', { texto: mensagem(e) }).catch(() => {}) })
