import { createHash } from 'node:crypto'
import type { GenieTrust } from '../shared/dashboard'
import type { DatabricksCheck, DatabricksPlan, ThreeWayOutcome } from './databricks-plan'
import { isAdditiveExpression } from './sql-additive'

const id = (value: string) => createHash('md5').update(value).digest('hex')
const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : items[0] ?? ''

export function genieQuestion(check: DatabricksCheck): string {
  const values = list(check.values.map((item) => item.name)), keys = list(check.keys.map((item) => item.name))
  return `Qual é o resultado de ${values}${keys ? ` por ${keys}` : ''}${check.filters.length ? `, considerando ${list(check.filters)}` : ', sem nenhum filtro'}?`
}

/** Só entram perguntas cuja resposta em SQL já bateu com o Power BI. Sem conferência, o espaço sai sem exemplos. */
export function certifiedChecks(plan: DatabricksPlan, outcomes: ThreeWayOutcome[]): DatabricksCheck[] {
  const passed = new Set(outcomes.filter((item) => item.routes.metricView.status === 'passed').map((item) => item.id))
  return plan.checks.filter((check) => check.metricView && passed.has(check.id))
}

/** Definição para `POST /api/2.0/genie/spaces`; `serialized_space` segue a versão 2 da documentação. */
export function buildGenieSpace(plan: DatabricksPlan, certified: DatabricksCheck[], reportFilters: string[]) {
  const sorted = <T extends { id: string }>(items: T[]) => items.sort((a, b) => a.id < b.id ? -1 : 1)
  const identifier = (name: string) => `${plan.target.catalog}.${plan.target.schema}.${name}`
  const left = plan.measures.filter((measure) => measure.status !== 'converted')
  // Poucos exemplos por tipo ensinam o formato; o restante serve de prova, sem que a Genie já tenha visto a resposta.
  const visuals = certified.filter((check) => check.kind === 'visual')
  // Um exemplo sem filtro evita que a Genie copie o filtro do relatório quando a pessoa pede sem nenhum.
  const unfiltered = certified.find((check) => check.kind !== 'visual' && !check.filters.length)
  const examples = [...visuals.filter((_check, index) => index % 2 === 0), ...(unfiltered ? [unfiltered] : [])]
  const benchmarks = certified.filter((check) => !examples.includes(check))
  const instructions = [
    `Este espaço responde sobre o relatório "${plan.report}", convertido do Power BI.`,
    'Use somente as metric views deste espaço. Calcule medidas apenas com MEASURE(nome_da_medida); não refaça a conta com SUM, COUNT ou outra agregação.',
    'Devolva as colunas com o nome da dimensão ou da medida usada, sem apelido.',
    ...(reportFilters.length ? [`O relatório original sempre aplica: ${reportFilters.join('; ')}. Aplique também e diga na resposta qual filtro foi usado. Exceção: se a pergunta disser "sem filtro" ou "sem nenhum filtro", não aplique nenhum deles, nem em parte, mesmo que os exemplos apliquem.`] : []),
    ...(left.length ? [`Estas medidas do Power BI não estão disponíveis aqui: ${left.map((item) => item.name).join(', ')}. Se pedirem uma delas, diga que ela não foi convertida e não a calcule de outra forma.`] : []),
    'Quando a pergunta pedir algo que as medidas e dimensões não cobrem, diga isso. Não estime.',
  ]
  return {
    title: `${plan.report} | dados homologados`,
    description: 'Perguntas em linguagem natural sobre as medidas convertidas do Power BI.',
    warehouse_id: 'PREENCHER',
    serialized_space: JSON.stringify({
      version: 2,
      config: { sample_questions: sorted(visuals.slice(0, 5).map((check) => ({ id: id(`amostra:${check.id}`), question: [genieQuestion(check)] }))) },
      data_sources: { metric_views: plan.metricViews.map((view) => ({ identifier: identifier(view.name), description: [`Medidas convertidas do Power BI, a partir de ${view.base}.`] })).sort((a, b) => a.identifier < b.identifier ? -1 : 1) },
      instructions: {
        text_instructions: [{ id: id('instrucoes'), content: instructions.map((line) => `${line}\n`) }],
        example_question_sqls: sorted(examples.map((check) => ({ id: id(`exemplo:${check.id}`), question: [genieQuestion(check)], sql: [naturalSql(check)] }))),
      },
      benchmarks: { questions: sorted(benchmarks.map((check) => ({ id: id(`prova:${check.id}`), question: [genieQuestion(check)], answer: [{ format: 'SQL', content: [naturalSql(check)] }] }))) },
    }),
  }
}

