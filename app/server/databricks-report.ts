import type { DatabricksPlan, ThreeWayOutcome, Verdict } from './databricks-plan'

const html = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
const VERDICTS: Record<Verdict, [string, string]> = { passed: ['ok', 'Igual'], divergent: ['bad', 'Diferente'], pending: ['wait', 'Não conferido'], 'not-converted': ['off', 'Não convertido'] }
const MEASURES = { converted: ['ok', 'Convertida'], 'sql-only': ['wait', 'Só em SQL'], 'not-converted': ['off', 'Não convertida'] } as const
const badge = ([tone, text]: readonly [string, string]) => `<span class="tag ${tone}">${text}</span>`
const table = (head: string[], rows: string[][]) => `<div class="scroll"><table><thead><tr>${head.map((item) => `<th scope="col">${item}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const code = (items: string[]) => items.map((item) => `<code>${html(item).replaceAll('.', '.<wbr>')}</code>`).join('<br>') || '—'

export interface ReportContext { engines: Partial<Record<'powerbi' | 'sql' | 'metricView' | 'genie', string>>; generatedAt: string }

/** Página única, sem chamadas externas. Mostra o que foi provado, onde rodou e o que ficou de fora. */
/** Qual arquivo foi lido e o que ele usa e o modelo não tem. Dois arquivos de datas diferentes têm códigos diferentes. */
function identity({ id, source, missingFields }: DatabricksPlan): string {
  if (!source) return ''
  const count = (test: (item: typeof source.relationships[number]) => boolean) => source.relationships.filter(test).length
  return `<h2>O que foi lido</h2>
<p>Relatório <code>${html(source.report)}</code>, modelo <code>${html(source.model)}</code>, plano <code>${html(id)}</code>. Os códigos mudam quando o conteúdo muda. O modelo tem ${source.tables} tabela(s), ${source.measures} medida(s) e ${source.relationships.length} relacionamento(s): ${count((item) => item.active)} ativo(s), ${count((item) => item.bothWays)} nos dois sentidos e ${count((item) => item.manyToMany)} muitos-para-muitos.</p>
${missingFields.length ? `<p class="bad">O relatório usa ${missingFields.length} campo(s) que este modelo não tem. O relatório e o modelo podem ser de versões diferentes.</p>\n${table(['Campo', 'Página', 'Visual'], missingFields.map((item) => [html(item.field), html(item.page), html(item.title)]))}\n` : ''}`
}

