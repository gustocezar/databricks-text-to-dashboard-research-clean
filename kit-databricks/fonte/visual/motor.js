// Regras de comparação. Não acessa rede nem tela: recebe os dados e devolve o parecer de cada caminho.
// Estados: 'ok' (conferido e igual), 'diverge' (conferido e diferente), 'falta' (não deu para conferir), 'na' (não se aplica).
import { canonico } from './dax-canonico.js'

/** Fração de pontos diferentes aceita nas fotos e folga da posição, em pontos da página. */
export const LIMITES = { imagemReplica: 0.001, imagemHtml: 0.02, posicao: 1.5 }
export const res = (estado, motivo = '', detalhes = []) => ({ estado, motivo, detalhes: detalhes.slice(0, 12) })
const CARTOES = new Set(['card', 'cardVisual', 'multiRowCard', 'kpi', 'gauge'])
const TABELAS = new Set(['tableEx', 'pivotTable'])
export const ehCartao = (tipo) => CARTOES.has(tipo)
export const ehTabela = (tipo) => TABELAS.has(tipo)

export const iguais = (a, b) => {
  if (a === null || a === undefined || a === '') return b === null || b === undefined || b === ''
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= Math.max(1e-6, 1e-9 * Math.max(Math.abs(a), Math.abs(b)))
  return a === b
}
const mostrar = (v) => v === null || v === undefined ? '(vazio)' : typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 6 }) : String(v)