/** A consulta conferida, com os nomes das medidas no lugar de v1, v2… */
function naturalSql(check: Pick<CertifiedCheck, 'values' | 'metricView'>): string {
  return check.values.reduce((sql, item, index) => sql.replaceAll(`\`v${index + 1}\``, `\`${item.id}\``), check.metricView!)
}

type CertifiedCheck = { id: string; title: string; metricView?: string; values: { id: string }[] }
/** O mínimo que o aplicativo precisa para dar o selo. Não leva valores, fórmulas nem nomes de tabelas de origem. */
export interface GenieCertification {
  kind: 'GenieCertification'
  version: 1
  report: string
  generatedAt: string
  target: { catalog: string; schema: string }
  metricViews: { base: string; name: string }[]
  dimensions: { base: string; id: string }[]
  checks: CertifiedCheck[]
  /** Medidas que podem ser somadas entre linhas. Em arquivo antigo não vem, e o painel não soma nenhuma. */
  additive?: string[]
}

export function buildGenieCertification(plan: DatabricksPlan, certified: DatabricksCheck[], generatedAt: string): GenieCertification {
  return {
    kind: 'GenieCertification', version: 1, report: plan.report, generatedAt,
    target: { catalog: plan.target.catalog, schema: plan.target.schema },
    metricViews: plan.metricViews.map(({ base, name }) => ({ base, name })),
    dimensions: plan.dimensions.map(({ base, id }) => ({ base, id })),
    checks: certified.map(({ id, title, metricView, values }) => ({ id, title, metricView, values: values.map((item) => ({ id: item.id })) })),
    additive: plan.measures.filter((item) => item.status === 'converted' && isAdditiveExpression(item.sql!)).map((item) => item.id),
  }
}

export interface GenieLabel { trust: GenieTrust; label: string; reason: string; checkId?: string }

const canonical = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\/|--[^\r\n]*/g, ' ').replace(/;\s*$/, '').replace(/\s+/g, ' ').trim()
const LABELS: Record<GenieTrust, string> = {
  homologated: 'Homologado com o Power BI',
  'certified-measures': 'Medidas homologadas, recorte novo',
  outside: 'Fora do que foi homologado',
}

/** `SELECT * FROM (consulta) WHERE coluna IS NOT NULL OR …`: devolve a consulta de dentro. Qualquer outro formato volta como veio. */
function withoutBlankRows(sql: string): string {
  const name = '(?:`(?:[^`]|``)+`|[A-Za-z_]\\w*)', column = `(?:${name}\\.)?${name}`
  return new RegExp(`^SELECT \\* FROM \\( ?(SELECT .+?) ?\\)(?: (?:AS )?(?!WHERE\\b)${name})? WHERE ${column} IS NOT NULL(?: OR ${column} IS NOT NULL)*(?: ORDER BY ${column}(?: ASC| DESC)?(?:, ?${column}(?: ASC| DESC)?)*)?(?: LIMIT \\d+)?$`, 'i').exec(sql)?.[1] ?? sql
}

/**
 * O selo é decidido pelo SQL que a Genie devolveu, nunca pelo que ela diz no texto.
 * Tudo o que não for reconhecido como seguro cai em "fora do que foi homologado".
 */
