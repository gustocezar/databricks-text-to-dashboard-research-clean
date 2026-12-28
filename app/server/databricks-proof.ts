import { compareWithPowerBI, type Cell, type DatabricksPlan, type SourceRun, type ThreeWayOutcome } from './databricks-plan'

/** Um visual, em uma situação da tela, como o kit o grava em `comparacao-visual.json`. */
export interface ScreenItem { paginaId: string; pagina: string; id: string; titulo?: string; tipo: string; cenario: string; comNumeros: boolean; consultas?: string[]; niveis?: { id: string; chaves: string[]; medidas: (string | null)[] }[]; parecer: { estado: 'ok' | 'diverge' | 'falta' } }
export type ProofStatus = 'ok' | 'diverge' | 'falta'
export interface VisualProof { id: string; page: string; title: string; status: ProofStatus; source: ProofStatus; screen: ProofStatus; reason: string }

interface RawAnswer { results?: { error?: unknown; tables?: { error?: unknown; rows?: Record<string, Cell>[] }[] }[] }
const worst = (items: ProofStatus[]): ProofStatus => items.includes('diverge') ? 'diverge' : items.includes('falta') || !items.length ? 'falta' : 'ok'

/**
 * Junta as duas partes da prova, visual por visual: a origem no Databricks igual ao Power BI, e o HTML igual ao original.
 * O total da tabela e, na matriz, os totais, os subtotais e os níveis que se abrem também precisam estar provados.
 * As partes só valem juntas se as duas viram os mesmos números do Power BI; por isso as duas leituras são comparadas.
 */
export function proveVisuals(plan: DatabricksPlan, outcomes: ThreeWayOutcome[], powerbi: SourceRun, items: ScreenItem[], answers: Record<string, RawAnswer>): VisualProof[] {
  const visuals = items.filter((item) => item.comNumeros), idOf = (item: ScreenItem) => `${item.paginaId}/${item.id}`
  // No período de teste a consulta é outra; a leitura que serve de elo é a dos filtros salvos.
  const saved = (id: string) => visuals.find((item) => idOf(item) === id && item.cenario !== 'periodo')
  const rowsOf = (query?: string) => {
    const result = answers[query ?? '']?.results?.[0], table = result?.tables?.[0]
    return result?.error || table?.error ? undefined : table?.rows
  }
  const second: SourceRun = { engine: 'segunda leitura do Power BI', results: plan.checks.flatMap((check) => {
    const columns = check.keys.length + check.values.length
    // O serviço corta em 100 mil linhas ou 1 milhão de valores, sem dar erro.
    const result = (rows: Cell[][]) => [{ id: check.id, columns, rows, truncated: rows.length >= 100_000 || rows.length * columns >= 1_000_000 }]
    if (check.kind !== 'level') { const rows = rowsOf(saved(check.id)?.consultas?.[0]); return rows ? result(rows.map((row) => Object.values(row))) : [] }
    // Nos níveis, a leitura é a que o próprio HTML mostra.
    const wanted = [...check.columns!].sort().join('|'), level = saved(check.visual!)?.niveis?.find((item) => [...item.chaves].sort().join('|') === wanted), rows = rowsOf(level?.id)
    if (!level || !rows || level.medidas.length !== check.values.length || level.medidas.includes(null)) return []
    return result(rows.map((row) => [...check.columns!.map((name) => row[name] ?? null), ...level.medidas.map((name) => row[name!] ?? null)]))
  }) }
  const link = new Map(compareWithPowerBI(plan, { powerbi, sql: second }).map((item) => [item.id, item.routes.sql]))
  const ids = new Set([...visuals.map(idOf), ...plan.visuals.map((visual) => visual.id)])
  return [...ids].map((id): VisualProof => {
    const seen = visuals.filter((item) => idOf(item) === id), visual = plan.visuals.find((item) => item.id === id)
    const route = outcomes.find((item) => item.id === id)?.routes.sql, same = link.get(id)
    const state = (verdict?: string): ProofStatus => verdict === 'passed' ? 'ok' : verdict === 'divergent' ? 'diverge' : 'falta'
    const levels = plan.checks.filter((check) => check.visual === id).map((check) => ({ check, route: outcomes.find((item) => item.id === check.id)?.routes.sql }))
    const main = state(route?.status), open = levels.filter((item) => state(item.route?.status) !== 'ok')
    const source = worst([main, ...levels.map((item) => state(item.route?.status))])
    const screen = worst(seen.map((item) => item.parecer.estado))
    const reasons: string[] = []
    if (main !== 'ok') reasons.push(`Databricks: ${route?.reason ?? (route?.status === 'not-converted' ? 'não convertido' : (visual?.reason ?? 'o kit não montou a consulta deste visual'))}`)
    if (open.length) reasons.push(`Databricks, ${open.length} de ${levels.length} totais e níveis do visual: ${open[0]!.route?.reason ?? 'não convertido'}`)
    if (screen !== 'ok') reasons.push(!seen.length ? 'HTML: o visual não apareceu na comparação da tela' : screen === 'diverge' ? 'HTML: a comparação da tela achou diferença' : 'HTML: a tela não pôde ser conferida por inteiro')
    // Diferença entre as leituras não acusa o HTML nem o Databricks: só desfaz o elo entre as duas partes.
    const broken = levels.map((item) => link.get(item.check.id)).filter((item) => item?.status !== 'passed')
    const linked = same?.status === 'passed' && !broken.length
    if (source === 'ok' && screen === 'ok' && !linked) reasons.push(same?.status === 'passed' ? 'os totais no HTML não foram confirmados com os da comparação do Databricks' : same?.status === 'divergent' ? 'os números do Power BI mudaram entre as duas comparações; rode de novo' : 'não deu para confirmar que as duas comparações usaram os mesmos números do Power BI')
    const both = worst([source, screen])
    return { id, page: seen[0]?.pagina ?? '', title: seen[0]?.titulo || visual?.title || seen[0]?.tipo || id, status: both === 'ok' && !linked ? 'falta' : both, source, screen, reason: reasons.join('. ') }
  })
}