// ---------- respostas do modelo ----------
export function lerResposta(r) {
  const tabela = r?.results?.[0]?.tables?.[0]
  const erro = r?.results?.[0]?.error || tabela?.error || r?.error
  if (tabela && !erro) return { linhas: tabela.rows || [] }
  return { erro: erro?.message || erro?.['pbi.error']?.details?.[0]?.detail?.value || erro?.code || 'a consulta falhou' }
}
export const colunaResposta = (dax) => { const m = dax.match(/^'((?:[^']|'')+)'\[((?:[^\]]|\]\])+)\]$/); return m ? `${m[1].replaceAll("''", "'")}[${m[2].replaceAll(']]', ']')}]` : dax }
const semParametros = (filtros, parametros) => filtros.filter((f) => !f.colunas.every((c) => parametros.includes(colunaResposta(c).replace(/\[[^[]*$/, '')))).map((f) => f.condicao).sort()

/** Linhas de uma consulta como { chaves: [...], valores: [...] }, na ordem de campos do primeiro leitor. */
export function linhasDe(consulta, resposta, chaves, medidas) {
  return resposta.linhas.map((l) => ({
    chaves: chaves.map((c) => l[colunaResposta(c)] ?? null),
    valores: medidas.map((m) => { const achada = consulta.medidas.find((x) => x.expr === m.expr); return achada ? l[`[${achada.nome}]`] ?? null : null }),
  }))
}
const vazia = (l) => l.valores.length > 0 && l.valores.every((v) => v === null)
const texto = (l) => l.chaves.map(mostrar).join(' / ') || 'total'

/** Caminho 1: a mesma pergunta escrita por dois leitores independentes do PBIX, executada duas vezes no modelo. */
export function compararConsultas(c, respostas, parametros) {
  const a = c.a, ra = respostas[a.id]
  if (!ra) return res('falta', 'consulta não executada')
  if (ra.erro) return res('falta', `o modelo recusou a consulta: ${ra.erro}`)
  const igual = (x, y) => JSON.stringify([...x].sort()) === JSON.stringify([...y].sort())
  const b = c.b.find((x) => igual(x.chaves, a.chavesDax))
  if (!b) return res('diverge', 'os dois leitores do PBIX entenderam campos diferentes neste visual')
  if (b.avisos.length) return res('falta', `filtro especial: ${b.avisos.join(', ')}`)
  const fa = semParametros(a.filtros, parametros), fb = semParametros(b.filtros, parametros)
  if (!igual(fa, fb)) return res('diverge', 'os dois leitores do PBIX entenderam filtros diferentes', [...fa.filter((f) => !fb.includes(f)).map((f) => `só no leitor 1: ${f}`), ...fb.filter((f) => !fa.includes(f)).map((f) => `só no leitor 2: ${f}`)])
  const semPar = a.medidas.filter((m) => !b.medidas.some((x) => x.expr === m.expr))
  if (semPar.length) return res('diverge', `o segundo leitor não usa ${semPar.map((m) => m.expr).join(', ')}`)
  const rb = respostas[b.id]
  if (!rb) return res('falta', 'segunda consulta não executada')
  if (rb.erro) return res('falta', `o modelo recusou a segunda consulta: ${rb.erro}`)
  const la = linhasDe(a, ra, a.chavesDax, a.medidas).filter((l) => !vazia(l)), lb = linhasDe(b, rb, a.chavesDax, a.medidas).filter((l) => !vazia(l))
  const limitado = la.length > lb.length && lb.length >= 500 && lb.length % 500 === 0
  const mapa = new Map(la.map((l) => [JSON.stringify(l.chaves), l]))
  const dif = []
  for (const l of lb) {
    const par = mapa.get(JSON.stringify(l.chaves))
    if (!par) { dif.push(`${texto(l)}: só no resultado 2`); continue }
    mapa.delete(JSON.stringify(l.chaves))
    l.valores.forEach((v, i) => { if (!iguais(par.valores[i], v)) dif.push(`${texto(l)}, ${a.nomes[i]}: ${mostrar(par.valores[i])} × ${mostrar(v)}`) })
  }
  if (!limitado) for (const l of mapa.values()) dif.push(`${texto(l)}: só no resultado 1`)
  if (dif.length) return res('diverge', `${dif.length} diferença(s) entre os dois resultados`, dif)
  return limitado ? res('falta', `só as ${lb.length} primeiras de ${la.length} linhas foram comparadas`) : res('ok', `${la.length} linha(s) iguais`)
}

// ---------- números escritos na tela ----------
const UNIDADES = { mil: 1e3, k: 1e3, mi: 1e6, m: 1e6, bi: 1e9, bn: 1e9, b: 1e9, tri: 1e12, t: 1e12 }
const NUMERO = /(?<![\p{L}\d])(\()?\s*([-−]\s*)?(?:R\$|US\$|\$|€)?\s*([-−]\s*)?(\d{1,3}(?:[.\u00a0\u202f ]\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s*(%|mil\b|mi\b|bi\b|tri\b)?(?!\p{L})/giu
const DATA = /\b\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?|\b\d{4}-\d{2}-\d{2}\b/g

/** Números de um texto em português, com a precisão mostrada. */
export function numeros(t) {
  const saida = []
  for (const m of String(t).replace(DATA, ' ').matchAll(NUMERO)) {
    const cru = m[4].replace(/[.\u00a0\u202f ]/g, '')
    const casas = cru.split(',')[1]?.length || 0
    const u = m[5] === '%' ? 0.01 : UNIDADES[m[5]?.toLowerCase()] || 1
    const sinal = m[2] || m[3] || (m[1] && /^\s*\)/.test(String(t).slice(m.index + m[0].length))) ? -1 : 1
    saida.push({ texto: m[0].trim().replace(/[\s\u00a0\u202f]+/g, ' '), valor: sinal * Number(cru.replace(',', '.')) * u, folga: 0.5 * 10 ** -casas * u * 1.0001 + 1e-9 })
  }
  return saida
}
export const casa = (n, valor) => typeof valor === 'number' && Math.abs(n.valor - valor) <= n.folga + 1e-9 * Math.abs(valor)

const normal = (t) => String(t ?? '').normalize('NFC').replace(/[\s\u00a0\u202f]+/g, ' ').trim().toLowerCase()
const dataTela = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10).split('-').reverse().join('/') : v
const rotulos = (linhas) => new Set(linhas.flatMap((l) => l.chaves).filter((x) => x !== null).map((x) => normal(dataTela(x))))

/** Todos os valores que o modelo devolve para o visual, em qualquer nível (linhas, subtotais e total). */
export function valoresDoModelo(c, respostas) {
  const linhas = []
  const a = respostas[c.a.id]
  if (a && !a.erro) linhas.push(...linhasDe(c.a, a, c.a.chavesDax, c.a.medidas).map((l) => ({ ...l, principal: true })))
  for (const b of c.b) { const r = respostas[b.id]; if (r && !r.erro) linhas.push(...linhasDe(b, r, b.chaves, b.medidas)) }
  return linhas
}

/** Caminho 2: o que aparece escrito no original desenhado pelo Power BI contra o que o modelo respondeu. */
export function conferirTela(tipo, textos, c, respostas) {
  if (!textos) return res('falta', 'o texto da tela não pôde ser lido')
  const linhas = valoresDoModelo(c, respostas)
  if (!linhas.length) return res('falta', 'sem resposta do modelo para comparar')
  const nomes = rotulos(linhas)
  const visiveis = textos.map((t) => t.t).filter((t) => !nomes.has(normal(t)))
  const todos = linhas.flatMap((l) => l.valores)
  const principais = linhas.filter((l) => l.principal).flatMap((l) => l.valores)
  const textuais = principais.filter((v) => typeof v === 'string' && v)
  const daTela = visiveis.flatMap(numeros)
  const semDono = daTela.filter((n) => !todos.some((v) => casa(n, v)))
  const esperados = principais.filter((v) => typeof v === 'number')
  if (ehCartao(tipo)) {
    const tela = normal(textos.map((t) => t.t).join(' '))
    const faltam = [...esperados.filter((v) => !daTela.some((n) => casa(n, v))), ...textuais.filter((v) => !tela.includes(normal(dataTela(v)).slice(0, 40)))]
    if (!esperados.length && !textuais.length) return daTela.length && semDono.length ? res('diverge', 'a tela mostra número, mas o modelo devolveu vazio', semDono.map((n) => n.texto)) : res('falta', 'o modelo devolveu vazio')
    if (!faltam.length) return res('ok', `${esperados.length + textuais.length} valor(es) da tela batem com o modelo`)
    // Um número solto na tela não contradiz um valor que é texto.
    if (semDono.length && faltam.some((v) => typeof v === 'number')) return res('diverge', 'o número da tela não bate com o modelo', faltam.map((v) => `modelo: ${mostrar(v)}; na tela: ${semDono.map((n) => n.texto).join(', ')}`))
    return res('falta', 'parte dos valores não aparece na tela', faltam.map(mostrar))
  }
  if (ehTabela(tipo)) {
    if (!daTela.length) return linhas.some((l) => l.chaves.length) && !esperados.length && visiveis.length ? textosDaTabela(textos, nomes) : res('falta', 'nenhum número visível na tela')
    if (semDono.length) return res('diverge', `${semDono.length} número(s) da tabela não existem no resultado do modelo`, semDono.map((n) => n.texto))
    return res('ok', `${daTela.length} número(s) visíveis batem com o modelo`)
  }
  if (!esperados.length) return res('falta', 'visual sem números')
  const vistos = esperados.filter((v) => daTela.some((n) => casa(n, v)))
  // Em gráficos, os números dos eixos se misturam aos rótulos; só vale como prova quando todos os rótulos aparecem.
  return vistos.length === esperados.length ? res('ok', `${vistos.length} rótulo(s) batem com o modelo`) : res('falta', `${vistos.length} de ${esperados.length} valores têm rótulo visível`)
}
function textosDaTabela(textos, nomes) {
  const achados = textos.filter((t) => nomes.has(normal(t.t))).length
  return achados ? res('ok', `${achados} texto(s) visíveis existem no modelo`) : res('falta', 'nenhum texto da tabela reconhecido')
}

// ---------- dados exportados pelo Power BI e consultas do Analisador de Desempenho ----------
export function lerCsv(csv) {
  const linhas = [[]]
  let campo = '', aspas = false
  const t = csv.replace(/^\uFEFF/, '')
  const sep = (t.split('\n')[0].match(/;/g)?.length || 0) > (t.split('\n')[0].match(/,/g)?.length || 0) ? ';' : ','
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (aspas) { if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++ } else aspas = false } else campo += c }
    else if (c === '"') aspas = true
    else if (c === sep) { linhas.at(-1).push(campo); campo = '' }
    else if (c === '\n') { linhas.at(-1).push(campo.replace(/\r$/, '')); campo = ''; linhas.push([]) }
    else campo += c
  }
  linhas.at(-1).push(campo.replace(/\r$/, ''))
  return linhas.filter((l) => l.length > 1 || l[0] !== '')
}