export function labelGenieAnswer(plan: Pick<GenieCertification, 'target' | 'metricViews' | 'dimensions'>, certified: CertifiedCheck[], sql: string | undefined): GenieLabel {
  const result = (trust: GenieTrust, reason: string, checkId?: string): GenieLabel => ({ trust, label: LABELS[trust], reason, checkId })
  if (!sql?.trim()) return result('outside', 'a resposta veio sem consulta aos dados')
  let text = canonical(sql)
  const exact = certified.find((check) => [canonical(check.metricView!), canonical(naturalSql(check))].includes(text))
  if (exact) return result('homologated', `é a mesma consulta conferida em "${exact.title}"`, exact.id)

  // As consultas ensinadas à Genie só cercam a consulta para tirar as linhas vazias. Com outro filtro, vale a de dentro, conferida abaixo por inteiro.
  text = withoutBlankRows(text)
  // Sem os textos literais, para que o conteúdo de um filtro não seja lido como comando.
  const code = text.replace(/'(?:\\.|''|[^'\\])*'/g, "''")
  const ident = '(?:`(?:[^`]|``)+`|[A-Za-z_]\\w*)'
  const shape = new RegExp(`^SELECT (.+?) FROM (${ident}(?: ?\\. ?${ident}){2})((?: (?:AS )?(?!WHERE\\b|GROUP\\b|ORDER\\b|LIMIT\\b|HAVING\\b)${ident})?)(?: WHERE (.+?))?(?: GROUP BY (.+?))?(?: ORDER BY (.+?))?(?: LIMIT \\d+)?$`, 'i').exec(code)
  if (!shape || /\b(?:SELECT|FROM|JOIN|UNION|INTERSECT|EXCEPT|OVER|HAVING|LATERAL|WITH)\b/i.test(code.slice(7).replace(/ FROM /i, ' ').replace(/\bGROUP BY ALL\b/i, ''))) return result('outside', 'a consulta tem um formato que não foi conferido')
  const clean = (value: string) => value.trim().replaceAll('`', '').replace(/ ?\. ?/g, '.').toLowerCase()
  const view = plan.metricViews.find((item) => `${plan.target.catalog}.${plan.target.schema}.${item.name}`.toLowerCase() === clean(shape[2]!))
  if (!view) return result('outside', 'lê uma tabela que não faz parte das metric views homologadas')
  const alias = clean(shape[3] || '').replace(/^as /, '')
  const bare = (value: string) => { const name = clean(value); return alias && name.startsWith(`${alias}.`) ? name.slice(alias.length + 1) : name }
  const dimensions = new Set(plan.dimensions.filter((item) => item.base === view.base).map((item) => item.id))
  const passed = new Set(certified.flatMap((check) => check.values.map((item) => item.id)))
  let measures = 0
  for (const item of shape[1]!.split(',')) {
    const expression = item.trim().replace(new RegExp(` AS ${ident}$`, 'i'), '')
    const measure = new RegExp(`^MEASURE ?\\( ?((?:${ident}\\.)?${ident}) ?\\)$`, 'i').exec(expression)
    if (measure) { if (!passed.has(bare(measure[1]!))) return result('outside', `a medida ${bare(measure[1]!)} não foi homologada`); measures += 1; continue }
    if (!dimensions.has(bare(expression))) return result('outside', `calcula "${expression.slice(0, 80)}", que não é uma medida nem uma dimensão homologada`)
  }
  if (!measures) return result('outside', 'não usa nenhuma medida homologada')
  if (/\b(?:SUM|AVG|COUNT|MIN|MAX|MEDIAN|RAND|CURRENT_\w+|NOW)\b ?\(/i.test(`${shape[4] || ''} ${shape[5] || ''} ${shape[6] || ''}`)) return result('outside', 'filtra ou agrupa por um cálculo próprio')
  return result('certified-measures', 'usa só medidas conferidas, em uma combinação de campos ou filtros que não foi comparada com o Power BI')
}