const html = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)
const NAMES: Record<ProofStatus, string> = { ok: 'Aprovado', diverge: 'Diferente', falta: 'Não conferido' }

export function renderVisualProof(report: string, proofs: VisualProof[], generatedAt: string): string {
  const count = (status: ProofStatus) => proofs.filter((item) => item.status === status).length
  const cell = (status: ProofStatus) => `<td class="${status}">${NAMES[status]}</td>`
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(report)}: resultado por visual</title><style>
:root{color-scheme:light dark;--ok:#1b6b45;--diverge:#a4281b;--falta:#8a5a00}@media(prefers-color-scheme:dark){:root{--ok:#7fd3a8;--diverge:#ff9d8f;--falta:#f0c169}}
body{font:16px/1.55 "Segoe UI",system-ui,sans-serif;max-width:1100px;margin:auto;padding:40px 20px}h1{font-size:1.8rem;margin:0 0 8px}p{max-width:72ch}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}td,th{text-align:left;vertical-align:top;padding:8px 14px 8px 0;border-bottom:1px solid #8886}td small{display:block}
.ok,.diverge,.falta{font-weight:600;white-space:nowrap}.ok{color:var(--ok)}.diverge{color:var(--diverge)}.falta{color:var(--falta)}</style></head><body>
<h1>${html(report)}: resultado por visual</h1>
<p><strong>${count('ok')} de ${proofs.length} visuais com números aprovados.</strong> ${count('diverge')} diferentes e ${count('falta')} não conferidos.</p>
<p>Um visual só é aprovado quando os números do Databricks são iguais aos do Power BI, o HTML é igual ao original e as duas comparações viram os mesmos números do Power BI. O HTML lê o modelo publicado do Power BI, não o Databricks. O projeto React entregue junto usa o mesmo código e os mesmos números do HTML. Gerado em ${html(generatedAt)}.</p>
<div class="scroll"><table><thead><tr><th scope="col">Visual</th><th scope="col">Resultado</th><th scope="col">Databricks igual ao Power BI</th><th scope="col">HTML igual ao original</th><th scope="col">Motivo</th></tr></thead><tbody>
${proofs.map((item) => `<tr><td>${html(item.title)}${item.page ? `<small>${html(item.page)}</small>` : ''}</td>${cell(item.status)}${cell(item.source)}${cell(item.screen)}<td>${html(item.reason)}</td></tr>`).join('\n')}
</tbody></table></div></body></html>
`
}