/** Leituras possíveis de uma célula: o Power BI pode exportar com formato (pt-BR ou inglês) ou sem. */
function leituras(celula) {
  if (typeof celula === 'number') return [{ valor: celula, folga: Math.max(1e-6, Math.abs(celula) * 1e-9) }]
  const t = String(celula ?? '').trim()
  const saida = []
  if (/^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(t)) { const v = Number(t); saida.push({ valor: v, folga: Math.max(1e-6, Math.abs(v) * 1e-9) }) }
  if (/\d/.test(t)) {
    const pt = numeros(t); if (pt.length === 1) saida.push(pt[0])
    const en = numeros(t.replace(/[.,]/g, (x) => x === '.' ? ',' : '.')); if (en.length === 1) saida.push(en[0])
  }
  return saida
}
const dataCelula = (t) => { const m = String(t).match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(t) }

/** Caminhos 3 e 4: as linhas que o Power BI entregou contra as linhas da consulta, casadas pelas categorias. */
export function conferirLinhas(cabecalho, linhas, c, respostas, origem) {
  const a = c.a, ra = respostas[a.id]
  if (!ra || ra.erro) return res('falta', 'sem resposta do modelo para comparar')
  if (!a.medidas.length) return res('falta', 'visual sem números')
  const minhas = linhasDe(a, ra, a.chavesDax, a.medidas).filter((l) => !vazia(l))
  const nomeCurto = (n) => normal(n).replace(/^.*\[|\]$/g, '').replace(/[^\p{L}\p{N}]+/gu, '_')
  const colunas = a.medidas.map((m) => { const alvo = nomeCurto(m.expr); const i = cabecalho.map(nomeCurto).indexOf(alvo); return i >= 0 ? i : cabecalho.map(nomeCurto).indexOf(nomeCurto(a.nomes?.[a.medidas.indexOf(m)] ?? m.expr)) })
  const deles = linhas.map((l) => ({ celulas: l, textos: l.map((x) => normal(dataCelula(x))) }))
  const preenchida = (x) => x !== null && x !== undefined && String(x).trim() !== ''
  const dif = []; let achadas = 0, semLugar = 0
  for (const l of minhas) {
    const chaves = l.chaves.map((x) => normal(dataCelula(dataTela(x ?? ''))))
    const pares = deles.filter((d) => chaves.every((k) => d.textos.some((t) => t === k || (k === '' && t === '(em branco)'))))
    // Duas categorias com o mesmo texto não permitem saber qual é qual.
    if (pares.length !== 1) { if (pares.length > 1) return res('falta', `linhas repetidas em ${origem}`); continue }
    achadas++
    l.valores.forEach((v, i) => {
      if (v === null) {
        if (colunas[i] >= 0) { const x = pares[0].celulas[colunas[i]]; if (preenchida(x)) dif.push(`${texto(l)}, ${a.nomes[i]}: modelo (vazio); ${origem} ${x}`) }
        // Sem saber qual é a coluna, um valor a mais na linha não pode ser dado como conferido.
        else if (pares[0].celulas.filter(preenchida).length > chaves.filter(Boolean).length + l.valores.filter((x) => x !== null).length) semLugar++
        return
      }
      const candidatas = colunas[i] >= 0 ? [pares[0].celulas[colunas[i]]] : pares[0].celulas
      const ok = typeof v === 'number' ? candidatas.some((x) => leituras(x).some((n) => casa(n, v))) : candidatas.some((x) => normal(dataCelula(x)) === normal(dataTela(v)))
      if (!ok) dif.push(`${texto(l)}, ${a.nomes[i]}: modelo ${mostrar(v)}; ${origem} ${candidatas.map(String).join(' | ')}`)
    })
  }
  if (dif.length) return res('diverge', `${dif.length} valor(es) diferentes em ${origem}`, dif)
  if (!achadas) return minhas.length || !deles.length ? res('falta', `não reconheci as linhas de ${origem}`) : res('diverge', `${origem} traz linhas que o modelo não devolveu`)
  if (achadas < minhas.length && deles.length >= minhas.length) return res('diverge', `${minhas.length - achadas} linha(s) do modelo não estão em ${origem}`)
  // O total da tabela é uma consulta a mais, sem categorias; só a matriz exporta outros níveis.
  if (deles.length > achadas + 1 && c.b.filter((b) => b.chaves.length).length < 2) return res('diverge', `${origem} traz ${deles.length} linha(s) e o modelo ${minhas.length}`)
  // Topo, "mostrar mais" e janelas do Power BI devolvem só as primeiras linhas: o resto não foi visto.
  if (achadas < minhas.length) return res('falta', `só ${achadas} de ${minhas.length} linhas aparecem em ${origem}`)
  if (semLugar) return res('falta', `${semLugar} linha(s) de ${origem} têm um valor que o modelo devolveu vazio, em coluna não reconhecida`)
  return res('ok', `${achadas} linha(s) iguais em ${origem}`)
}

