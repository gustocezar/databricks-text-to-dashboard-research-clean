import type { DashboardSpec, GenieResponseKind, GenieSeal } from './dashboard'

const identifier = '(?:`[^`]+`|"[^"]+"|[A-Za-z_][\\w$-]*)'
const ctePattern = new RegExp(`(?:\\bWITH\\b|,)\\s*(${identifier})\\s+AS\\s*\\(`, 'gi')
const sourcePattern = new RegExp(`\\b(?:FROM|JOIN)\\s+(${identifier}(?:\\s*\\.\\s*${identifier}){0,2})`, 'gi')

function normalizeIdentifier(value: string) {
  return value.split(/\s*\.\s*/).map((part) => part.replace(/^[`"]|[`"]$/g, '')).join('.')
}

/** Extrai referências visíveis de FROM/JOIN; não substitui parser SQL nem linhagem do Unity Catalog. */
export function extractSqlSources(sql: string): string[] {
  const sanitized = sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''")
  const ctes = new Set<string>()
  for (const match of sanitized.matchAll(ctePattern)) ctes.add(normalizeIdentifier(match[1]).toLocaleLowerCase('en-US'))

  const sources: string[] = []
  const seen = new Set<string>()
  for (const match of sanitized.matchAll(sourcePattern)) {
    const remaining = sanitized.slice((match.index || 0) + match[0].length)
    if (/^\s*\(/.test(remaining)) continue
    const source = normalizeIdentifier(match[1])
    const key = source.toLocaleLowerCase('en-US')
    if (!source || ctes.has(key) || seen.has(key)) continue
    seen.add(key)
    sources.push(source)
  }
  return sources
}

export function genieResponseKind(dashboard: DashboardSpec): GenieResponseKind {
  if (dashboard.trace?.responseKind) return dashboard.trace.responseKind
  if (dashboard.sql.length || dashboard.table.columns.length) return 'query'
  return dashboard.narrative ? 'text-only' : 'empty'
}

export function emptyStateForDashboard(dashboard: DashboardSpec) {
  if (dashboard.source === 'synthetic') return {
    title: 'Resultado sem gráfico compatível',
    description: 'A amostra não possui campos suficientes para um gráfico avaliado. Revise as dependências e consulte a tabela ou as medidas preservadas.',
  }
  const kind = genieResponseKind(dashboard)
  if (kind === 'text-only') return {
    title: 'O Genie respondeu sem consultar dados',
    description: 'A resposta veio somente em texto e não trouxe consulta SQL, tabela ou gráfico. Detalhe o domínio, a métrica, o período e a regra desejada para continuar.',
  }
  if (kind === 'empty') return {
    title: 'Nenhum resultado retornado',
    description: 'O Genie concluiu a resposta sem texto, consulta SQL ou dados. Reformule a pergunta e tente novamente.',
  }
  if (dashboard.table.columns.length && dashboard.rowCount === 0 && dashboard.table.rows.length === 0) return {
    title: 'Consulta concluída sem linhas',
    description: 'A consulta retornou zero linhas; ausência de linhas não equivale a valor zero. Nenhum KPI foi criado. Revise os filtros no SQL e as referências de origem.',
  }
  if (dashboard.table.columns.length) return {
    title: 'Resultado tabular',
    description: 'A consulta retornou dados, mas os campos não formam um gráfico compatível. Consulte a tabela e o SQL gerado.',
  }
  return {
    title: 'Consulta sem dados para visualização',
    description: 'O Genie retornou uma consulta, mas não havia colunas ou linhas suficientes para montar a tabela e o gráfico. Consulte o SQL e as referências de origem.',
  }
}

/** Texto único do selo, usado no app, no HTML exportado e na apresentação. */
export function sealDescription(seal: GenieSeal) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(seal.certifiedAt))
  return `${seal.reason.charAt(0).toUpperCase()}${seal.reason.slice(1)}. Conferência com o Power BI de ${date}. O selo vale para a consulta, não para o texto escrito pela Genie.`
}

function evalFileBase(title: string) {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72).replace(/-$/, '')
  return slug || 'dashboard'
}

export function dashboardEvalFileName(title: string) {
  return `${evalFileBase(title)}.eval.json`
}

/** Evidência local sem linhas de dados; pergunta, narrativa e SQL ainda exigem armazenamento aprovado. */
export function createDashboardEvalEvidence(dashboard: DashboardSpec, exportedAt = new Date().toISOString()) {
  return {
    kind: 'DashboardEvalEvidence',
    version: 1,
    exportedAt,
    result: {
      title: dashboard.title,
      question: dashboard.question,
      modelId: dashboard.modelId,
      source: dashboard.source,
      generatedAt: dashboard.generatedAt,
      responseKind: dashboard.source === 'genie' ? genieResponseKind(dashboard) : 'synthetic',
      narrative: dashboard.narrative,
      suggestedQuestions: dashboard.suggestedQuestions,
      table: {
        columns: dashboard.table.columns,
        rowCount: dashboard.rowCount,
        incorporatedRowCount: dashboard.table.rows.length,
      },
      chartCount: dashboard.charts.length,
      kpiCount: dashboard.kpis.length,
      truncated: dashboard.truncated,
      queries: dashboard.sql,
      trace: dashboard.trace || null,
      emptyState: dashboard.charts.length ? null : emptyStateForDashboard(dashboard),
    },
    assessment: {
      status: 'pending',
      expectedBehavior: '',
      observedBehavior: '',
      notes: '',
    },
    privacyNotice: 'Contém pergunta, narrativa, nomes de colunas, SQL e identificadores técnicos. Não contém as linhas da tabela. Armazene somente em local aprovado e não publique dados confidenciais.',
  } as const
}
