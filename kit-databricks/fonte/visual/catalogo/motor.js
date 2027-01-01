import { nomeMes } from './base.js'
const nf = (o) => new Intl.NumberFormat('pt-BR', o), n1 = nf({ minimumFractionDigits: 1, maximumFractionDigits: 1 }), n0 = nf({ maximumFractionDigits: 0 })
export const fmt = {
  din: (x) => { const a = Math.abs(x), s = x < 0 ? '−' : ''; return a >= 999.95e6 ? `${s}R$ ${n1.format(a / 1e9)} bi` : a >= 999950 ? `${s}R$ ${n1.format(a / 1e6)} mi` : a >= 1e4 ? `${s}R$ ${n0.format(a / 1e3)} mil` : `${s}R$ ${n0.format(a)}` },
  cheio: (x) => `${x < 0 ? '−' : ''}R$ ${n0.format(Math.abs(x))}`, pct: (x) => Number.isFinite(x) ? `${n1.format(x * 100).replace('-', '−')}%` : '–', int: (x) => n0.format(x), pp: (x) => `${x >= 0 ? '+' : '−'}${n1.format(Math.abs(x * 100))} p.p.`, sinal: (x) => Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${n1.format(Math.abs(x * 100))}%` : '–',
}
export const PERIODOS = { ano: 'Últimos 12 meses', sem: 'Últimos 6 meses', tri: 'Últimos 3 meses', tudo: 'Todos os meses lidos' }
const QUANTOS = { ano: 12, sem: 6, tri: 3, tudo: Infinity }
export const SEM_FILTRO = { produto: '', regiao: '', canal: '', periodo: 'ano' }

export function somar(linhas) {
  const t = { rec: 0, per: 0, com: 0, des: 0, fin: 0, ev: 0, meta: 0 }
  for (const l of linhas) for (const k in t) t[k] += l[k]
  return { ...t, res: t.rec - t.per - t.com - t.des + t.fin, taxa: t.per / t.rec, ic: (t.per + t.com + t.des) / t.rec }
}
const passa = (sel, menos) => (l) => ['produto', 'regiao', 'canal'].every((c) => c === menos || !sel[c] || l[c] === sel[c])
export function calcular(base, sel) {
  const n = Math.min(QUANTOS[sel.periodo], base.meses.length), atuais = base.meses.slice(-n), antes = base.meses.slice(-2 * n, -n), completo = antes.length === n
  const em = (ms, menos) => { const s = new Set(ms); return base.linhas.filter((l) => s.has(l.mes) && passa(sel, menos)(l)) }
  const linhas = em(atuais), ant = completo ? somar(em(antes)) : null
  const por = (campo, ls = em(atuais, campo)) => { const m = new Map(); for (const l of ls) { if (!m.has(l[campo])) m.set(l[campo], []); m.get(l[campo]).push(l) } return [...m].map(([k, x]) => ({ k, ...somar(x) })).sort((a, b) => b.rec - a.rec) }
  const porAntes = (campo) => completo ? Object.fromEntries(por(campo, em(antes, campo)).map((x) => [x.k, x])) : {}
  const serie = (ms, menos) => { const ls = em(ms, menos); return ms.map((mes) => ({ mes, nome: nomeMes(mes), ...somar(ls.filter((l) => l.mes === mes)) })) }
  return { total: somar(linhas), ant, linhas, meses: atuais, serie: serie(atuais), antes: completo ? serie(antes) : null, historico: serie(base.meses), por, porAntes, vazio: !linhas.length, intervalo: atuais.length > 1 ? `${nomeMes(atuais[0])} a ${nomeMes(atuais.at(-1))}` : nomeMes(atuais[0]) }
}

/** O que mudou e merece atenção, do mais grave para o mais leve. Só contas sobre os dados da tela, sem texto inventado. */
export function achados(base, sel) {
  const { v, tem } = base, d = calcular(base, sel), saida = []
  const c = (x) => ({ produto: '', regiao: '', canal: '', periodo: sel.periodo, ...Object.fromEntries(['produto', 'regiao', 'canal'].filter((k) => sel[k]).map((k) => [k, sel[k]])), ...x })
  if (tem.per && d.ant) {
    const pares = []
    for (const produto of new Set(d.linhas.map((l) => l.produto))) for (const regiao of new Set(d.linhas.map((l) => l.regiao))) {
      const x = calcular(base, c({ produto, regiao })); if (!x.ant || !x.ant.rec || x.total.rec < d.total.rec * 0.015) continue
      pares.push({ produto, regiao, x, dif: x.total.taxa - x.ant.taxa, peso: (x.total.taxa - x.ant.taxa) * x.total.rec })
    }
    const pior = pares.sort((a, b) => b.peso - a.peso)[0], melhor = pares.at(-1)
    if (pior?.dif > 0.01) saida.push({ id: 'pior', tom: 'alerta', titulo: `${v.taxa} de ${pior.produto}, ${pior.regiao}: ${fmt.pct(pior.x.total.taxa)}`, texto: `Subiu ${fmt.pp(pior.dif).slice(1)} contra o período anterior. Foi a piora que mais pesou: ${fmt.din(pior.peso)} a mais em ${v.per.toLowerCase()}.`, serie: pior.x.historico.map((m) => m.taxa), sel: c({ produto: pior.produto, regiao: pior.regiao }), ir: 'bolhas' })
    if (melhor && melhor.dif < -0.01) saida.push({ id: 'melhor', tom: 'bom', titulo: `${v.taxa} de ${melhor.produto}, ${melhor.regiao}: ${fmt.pct(melhor.x.total.taxa)}`, texto: `Caiu ${fmt.pp(melhor.dif).slice(1)}, o que evitou ${fmt.din(-melhor.peso)} em ${v.per.toLowerCase()}.`, serie: melhor.x.historico.map((m) => m.taxa), sel: c({ produto: melhor.produto, regiao: melhor.regiao }), ir: 'bolhas' })
  }
  if (tem.meta) { const g = d.total.rec / d.total.meta - 1, p = d.por('produto', d.linhas).filter((x) => x.meta).sort((a, b) => (a.rec - a.meta) - (b.rec - b.meta))[0]; saida.push({ id: 'meta', tom: g < -0.005 ? 'atencao' : 'bom', titulo: `${v.rec} ${g < 0 ? 'abaixo' : 'acima'} da meta em ${fmt.pct(Math.abs(g))}`, texto: p && p.rec < p.meta ? `A maior distância está em ${p.k}: faltaram ${fmt.din(p.meta - p.rec)}.` : 'Nenhum item ficou abaixo da própria meta.', serie: d.historico.map((m) => m.rec), sel: c({}), ir: 'explorador' }) }
  if (d.ant) { const a = d.porAntes('canal'), x = d.por('canal').filter((i) => a[i.k]).map((i) => ({ ...i, g: i.rec / a[i.k].rec - 1 })).sort((p, q) => q.g - p.g)[0]; if (x && !sel.canal && x.g > 0) saida.push({ id: 'canal', tom: 'bom', titulo: `${x.k} é o canal que mais cresce: ${fmt.sinal(x.g)}`, texto: `Já responde por ${fmt.pct(x.rec / d.total.rec)} de ${v.rec.toLowerCase()}.`, serie: calcular(base, c({ canal: x.k })).historico.map((m) => m.rec), sel: c({ canal: x.k }), ir: 'explorador' }) }
  return saida.sort((a, b) => ['alerta', 'atencao', 'bom'].indexOf(a.tom) - ['alerta', 'atencao', 'bom'].indexOf(b.tom))
}

// ---------- pedido em texto: regras, sem IA ----------
const limpa = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function entender(pedido, modelos, base) {
  const t = ` ${limpa(pedido)} `, tem = (x) => t.includes(` ${limpa(x)}`), sel = { ...SEM_FILTRO }, lido = []
  const achar = (campo, nome, extras = {}) => { const opcoes = [...new Set(base.linhas.map((l) => l[campo]))].sort((a, b) => b.length - a.length), x = opcoes.find((o) => tem(`${o} `) || (extras[o] ?? []).some((e) => tem(`${e} `))); if (x) { sel[campo] = x; lido.push([nome, x]) } }
  achar('produto', base.v.prod, { Automóvel: ['auto', 'carro', 'carros', 'automoveis'], Cartão: ['cartoes'], Veículos: ['veiculo'] }); achar('regiao', base.v.regiao); achar('canal', base.v.canal, { Corretor: ['corretores', 'corretora'], Digital: ['site', 'aplicativo'], Parceiro: ['parceiros'] })
  const per = tem('trimestre') || tem('3 meses') ? 'tri' : tem('semestre') || tem('6 meses') ? 'sem' : tem('historico') || tem('desde o inicio') || tem('dois anos') ? 'tudo' : tem('12 meses') || tem('ano ') ? 'ano' : null
  if (per) { sel.periodo = per; lido.push(['Período', PERIODOS[per]]) }
  const notas = modelos.map((m) => ({ m, n: m.pistas.reduce((s, p) => s + (tem(p) ? 1 + p.split(' ').length : 0), 0) })).sort((a, b) => b.n - a.n)
  const achou = notas[0].n > 0
  return { sel, lido, achou, ordem: achou ? notas.filter((x) => x.n).map((x) => x.m.id) : lido.length ? ['resumo', 'agente', 'explorador'] : [] }
}