/** Consultas gravadas pelo Analisador de Desempenho, a última de cada visual. */
export function lerAnalisador(json) {
  const eventos = json?.events || [], porId = new Map(eventos.map((e) => [e.id, e])), saida = new Map()
  for (const e of eventos) {
    if (e.name !== 'Execute DAX Query' || !e.metrics?.QueryText || e.metrics.Error || e.metrics.Canceled) continue
    let pai = e; const vistos = new Set()
    while (pai && pai.name !== 'Visual Container Lifecycle' && !vistos.has(pai.id)) { vistos.add(pai.id); pai = porId.get(pai.parentId) }
    const visual = pai?.metrics?.visualId
    if (visual) saida.set(visual, [...(saida.get(visual)?.pai === pai.id ? saida.get(visual).consultas : []), e.metrics.QueryText].reduce((o, q) => (o.consultas.push(q), o), { pai: pai.id, consultas: [] }))
  }
  return new Map([...saida].map(([k, v]) => [k, v.consultas]))
}

// ---------- filtros, layout e aparência ----------
const dia = (v) => typeof v === 'string' ? v.slice(0, 10) : v instanceof Date ? v.toISOString().slice(0, 10) : null
const andar = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)

/** O período publicado termina em um dia certo, e o PBIX deixa o fim aberto? Devolve esse dia. */
export const fimSoNaTela = (seg, estado) => seg.periodo && !seg.salvo?.ate ? conferirSegmentacao(seg, estado).fim : undefined

