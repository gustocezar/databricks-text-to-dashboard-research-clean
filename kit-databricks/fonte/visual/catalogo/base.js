// Os dados do catálogo: linhas por mês, produto, região e canal, já somadas pelo modelo do Power BI.
const NOMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const nomeMes = (iso) => `${NOMES[+iso.slice(5) - 1]}/${iso.slice(2, 4)}`
const VALORES = ['rec', 'per', 'com', 'des', 'meta']

/** Mais de cinco itens: os menores viram "Outros", para as cores continuarem distinguíveis. O total não muda. */
export function agrupar(linhas) {
  const saida = linhas.map((l) => ({ ...l })), juntados = []
  for (const campo of ['produto', 'regiao', 'canal']) {
    const t = new Map()
    for (const l of saida) t.set(l[campo], (t.get(l[campo]) ?? 0) + l.rec)
    if (t.size <= 5) continue
    const maiores = new Set([...t].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k))
    for (const l of saida) if (!maiores.has(l[campo])) l[campo] = 'Outros'
    juntados.push(campo)
  }
  const somadas = new Map()
  for (const l of saida) {
    const k = JSON.stringify([l.mes, l.produto, l.regiao, l.canal]), x = somadas.get(k)
    if (x) for (const c of VALORES) x[c] += l[c]; else somadas.set(k, l)
  }
  return { linhas: [...somadas.values()], juntados }
}

/** `dados`: o que o kit gravou na página. `nomes` traz o nome de cada medida e coluna escolhida na tela. */
export function montarBase({ nome, nomes, meses, linhas }) {
  const tem = { per: Boolean(nomes.per), custos: Boolean(nomes.per && nomes.com && nomes.des), meta: Boolean(nomes.meta) }, total = new Map()
  for (const l of linhas) total.set(l.produto, (total.get(l.produto) ?? 0) + l.rec)
  const taxa = nomes.per ? `${nomes.per} sobre ${nomes.rec}` : ''
  return {
    id: 'modelo', meses, tem, linhas: linhas.map((l) => ({ ...l, fin: 0, ev: 0 })),
    v: { nome, rec: nomes.rec, per: nomes.per, com: nomes.com, des: nomes.des, fin: '', prod: nomes.produto, regiao: nomes.regiao || 'Região', canal: nomes.canal || 'Canal', prods: 'itens', produtos: [...total].sort((a, b) => b[1] - a[1]).map(([k]) => k), taxa, ic: 'Custo sobre a receita', defTaxa: `${nomes.per} dividido por ${nomes.rec}`, defIc: `${nomes.per}, ${nomes.com} e ${nomes.des}, divididos por ${nomes.rec}` },
  }
}
