// Monta, para cada visual, a mesma consulta DAX que o Power BI faria com os filtros da tela.
// O texto da consulta é também a chave do resultado em dados.json.

const nomeColuna = (c) => `'${c.tabela.replaceAll("'", "''")}'[${c.campo.replaceAll(']', ']]')}]`
const nomeMedida = (c) => c.tipo === 'agregacao' ? `${c.funcao}(${nomeColuna(c)})` : `[${c.campo.replaceAll(']', ']]')}]`
const texto = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? dataDax(v.slice(0, 10)) : v === null ? 'BLANK()' : v?.data ? dataDax(v.data) : typeof v === 'string' ? `"${v.replaceAll('"', '""')}"` : String(v)
const dataDax = (d) => `DATE(${d.split('-').map(Number).join(', ')})`
export const chaveCampo = (c) => [c.tipo, c.funcao || '', c.tabela, c.campo].join('|')

export function idConsulta(dax) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < dax.length; i++) {
    const c = dax.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

export const chaveSelecao = (v) => v.sincronia || v.id
export const ehSegmentacao = (v) => /slicer/i.test(v.tipo) && Boolean(v.papeis?.Values?.length)
export const ehPeriodo = (v) => v.tipo === 'slicer' && v.definidos.data?.mode === 'Between'

const chaveOpcao = (c) => `'${c.tabela.replaceAll("'", "''")}'[${c.campo}]`

// Um parâmetro de campo troca as colunas do visual conforme as opções marcadas na página.
export function papeisAtivos(rel, pagina, v, selecoes) {
  if (!v.parametros?.length) return v.papeis
  const papeis = { ...v.papeis }
  for (const p of v.parametros) {
    let escolhidas = null
    for (const s of pagina.visuais) {
      if (s.parametroDe !== p.tabela || semInteracao(pagina, s, v)) continue
      const marcadas = selecoes[chaveSelecao(s)]?.valores
      if (marcadas?.length) escolhidas = escolhidas?.some((x) => marcadas.includes(x)) ? escolhidas.filter((x) => marcadas.includes(x)) : marcadas
    }
    if (!escolhidas) continue
    const atuais = papeis[p.papel]
    const novas = escolhidas.map((ch) => {
      const o = rel.opcoesParametro[p.tabela].find((x) => x.chave === ch)
      return atuais.find((c) => chaveOpcao(c) === ch) || (o && { tipo: 'coluna', tabela: o.tabela, campo: o.campo, ref: `${o.tabela}.${o.campo}`, nome: o.rotulo })
    }).filter(Boolean)
    papeis[p.papel] = [...atuais.slice(0, p.inicio), ...novas, ...atuais.slice(p.inicio + p.quantos)]
  }
  return papeis
}

const semInteracao = (pagina, de, para) => pagina.semInteracao.some(([a, b]) => a === de.id && b === para.id)

function filtroSelecao(v, s) {
  const c = v.papeis.Values[0]
  if (s.predicado) return { campo: c, predicado: s.predicado }
  if (s.de || s.ate) {
    const col = nomeColuna(c)
    const partes = [s.de && `${col} >= ${dataDax(s.de)}`, s.ate && `${col} < ${dataDax(s.ate)} + 1`].filter(Boolean)
    return { campo: c, predicado: partes.join(' && ') }
  }
  return s.valores?.length ? { campo: c, predicado: `${nomeColuna(c)} IN {${s.valores.map(texto).join(', ')}}` } : null
}

function medidasDosEstilos(o) {
  const achadas = []
  const andar = (x) => {
    if (!x || typeof x !== 'object') return
    if (x.tipo === 'medida' || x.tipo === 'agregacao') return void achadas.push(x)
    Object.values(x).forEach(andar)
  }
  andar(o)
  return achadas
}

/** A tabela mostra a linha de Total, a não ser que o autor a tenha desligado. */
export const temTotal = (v) => v.tipo === 'tableEx' && v.o?.total?.base?.totals !== false

// nivel: na tabela, 0 é a linha de Total. Na matriz, quantos campos de linha entram (0 = total geral). camposDeColuna: quantos campos de coluna entram (0 = coluna de total).
/** @param {number | null} [nivel] */
export function consultaVisual(rel, pagina, v, selecoes, nivel = null, camposDeColuna = 1) {
  if (!v.papeis || !Object.keys(v.papeis).length || v.parametroDe || v.impedido) return null
  const papeis = papeisAtivos(rel, pagina, v, selecoes)
  let colunas = [], medidas = []
  for (const [papel, campos] of Object.entries(papeis)) {
    const usados = papel === 'Rows' ? campos.slice(0, nivel ?? 1) : papel === 'Columns' ? campos.slice(0, camposDeColuna) : campos
    for (const c of usados) (c.tipo === 'coluna' ? colunas : medidas).push(c)
  }
  if (ehSegmentacao(v)) { colunas = colunas.slice(0, 1); medidas = [] } else medidas.push(...medidasDosEstilos(v.o))
  const unicos = (lista) => [...new Map(lista.map((c) => [chaveCampo(c), c])).values()]
  colunas = unicos(colunas); medidas = unicos(medidas)
  // Sem categoria ou sem medida, o Total não acrescenta nada.
  const linhasDoTotal = v.tipo === 'tableEx' && nivel === 0 ? colunas.splice(0) : null
  if (linhasDoTotal && (!linhasDoTotal.length || !medidas.length)) return null
  if (!colunas.length && !medidas.length) return null

  const filtros = [...v.filtros]
  for (const s of pagina.visuais) {
    if (!ehSegmentacao(s) || s.parametroDe || semInteracao(pagina, s, v) || (ehSegmentacao(v) && chaveSelecao(s) === chaveSelecao(v))) continue
    const f = selecoes[chaveSelecao(s)] && filtroSelecao(s, selecoes[chaveSelecao(s)])
    if (f) filtros.push(f)
  }
  const defs = [], nomes = [], medidasFiltro = [], vistos = new Set()
  for (const f of filtros) {
    if (f.topN) continue
    if (f.campo.tipo !== 'coluna') { medidasFiltro.push(f); continue }
    // Filtros iguais (o mesmo segmentador repetido na página) entram uma vez só.
    if (vistos.has(f.predicado)) continue
    vistos.add(f.predicado)
    const n = `__f${nomes.length + 1}`
    defs.push(`VAR ${n} = FILTER(KEEPFILTERS(VALUES(${nomeColuna(f.campo)})), ${f.predicado})`)
    nomes.push(n)
  }
  for (const f of filtros.filter((x) => x.topN)) {
    const n = `__f${nomes.length + 1}`
    defs.push(`VAR ${n} = TOPN(${f.topN}, SUMMARIZECOLUMNS(${[nomeColuna(f.coluna), ...nomes, `"ordem", ${nomeMedida(f.por)}`].join(', ')}), [ordem], ${f.direcao})`)
    nomes.push(n)
  }

  // Um filtro por valor de medida escolhe as linhas da tabela, e o Total é só o das que ficaram.
  if (linhasDoTotal && medidasFiltro.length) {
    const colunasFiltro = medidasFiltro.map((f, i) => `"f${i}", ${nomeMedida(f.campo)}`)
    let ficam = `SUMMARIZECOLUMNS(${[...linhasDoTotal.map(nomeColuna), ...nomes, ...colunasFiltro].join(', ')})`
    medidasFiltro.splice(0).forEach((f, i) => { ficam = `FILTER(${ficam}, ${f.predicado.replaceAll(nomeMedida(f.campo), `[f${i}]`)})` })
    const n = `__f${nomes.length + 1}`
    defs.push(`VAR ${n} = ${ficam}`)
    nomes.push(n)
  }

  if (ehPeriodo(v)) {
    const c = nomeColuna(papeis.Values[0])
    return { dax: `EVALUATE ROW("min", MIN(${c}), "max", MAX(${c}))`, colunas: [], medidas: [] }
  }
  const pares = [...medidas.map((m, i) => `"m${i}", ${nomeMedida(m)}`), ...medidasFiltro.map((f, i) => `"f${i}", ${nomeMedida(f.campo)}`)]
  let tabela = `SUMMARIZECOLUMNS(\n  ${[...colunas.map(nomeColuna), ...nomes, ...pares].join(',\n  ')}\n)`
  medidasFiltro.forEach((f, i) => { tabela = `FILTER(${tabela}, ${f.predicado.replaceAll(nomeMedida(f.campo), `[f${i}]`)})` })
  if (colunas.length) {
    const limite = /[bB]arChart/.test(v.tipo) ? 500 : 5000
    const i = v.ordem ? medidas.findIndex((m) => chaveCampo(m) === chaveCampo(v.ordem)) : medidas.length ? 0 : -1
    tabela = i >= 0 ? `TOPN(${limite}, ${tabela}, [m${i}], ${v.ordem?.direcao || 'DESC'})` : `TOPN(${limite}, ${tabela}, ${nomeColuna(colunas[0])}, ASC)`
  }
  return { dax: `${defs.length ? `DEFINE\n${defs.join('\n')}\n` : ''}EVALUATE\n${tabela}`, colunas, medidas }
}

export function consultaParametro(rel, v) {
  const c = v.papeis.Values[0]
  const campos = rel.camposParametro?.[c.tabela]
  return campos ? `EVALUATE SELECTCOLUMNS('${c.tabela.replaceAll("'", "''")}', "rotulo", ${nomeColuna(c)}, "chave", '${c.tabela.replaceAll("'", "''")}'[${campos}])` : null
}

// Transforma as linhas da API ({"Tabela[Coluna]": v, "[m0]": v}) em algo fácil de ler nos visuais.
export function lerLinhas(consulta, linhas) {
  return linhas.map((l) => {
    const valores = new Map()
    consulta.colunas.forEach((c) => valores.set(chaveCampo(c), l[`${c.tabela}[${c.campo}]`] ?? null))
    consulta.medidas.forEach((m, i) => valores.set(chaveCampo(m), l[`[m${i}]`] ?? null))
    return { de: (c) => c ? valores.get(chaveCampo(c)) ?? null : null }
  })
}

/** Período gravado: vale o filtro, e não só as datas do seletor, que nem sempre estão no arquivo. */
function periodoSalvo(v) {
  const p = v.selecao.predicado, data = (m) => m && new Date(Date.UTC(+m[2], +m[3] - 1, +m[4] - (m[1] === '<' ? 1 : 0))).toISOString().slice(0, 10)
  const D = 'DATE\\((\\d+), (\\d+), (\\d+)\\)'
  return { de: data(p.match(new RegExp(`(>=) ${D}`))) || null, ate: data(p.match(new RegExp(`(<=?) ${D}`))) || null }
}
export function selecoesIniciais(rel) {
  const s = {}
  for (const p of rel.paginas) for (const v of p.visuais) {
    if (!ehSegmentacao(v) || !v.selecao || s[chaveSelecao(v)]) continue
    s[chaveSelecao(v)] = ehPeriodo(v) ? periodoSalvo(v) : v.selecao.valores ? { valores: v.selecao.valores } : { predicado: v.selecao.predicado }
  }
  return s
}

// ---------- metadados do modelo: formato das medidas e coluna que ordena cada categoria ----------
export const CONSULTAS_MODELO = [
  { id: 'modelo:medidas', onde: 'Modelo / formato das medidas', dax: 'EVALUATE SELECTCOLUMNS(INFO.VIEW.MEASURES(), "medida", [Name], "formato", [FormatString])' },
  { id: 'modelo:colunas', onde: 'Modelo / formato e ordem das colunas', dax: 'EVALUATE SELECTCOLUMNS(INFO.VIEW.COLUMNS(), "tabela", [Table], "coluna", [Name], "formato", [FormatString], "ordem", [SortByColumn])' },
]
// Colunas do relatório cuja ordem aparece na tela: eixos, legendas, linhas de matriz e segmentadores.
export function colunasOrdenaveis(rel) {
  const m = new Map()
  const juntar = (c) => m.set(`${c.tabela}|${c.campo}`, { tabela: c.tabela, campo: c.campo })
  for (const p of rel.paginas) for (const v of p.visuais) for (const c of Object.values(v.papeis || {}).flat()) if (c.tipo === 'coluna' && !rel.opcoesParametro[c.tabela]) juntar(c)
  Object.values(rel.opcoesParametro).flat().forEach(juntar)
  return [...m.values()]
}
export function consultaOrdem(c, ordem) {
  const t = `'${c.tabela.replaceAll("'", "''")}'`, [a, b] = [nomeColuna(c), nomeColuna({ tabela: c.tabela, campo: ordem })]
  return `EVALUATE SELECTCOLUMNS(SUMMARIZE(${t}, ${a}, ${b}), "valor", ${a}, "ordem", ${b})`
}