/** Seleção de uma segmentação no original publicado contra a que está no arquivo PBIX. `ultimoDia`: a última data que o modelo tem. */
export function conferirSegmentacao(seg, estado, ultimoDia = null) {
  if (!estado) return res('falta', 'a seleção não pôde ser lida')
  const filtros = estado.filters || []
  if (seg.periodo) {
    let de = null, ate = null
    for (const f of filtros) for (const c of f.conditions || []) {
      if (c.operator === 'GreaterThanOrEqual') de = dia(c.value)
      if (c.operator === 'GreaterThan') de = andar(dia(c.value), 1)
      if (c.operator === 'LessThanOrEqual') ate = dia(c.value)
      if (c.operator === 'LessThan') ate = andar(dia(c.value), -1)
    }
    if (filtros.length && !de && !ate) return res('falta', 'período em formato não reconhecido (por exemplo, data relativa)')
    const br = (x) => x ? x.split('-').reverse().join('/') : 'aberto'
    const s = seg.salvo || {}
    // A tela pode preencher uma ponta aberta com o limite dos dados. Outro dia pode ser um filtro que não está no PBIX.
    if ((s.de || null) === de && !s.ate && ate && ate !== ultimoDia) return { ...res('falta', `o PBIX deixa o fim aberto e o publicado para em ${br(ate)}${ultimoDia ? `; os dados vão até ${br(ultimoDia)}` : ''}`), fim: ate }
    const ok = (s.de || null) === de && ((s.ate || null) === ate || !s.ate)
    return ok ? res('ok', `${br(de)} a ${br(ate)}`) : res('diverge', `publicado com ${br(de)} a ${br(ate)}; no PBIX, ${br(s.de)} a ${br(s.ate)}`)
  }
  const deles = filtros.filter((f) => f.operator !== 'All').flatMap((f) => f.values || []).map(normal).sort()
  const meus = (seg.salvo?.valores || []).map((v) => normal(v?.data || v)).sort()
  if (filtros.some((f) => !f.values && f.operator !== 'All')) return res('falta', 'seleção em formato não reconhecido')
  return JSON.stringify(deles) === JSON.stringify(meus) ? res('ok', meus.join(', ') || 'sem seleção') : res('diverge', `publicado com ${deles.join(', ') || 'nenhuma seleção'}; no PBIX, ${meus.join(', ') || 'nenhuma seleção'}`)
}