export function renderDatabricksReport(plan: DatabricksPlan, outcomes: ThreeWayOutcome[], context: ReportContext): string {
  const measures = (status: keyof typeof MEASURES) => plan.measures.filter((item) => item.status === status).length
  const count = (route: 'sql' | 'metricView' | 'genie', status: Verdict) => outcomes.filter((item) => item.routes[route].status === status).length
  const route = (name: 'sql' | 'metricView' | 'genie', title: string) => [title, context.engines[name] ? html(context.engines[name]) : 'não executado', ...(['passed', 'divergent', 'pending', 'not-converted'] as const).map((status) => String(count(name, status)))]
  const cell = (item: ThreeWayOutcome, name: 'sql' | 'metricView' | 'genie') => { const { status, reason } = item.routes[name]; return `${badge(VERDICTS[status])}${reason && status !== 'passed' ? `<small>${html(reason)}</small>` : ''}` }
  const divergent = outcomes.some((item) => Object.values(item.routes).some((value) => value.status === 'divergent'))
  const headline = !context.engines.powerbi ? 'Ainda sem os valores do Power BI: nada foi homologado.'
    : divergent ? 'Há resultados diferentes do Power BI. Veja a comparação.'
      : `${count('sql', 'passed')} de ${plan.checks.filter((check) => check.sql).length} consultas convertidas para SQL deram o mesmo resultado do Power BI${count('sql', 'pending') ? `; ${count('sql', 'pending')} ainda não foram conferidas` : ''}.`
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(plan.report)}: do Power BI ao Databricks</title>
<style>
:root{--bg:#fbfaf7;--ink:#1d2522;--soft:#5b6762;--line:#dcdfd9;--ok:#1b6b45;--bad:#a4281b;--wait:#8a5a00;--off:#5b6762}
@media(prefers-color-scheme:dark){:root{--bg:#151a18;--ink:#e8ece9;--soft:#a3aea9;--line:#323a36;--ok:#7fd3a8;--bad:#ff9d8f;--wait:#f0c169;--off:#a3aea9}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:1120px;margin:auto;padding:40px 20px 80px}
h1{font-size:1.9rem;line-height:1.2;margin:0 0 8px;text-wrap:balance}h2{font-size:1.25rem;margin:44px 0 8px}p{max-width:72ch;margin:0 0 12px}.lead{font-size:1.1rem}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.92rem}th,td{text-align:left;vertical-align:top;padding:9px 14px 9px 0;border-bottom:1px solid var(--line)}th{color:var(--soft);font-weight:600}
td{min-width:88px}td:has(code){min-width:210px}code{font:0.85em/1.5 ui-monospace,Consolas,monospace;overflow-wrap:break-word}small{display:block;color:var(--soft);max-width:44ch}.tag{font-weight:600;white-space:nowrap}
.ok{color:var(--ok)}.bad{color:var(--bad)}.wait{color:var(--wait)}.off{color:var(--off)}
</style></head><body><main>
<h1>${html(plan.report)}: do Power BI ao Databricks</h1>
<p class="lead">${html(headline)}</p>
<p>${measures('converted')} medida(s) convertida(s), ${measures('sql-only')} só em SQL e ${measures('not-converted')} não convertida(s). O Power BI é a referência; os outros caminhos são comparados com ele. Gerado em ${html(context.generatedAt)}.</p>
<h2>Onde cada caminho rodou</h2>
${table(['Caminho', 'Onde rodou', 'Iguais', 'Diferentes', 'Não conferidos', 'Não convertidos'], [['Power BI (referência)', context.engines.powerbi ? html(context.engines.powerbi) : 'não executado', '—', '—', '—', '—'], route('sql', 'SQL'), route('metricView', 'Metric view'), route('genie', 'Genie')])}
${identity(plan)}<h2>Medidas</h2>
${table(['Medida', 'Situação', 'Fórmula no Power BI', 'No Databricks', 'De onde vem'], plan.measures.map((item) => [html(item.name), `${badge(MEASURES[item.status])}${item.reason ? `<small>${html(item.reason)}</small>` : ''}${item.unproven?.length ? `<small>Ainda sem prova contra um Power BI de verdade: ${html(item.unproven.join('; '))}. Vale só onde a comparação der igual.</small>` : ''}`, code([item.expression.replace(/\s+/g, ' ').trim()]), item.sql ? code([item.sql]) : '—', `${code(item.sources)}${item.complete ? '' : '<small>origem incompleta</small>'}`]))}
<h2>Tabelas</h2>
${table(['Tabela no Power BI', 'Origem', 'Observações'], plan.tables.map((item) => [html(item.table), item.status === 'mapped' ? code(item.objects) : badge(item.status === 'unresolved' ? ['bad', 'Origem não mapeada'] : ['wait', 'Só no Power BI']), html([item.reason, ...item.notes, ...item.where.map((value) => `filtro da origem: ${value}`)].filter(Boolean).join('; ')) || '—']))}
<h2>Visuais</h2>
${table(['Visual', 'Campos', 'Colunas físicas'], plan.visuals.map((item) => [html(item.title), code(item.fields), item.reason ? html(item.reason) : `${code(item.sources)}${item.complete ? '' : '<small>origem incompleta</small>'}`]))}
<h2>Comparação com o Power BI</h2>
${table(['Consulta', 'Linhas', 'SQL', 'Metric view', 'Genie'], outcomes.map((item) => [html(item.title), item.reference ? String(item.reference.rows) : '—', cell(item, 'sql'), cell(item, 'metricView'), cell(item, 'genie')]))}
</main></body></html>
`
}
