// Formatação com a biblioteca oficial de visuais do Power BI (a mesma regra de "Mil", "Mi", %, casas).
// O formato de cada medida vem do modelo publicado; sem ele, é deduzido do nome da medida.
import { valueFormatter } from 'powerbi-visuals-utils-formattingutils'

const UNIDADES = { 3: ' Mil', 6: ' Mi', 9: ' Bi', 12: ' Tri' }
valueFormatter.setLocaleOptions({
  nullValue: '', trueValue: 'Verdadeiro', falseValue: 'Falso', NaN: 'NaN', infinity: '+Infinito', negativeInfinity: '-Infinito',
  beautify: (f) => f, describe: (e) => e <= 0 ? { title: String(e), format: '{0}' } : UNIDADES[e] && { title: UNIDADES[e], format: `{0}${UNIDADES[e]}` },
  restatementComma: '{0}, {1}', restatementCompoundAnd: '{0} e {1}', restatementCompoundOr: '{0} ou {1}',
})

const modelo = { medidas: new Map(), colunas: new Map(), ordens: new Map() }
export function usarModelo({ medidas = [], colunas = [], ordens = {} }) {
  modelo.medidas = new Map(medidas.filter((m) => m.formato).map((m) => [m.medida, m.formato]))
  modelo.colunas = new Map(colunas.filter((c) => c.formato).map((c) => [`${c.tabela}|${c.coluna}`, c.formato]))
  modelo.ordens = new Map(Object.entries(ordens).map(([k, lista]) => [k, new Map(lista.map((v, i) => [v, i]))]))
}

function deduzido(n) {
  if (/^(%|Conversão|Taxa)|%\s*$|\b(YOY|MOM)\b/i.test(n)) return '0.00%'
  if (/^(Valor|Ticket|Receita|Custo|Faturamento)/i.test(n)) return '"R$ "#,0.00'
  if (/^(Média|Tempo Médio)/i.test(n)) return '#,0.00'
  return '#,0'
}
export function formatoDe(c) {
  if (c.formato) return c.formato
  const f = c.tipo === 'medida' ? modelo.medidas.get(c.campo) : modelo.colunas.get(`${c.tabela}|${c.campo}`)
  return f || deduzido(c.campo || '')
}

export const ehData = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d(T|$)/.test(v)
export function dataBr(v) {
  const [d, h] = v.split('T')
  const hora = h && !h.startsWith('00:00') ? ` ${h.slice(0, 5)}` : ''
  return d.split('-').reverse().join('/') + hora
}

const formatadores = new Map()
// unidade: 0 = automática, 1 = nenhuma, 1000, 1000000… (valores que o PBIX grava). grafico: rótulo de gráfico usa até 1 casa.
export function formatar(c, v, { unidade = 1, casas, grafico } = {}) {
  if (v === null || v === undefined || v === '') return ''
  if (ehData(v)) {
    const f = c.tipo && (modelo.medidas.get(c.campo) || modelo.colunas.get(`${c.tabela}|${c.campo}`))
    return f && !/^(g|general)/i.test(f) ? valueFormatter.format(new Date(v.length === 10 ? `${v}T00:00:00` : v), f, false, 'pt-BR') : dataBr(v)
  }
  if (typeof v !== 'number') return String(v)
  const formato = formatoDe(c), pct = formato.includes('%')
  if (pct) unidade = 1
  let base = unidade || Math.abs(v)
  if (!unidade) {
    if (base < 1000) base = 1
    else if (grafico) { const u = 1000 ** Math.min(4, Math.floor(Math.log10(base) / 3)); v = Math.round(v / u * 10) / 10 * u; base = Math.abs(v) }
  }
  const nivel = base < 1000 ? 1 : 1000 ** Math.min(4, Math.floor(Math.log10(base) / 3 + 1e-9))
  const chave = `${formato}|${nivel}|${casas ?? ''}`
  if (!formatadores.has(chave)) formatadores.set(chave, valueFormatter.create({ format: formato, value: nivel, displayUnitSystemType: 3, precision: casas, cultureSelector: 'pt-BR' }))
  return formatadores.get(chave).format(v)
}

// Ordem natural das categorias: meses em ordem de calendário, faixas pelo primeiro número.
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
function peso(v) {
  if (v === null) return [-2, 0]
  if (typeof v === 'number') return [0, v]
  const t = String(v).trim().toLowerCase()
  let m = t.match(/^([a-zç]{3})[a-zç]*[\s./-]*(\d{4}|\d{2})$/)
  if (m && MESES.includes(m[1])) return [0, (m[2].length === 2 ? 2000 + +m[2] : +m[2]) * 12 + MESES.indexOf(m[1])]
  m = t.match(/^(\d{1,2})[/-](\d{4})$/); if (m) return [0, +m[2] * 12 + +m[1] - 1]
  m = t.match(/^(\d{4})[/-](\d{1,2})/); if (m) return [0, +m[1] * 12 + +m[2] - 1]
  if (/^(até|menos|abaixo)/.test(t)) return [0, -1]
  if (/^(acima|mais|maior)/.test(t)) return [0, Number.MAX_SAFE_INTEGER]
  m = t.match(/^(?:r\$\s*)?(\d+)/); if (m) return [0, +m[1]]
  return [1, t]
}
export const ehMesOuData = (v) => ehData(v) || (typeof v === 'string' && /^([a-zç]{3}[a-zç]*[\s./-]*(\d{4}|\d{2})|\d{1,2}[/-]\d{4}|\d{4}[/-]\d{1,2})$/i.test(v.trim()))
export function compararCategoria(a, b, campo) {
  // Quando o modelo diz por qual coluna ordenar, essa ordem vale.
  const ordem = campo && modelo.ordens.get(`${campo.tabela}|${campo.campo}`)
  if (ordem && ordem.has(a) && ordem.has(b)) return ordem.get(a) - ordem.get(b)
  const [ga, pa] = peso(a), [gb, pb] = peso(b)
  if (ga !== gb) return ga - gb
  return typeof pa === 'number' ? pa - pb : String(pa).localeCompare(String(pb), 'pt-BR', { numeric: true })
}
export const temOrdem = (c) => modelo.ordens.has(`${c?.tabela}|${c?.campo}`)
export const rotuloCategoria = (v) => v === null || v === '' ? '(Em branco)' : ehData(v) ? dataBr(v) : String(v)