/** Posição e tamanho. `achado` é o retângulo lido na tela ou na API. */
export function conferirPosicao(v, achado, folga, origem) {
  if (!achado) return res(v.oculto ? 'na' : 'diverge', v.oculto ? 'oculto ao abrir' : `não existe em ${origem}`)
  const dif = [['x', 'x'], ['y', 'y'], ['l', 'largura'], ['a', 'altura']].filter(([k]) => Math.abs(v[k] - achado[k]) > folga).map(([k, n]) => `${n} ${Math.round(v[k] * 10) / 10} no PBIX e ${Math.round(achado[k] * 10) / 10} em ${origem}`)
  return dif.length ? res('diverge', `posição ou tamanho diferente em ${origem}`, dif) : res('ok', `mesma posição e tamanho em ${origem}`)
}

const emOrdem = (textos) => [...textos].sort((p, q) => Math.abs(p.y + p.a / 2 - q.y - q.a / 2) > 4 ? p.y - q.y : p.x - q.x)
/** Os números na mesma altura do último texto "Total". Na matriz, "Total" também é nome de coluna, e aí não há números ao lado. */
function linhaDeTotal(textos) {
  const meio = (t) => t.y + t.a / 2, rotulo = textos.filter((t) => normal(t.t) === 'total').sort((a, b) => meio(b) - meio(a))[0]
  const linha = rotulo ? emOrdem(textos.filter((t) => t !== rotulo && Math.abs(meio(t) - meio(rotulo)) <= 4)).filter((t) => numeros(t.t).length) : []
  return linha.length ? linha : null
}
const semSinal = (t) => t.replace(/[\s\u00a0\u202f]+/g, ' ').replace('−', '-').toLowerCase()

/** O texto desenhado pelas duas versões do mesmo visual: números com o mesmo formato e categorias na mesma ordem. */
export function compararTextos(tipo, original, outra, c, respostas, nome) {
  if (!original || !outra) return res('falta', 'o texto da tela não pôde ser lido nas duas versões')
  const linhas = c ? valoresDoModelo(c, respostas) : []
  const nomes = rotulos(linhas)
  // Cartões cujo valor é um texto, como as descrições: vale o texto inteiro.
  if (ehCartao(tipo) && linhas.some((l) => l.principal && l.valores.some((v) => typeof v === 'string' && v)) && !linhas.some((l) => l.principal && l.valores.some((v) => typeof v === 'number'))) {
    const [x, y] = [original, outra].map((lista) => emOrdem(lista).map((t) => t.t).join(' '))
    if (!x && !y) return res('falta', 'sem texto visível nas duas versões')
    return normal(x).replace(/ /g, '') === normal(y).replace(/ /g, '') ? res('ok', 'mesmo texto') : res('diverge', 'texto diferente', [`original: ${x.slice(0, 200) || '(nada)'}`, `${nome}: ${y.slice(0, 200) || '(nada)'}`])
  }
  const separar = (lista) => {
    const o = emOrdem(lista)
    return { categorias: o.map((t) => normal(t.t)).filter((t) => nomes.has(t)), numeros: o.filter((t) => !nomes.has(normal(t.t))).flatMap((t) => numeros(t.t)) }
  }
  // A linha de Total fica presa embaixo, e cada versão mostra uma quantidade de linhas: ela é comparada à parte.
  const [to, tq] = ehTabela(tipo) && !nomes.has('total') ? [linhaDeTotal(original), linhaDeTotal(outra)] : []
  if (to && !tq) return res('diverge', `${nome} não mostra a linha de Total`, to.map((t) => t.t))
  if (tq && !to) return { ...res('falta', `só ${nome} mostra a linha de Total`, tq.map((t) => t.t)), parcial: true }
  const doTotal = (l) => l.flatMap((t) => numeros(t.t)).map((n) => semSinal(n.texto))
  if (to && JSON.stringify(doTotal(to)) !== JSON.stringify(doTotal(tq))) return res('diverge', 'linha de Total diferente', [`original: ${doTotal(to).join('; ')}`, `${nome}: ${doTotal(tq).join('; ')}`])
  const p = separar(to ? original.filter((t) => !to.includes(t)) : original), q = separar(tq ? outra.filter((t) => !tq.includes(t)) : outra)
  if (!p.numeros.length && !p.categorias.length) return q.numeros.length ? res('diverge', `o original não mostra número e ${nome} mostra`, q.numeros.map((n) => n.texto)) : res('falta', 'visual sem números nem categorias na tela')
  if (!ehTabela(tipo) && !ehCartao(tipo)) {
    // Gráficos: eixos podem ter divisões diferentes; compara-se a ordem das categorias que aparecem nos dois.
    const comuns = p.categorias.filter((x) => q.categorias.includes(x))
    if (!comuns.length) return res('falta', 'as categorias não puderam ser lidas nas duas versões')
    const mesma = JSON.stringify(comuns) === JSON.stringify(q.categorias.filter((x) => p.categorias.includes(x)))
    if (mesma) return compararRotulos(p.numeros, q.numeros, linhas, `${comuns.length} categoria(s) na mesma ordem`, nome)
    return res('diverge', 'as categorias estão em outra ordem', [`original: ${comuns.slice(0, 8).join(', ')}`, `${nome}: ${q.categorias.slice(0, 8).join(', ')}`])
  }
  const n = ehTabela(tipo) ? Math.min(p.numeros.length, q.numeros.length) : Math.max(p.numeros.length, q.numeros.length)
  if (!n) return res(p.numeros.length ? 'diverge' : 'falta', p.numeros.length ? `${nome} não mostra os números do original` : 'sem números na tela')
  const dif = []
  // Tabelas roláveis mostram quantidades diferentes de linhas; o trecho comum começa no topo.
  // Uma linha a menos é a que ficou cortada na borda; mais que isso é conteúdo que falta.
  const umaLinha = c ? c.a.medidas.length : 0
  for (let i = 0; i < n; i++) {
    const x = p.numeros[i], y = q.numeros[i]
    if (!x || !y || semSinal(x.texto) !== semSinal(y.texto)) dif.push(`original ${x?.texto ?? '(nada)'}; ${nome} ${y?.texto ?? '(nada)'}`)
  }
  if (dif.length) return res('diverge', 'número, formato ou ordem diferente', dif)
  if (p.numeros.length - q.numeros.length > umaLinha) return { ...res('falta', `${nome} mostra ${q.numeros.length} de ${p.numeros.length} números do original`), parcial: true }
  return res('ok', `${n} número(s) escritos do mesmo jeito`)
}

/**
 * Em gráficos, os números dos eixos se misturam aos rótulos. Um número da tela só conta como rótulo quando é um valor do modelo,
 * e cada valor usa um número. Quando pelo menos metade dos valores tem rótulo no original, a outra versão precisa mostrá-los.
 */
function compararRotulos(original, outra, linhas, categorias, nome) {
  const principais = linhas.filter((l) => l.principal).flatMap((l) => l.valores).filter((v) => typeof v === 'number')
  const tirar = (lista, serve) => { const i = lista.findIndex(serve); return i < 0 ? null : lista.splice(i, 1)[0] }
  const livres = [...original], rotulosDaTela = principais.map((v) => tirar(livres, (n) => casa(n, v))).filter(Boolean)
  if (!rotulosDaTela.length || rotulosDaTela.length * 2 < principais.length) return res('ok', `${categorias}; sem rótulo de valor para comparar`)
  const restantes = [...outra], faltam = rotulosDaTela.filter((n) => !tirar(restantes, (m) => Math.abs(m.valor - n.valor) <= Math.max(m.folga, n.folga)))
  if (!faltam.length) return res('ok', `${categorias} e ${rotulosDaTela.length} rótulo(s) iguais`)
  // Um número que não está no modelo nem no original, no lugar de um rótulo que sumiu, é um valor errado.
  const estranhos = restantes.filter((m) => !principais.some((v) => casa(m, v)) && !original.some((n) => Math.abs(m.valor - n.valor) <= Math.max(m.folga, n.folga)))
  const detalhes = faltam.map((n) => `original ${n.texto}; não aparece em ${nome}`)
  if (rotulosDaTela.length === principais.length && estranhos.length) return res('diverge', 'rótulo de valor diferente', [...detalhes, `só em ${nome}: ${estranhos.map((m) => m.texto).join(', ')}`])
  return { ...res('falta', `${faltam.length} rótulo(s) do original não aparecem em ${nome}`, detalhes), parcial: true }
}

/** Diferença entre dois recortes já reduzidos e com o mesmo tamanho (RGBA). Devolve a fração de pontos diferentes. */
export function diferencaImagem(a, b, limiar) {
  let n = 0
  const marcas = new Uint8Array(a.length / 4)
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
    if (d > limiar) { n++; marcas[i / 4] = 1 }
  }
  return { fracao: n / marcas.length, marcas }
}

// ---------- parecer ----------
/** Junta os caminhos. Uma divergência basta para reprovar; aprovar exige o original como testemunha. */
export function parecer(caminhos, comNumeros, oculto) {
  const lista = Object.entries(caminhos)
  const divergentes = lista.filter(([, r]) => r.estado === 'diverge').map(([k]) => k)
  if (divergentes.length) return { estado: 'diverge', por: divergentes }
  const ok = (k) => caminhos[k]?.estado === 'ok'
  const faltam = []
  // Visuais que só aparecem com um botão não estão na tela que foi fotografada.
  if (comNumeros && oculto) faltam.push('oculto')
  else if (comNumeros) {
    if (!ok('consultas')) faltam.push('consultas')
    if (!['tela', 'exportacao', 'analisador'].some(ok)) faltam.push('original')
    // Texto que não pôde ser lido é coberto pela foto; texto lido e incompleto, não.
    if (caminhos.textos?.parcial || (!ok('textos') && !ok('imagem'))) faltam.push('textos')
    if (caminhos.textosReplica && (caminhos.textosReplica.parcial || (!ok('textosReplica') && !ok('imagemReplica')))) faltam.push('textosReplica')
  }
  for (const k of ['filtro', 'posicao', 'posicaoHtml', 'imagem', 'imagemReplica']) if (caminhos[k] && !['ok', 'na'].includes(caminhos[k].estado)) faltam.push(k)
  return faltam.length ? { estado: 'falta', por: faltam } : { estado: 'ok', por: lista.filter(([, r]) => r.estado === 'ok').map(([k]) => k) }
}
export { canonico }
