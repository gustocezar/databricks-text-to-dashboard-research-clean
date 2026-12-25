// Lê a definição do relatório (formato PBIR) e devolve tudo de que a versão em HTML precisa:
// layout, estilos já resolvidos, filtros, botões e campos. O que não for entendido fica marcado no visual, e nunca é ignorado.
const RECURSOS = 'Report/StaticResources/'
// Cores do Power BI quando o tema básico não vem no arquivo.
const TEMA_PADRAO = { background: '#FFFFFF', foreground: '#252423', foregroundNeutralSecondary: '#605E5C', dataColors: ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550'] }
const FUNCOES = ['SUM', 'AVERAGE', 'DISTINCTCOUNT', 'MIN', 'MAX', 'COUNT', 'MEDIAN', 'STDEV.P', 'VAR.P']
const COMPARA = ['=', '>', '>=', '<', '<=']

/** `partes`: caminho dentro do arquivo e conteúdo. `area` e `modelo` não fazem parte do resultado: o kit os descobre à parte. */
export function converterRelatorio(partes, id, nome) {
  const texto = (b) => new TextDecoder().decode(b)
  const ler = (p) => { if (!partes[p]) throw new Error(`o arquivo não traz ${p}`); return JSON.parse(texto(partes[p])) }
  const abaixo = (pasta) => [...new Set(Object.keys(partes).filter((p) => p.startsWith(`${pasta}/`)).map((p) => p.slice(pasta.length + 1).split('/')[0]))].sort()
  const avisos = new Set()
  const avisar = (t) => { avisos.add(t) }

  // ---------- tema e cores ----------
  const relatorio = ler('Report/definition/report.json')
  const temas = relatorio.themeCollection || {}, caminhoBase = `${RECURSOS}SharedResources/BaseThemes/${temas.baseTheme?.name}.json`
  const base = partes[caminhoBase] ? ler(caminhoBase) : TEMA_PADRAO
  if (base === TEMA_PADRAO) avisar('O tema básico do Power BI não veio no arquivo. As cores e os tamanhos que dependem dele são os mais comuns, e podem diferir do original.')
  const caminhoProprio = temas.customTheme && [`${RECURSOS}RegisteredResources/${temas.customTheme.name}`, `${RECURSOS}RegisteredResources/${temas.customTheme.name}.json`].find((p) => partes[p])
  const proprio = caminhoProprio ? ler(caminhoProprio) : {}
  if (temas.customTheme && !caminhoProprio) avisar('O tema personalizado não veio no arquivo.')
  const tema = { ...TEMA_PADRAO, ...base, ...proprio }
  const paleta = tema.dataColors
  const corBase = [tema.background, tema.foreground, ...paleta]

  function tom(hex, p) {
    if (!p || !hex) return hex
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    return '#' + c.map((v) => Math.round(p > 0 ? v + (255 - v) * p : v * (1 + p)).toString(16).padStart(2, '0')).join('')
  }
  const corNomeada = (v) => (typeof v === 'string' && !v.startsWith('#') && typeof tema[v] === 'string' ? tema[v] : v)

  function literal(v) {
    if (typeof v !== 'string') return v
    if (v === 'null') return null
    if (v === 'true' || v === 'false') return v === 'true'
    if (/^-?[\d.]+(E[+-]?\d+)?[DLM]?$/i.test(v)) return parseFloat(v)
    const data = v.match(/^datetime'(\d{4}-\d\d-\d\d)T/)
    if (data) return { data: data[1] }
    return v.startsWith("'") ? v.slice(1, -1).replaceAll("''", "'") : v
  }

  // ---------- campos ----------
  function campo(expr, apelidos = {}) {
    if (!expr) return null
    if (expr.Measure || expr.Column) {
      const alvo = expr.Measure || expr.Column
      const ref = alvo.Expression?.SourceRef || {}
      return { tipo: expr.Measure ? 'medida' : 'coluna', tabela: ref.Entity || apelidos[ref.Source], campo: alvo.Property }
    }
    if (expr.Aggregation) return { ...campo(expr.Aggregation.Expression, apelidos), tipo: 'agregacao', funcao: FUNCOES[expr.Aggregation.Function] }
    return null
  }

  function condicao(e) {
    if (e.And) return { e: [condicao(e.And.Left), condicao(e.And.Right)] }
    if (e.Or) return { ou: [condicao(e.Or.Left), condicao(e.Or.Right)] }
    if (e.Not) return { nao: condicao(e.Not.Expression) }
    if (e.Comparison) return { op: COMPARA[e.Comparison.ComparisonKind], a: campo(e.Comparison.Left), b: valor({ expr: e.Comparison.Right }) }
    avisar('Uma regra de cor não foi reconhecida.'); return { op: '=', a: null, b: 0 }
  }

  // Converte qualquer valor de propriedade do PBIR em algo pronto para CSS ou para o React.
  function valor(v) {
    if (Array.isArray(v)) return v.map(valor)
    if (v === null || typeof v !== 'object') return corNomeada(v)
    if (v.solid) return valor(v.solid.color)
    if (v.Literal) return literal(v.Literal.Value)
    if (v.expr) return expressao(v.expr)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valor(x)]))
  }
  function expressao(e) {
    if (e.Literal) return literal(e.Literal.Value)
    if (e.ThemeDataColor) return tom(corBase[e.ThemeDataColor.ColorId], e.ThemeDataColor.Percent)
    if (e.ResourcePackageItem) return { recurso: e.ResourcePackageItem.ItemName }
    if (e.Measure || e.Column || e.Aggregation) return { campo: campo(e) }
    if (e.Conditional) return { casos: e.Conditional.Cases.map((c) => ({ se: condicao(c.Condition), valor: expressao(c.Value) })) }
    if (e.FillRule) return { gradiente: gradiente(e.FillRule.FillRule), por: campo(e.FillRule.Input) }
    avisar(`Uma propriedade de formatação não foi reconhecida (${Object.keys(e)[0]}).`); return null
  }
  function gradiente(regra) {
    const g = regra.linearGradient3 || regra.linearGradient2
    return [g.min, g.mid, g.max].filter(Boolean).map((p) => valor(p.color))
  }

  // ---------- objetos de formatação, com a herança do tema ----------
  function objetos(tipo, visual) {
    const saida = {}
    const juntar = (nomeObj, props, chave) => {
      const o = (saida[nomeObj] ||= {})
      const destino = chave ? ((o[chave[0]] ||= {})[chave[1]] ||= {}) : (o.base ||= {})
      Object.assign(destino, props)
    }
    for (const t of [base, proprio]) {
      for (const alvo of ['*', tipo]) {
        for (const [n, lista] of Object.entries(t.visualStyles?.[alvo]?.['*'] || {})) {
          for (const item of lista) {
            const { $id, ...props } = item || {}
            juntar(n, valor(props), $id && $id !== 'default' ? ['estado', $id] : null)
          }
        }
      }
    }
    // As propriedades gravadas no visual vencem o tema; "definidos" diz quais objetos ele tocou.
    const definidos = {}
    for (const grupo of [visual.objects, visual.visualContainerObjects]) {
      for (const [n, lista] of Object.entries(grupo || {})) {
        for (const { selector: s, properties = {} } of lista) {
          const props = Object.fromEntries(Object.entries(properties).filter(([k]) => k !== 'filter' && k !== 'selfFilter').map(([k, v]) => [k, k === 'fillRule' ? { gradiente: gradiente(v) } : valor(v)]))
          const escopo = s?.data?.[0]?.scopeId?.Comparison
          if (!s || (s.id === 'default' && !s.metadata)) { juntar(n, props); Object.assign((definidos[n] ||= {}), props) }
          else if (escopo) ((saida[n] ||= {}).valores ||= []).push({ campo: campo(escopo.Left), valor: valor({ expr: escopo.Right }), props })
          else if (s.metadata) juntar(n, props, ['medida', s.id ? `${s.metadata}|${s.id}` : s.metadata])
          else if (s.data) juntar(n, props, ['todos', 'x'])
          else if (s.id) juntar(n, props, ['estado', s.id])
        }
      }
    }
    for (const o of Object.values(saida)) if (o.todos) o.todos = o.todos.x
    return { o: saida, definidos }
  }

  // ---------- filtros: viram trechos DAX sobre uma coluna ----------
  const daxTexto = (s) => `"${String(s).replaceAll('"', '""')}"`
  const daxValor = (v) => v === null ? 'BLANK()' : v?.data ? `DATE(${v.data.split('-').map(Number).join(', ')})` : typeof v === 'string' ? daxTexto(v) : String(v)
  const daxCampo = (c) => c.tipo === 'medida' ? `[${c.campo.replaceAll(']', ']]')}]` : `'${c.tabela.replaceAll("'", "''")}'[${c.campo.replaceAll(']', ']]')}]`
  function predicado(e, ap) {
    if (e.And) return `(${predicado(e.And.Left, ap)} && ${predicado(e.And.Right, ap)})`
    if (e.Or) return `(${predicado(e.Or.Left, ap)} || ${predicado(e.Or.Right, ap)})`
    if (e.Not) return `NOT(${predicado(e.Not.Expression, ap)})`
    if (e.In?.Values) {
      if (e.In.Expressions.length > 1) throw new Error('combinação de colunas')
      return `${daxCampo(campo(e.In.Expressions[0], ap))} IN {${e.In.Values.map((l) => daxValor(literal(l[0].Literal.Value))).join(', ')}}`
    }
    if (e.Comparison) {
      const c = daxCampo(campo(e.Comparison.Left, ap)), v = literal(e.Comparison.Right.Literal.Value)
      return v === null ? `ISBLANK(${c})` : `${c} ${COMPARA[e.Comparison.ComparisonKind]} ${daxValor(v)}`
    }
    throw new Error(Object.keys(e).join(', '))
  }
  /** Um filtro que não dá para traduzir deixa o visual sem número. Mostrar o valor sem o filtro seria pior. */
  function lerFiltro(f, dono) {
    if (!f?.Where) return null
    try { return traduzirFiltro(f, dono) } catch (e) { return { impede: `um filtro não foi reconhecido (${e.message})` } }
  }
  function traduzirFiltro(f, dono) {
    const ap = Object.fromEntries(f.From.map((x) => [x.Name, x.Entity]))
    const alvo = campo(dono, ap)
    const cond = f.Where[0].Condition
    if (cond.In?.Table) {
      const sub = f.From.find((x) => x.Expression)?.Expression.Subquery.Query
      const apSub = Object.fromEntries(sub.From.map((x) => [x.Name, x.Entity]))
      const ordem = sub.OrderBy[0]
      return { topN: sub.Top, coluna: campo(cond.In.Expressions[0], ap), por: campo(ordem.Expression, apSub), direcao: ordem.Direction === 1 ? 'ASC' : 'DESC' }
    }
    const partes = f.Where.map((w) => predicado(w.Condition, ap))
    const expr = (cond.In || cond.Not?.Expression?.In)?.Expressions?.[0]
    const f1 = { campo: expr ? campo(expr, ap) : alvo, predicado: partes.join(' && ') }
    if (cond.In) f1.valores = cond.In.Values.map((l) => literal(l[0].Literal.Value))
    return f1
  }

  // ---------- parâmetros de campo ----------
  const opcoesParametro = {}
  const camposParametro = {}
  function registrarOpcao(tabela, rotulo, chave) {
    const m = String(chave).match(/^'(.+)'\[(.+)\]$/)
    if (!m) return
    const lista = (opcoesParametro[tabela] ||= [])
    if (!lista.some((x) => x.chave === chave)) lista.push({ chave, rotulo, tabela: m[1].replaceAll("''", "'"), campo: m[2] })
  }
  function anotacoes(f, tabela) {
    for (const w of f?.Where || []) {
      const meta = w.Annotations?.filterExpressionMetadata
      const interna = meta?.decomposedIdentities?.columns?.[0]?.value?.Column?.Property
      if (interna) camposParametro[tabela] = interna
      meta?.valueMap?.forEach((m, i) => {
        const chave = meta.decomposedIdentities?.values?.[i]?.[0]?.['0']?.[0]?.Literal?.Value
        if (chave) registrarOpcao(tabela, m['0'], literal(chave))
      })
    }
  }

  // ---------- visuais ----------
  function lerVisual(j) {
    const p = j.position
    const comum = { id: j.name, pai: j.parentGroupName || null, x: p.x, y: p.y, l: p.width, a: p.height, z: p.z || 0, oculto: !!j.isHidden }
    if (j.visualGroup) return { ...comum, tipo: 'grupo', nome: j.visualGroup.displayName }
    const v = j.visual || {}
    const { o, definidos } = objetos(v.visualType, v)
    const papeis = {}
    const parametros = []
    let impedido = ''
    const lerCampo = (f) => {
      const c = campo(f)
      if (!c?.tabela || !c.campo) impedido ||= f?.HierarchyLevel ? 'usa a hierarquia automática de datas' : 'usa um cálculo que só existe no visual'
      return c
    }
    for (const [papel, q] of Object.entries(v.query?.queryState || {})) {
      papeis[papel] = (q.projections || []).map((pr) => ({ ...lerCampo(pr.field), ref: pr.queryRef, nome: pr.displayName || pr.nativeQueryRef || pr.queryRef, ...(pr.format ? { formato: pr.format } : {}) }))
      for (const fp of q.fieldParameters || []) {
        const tabela = fp.parameterExpr.Column.Expression.SourceRef.Entity
        parametros.push({ papel, tabela, inicio: fp.index, quantos: fp.length })
        papeis[papel].slice(fp.index, fp.index + fp.length).forEach((c) => registrarOpcao(tabela, c.nome, `'${c.tabela.replaceAll("'", "''")}'[${c.campo}]`))
      }
    }
    const filtros = []
    for (const f of j.filterConfig?.filters || []) {
      anotacoes(f.filter, campo(f.field)?.tabela)
      const lido = lerFiltro(f.filter, f.field)
      if (lido?.impede) impedido ||= lido.impede
      else if (lido) filtros.push(lido)
    }
    const saida = { ...comum, tipo: v.visualType, o, definidos, papeis, filtros, parametros }
    if (impedido) saida.impedido = impedido
    const ordem = v.query?.sortDefinition?.sort?.[0]
    if (ordem && campo(ordem.field)) saida.ordem = { ...campo(ordem.field), direcao: ordem.direction === 'Ascending' ? 'ASC' : 'DESC' }
    if (v.syncGroup) saida.sincronia = v.syncGroup.groupName
    const selecao = v.objects?.general?.find((g) => g.properties.filter)?.properties.filter.filter
    if (selecao) { anotacoes(selecao, papeis.Values?.[0]?.tabela); saida.selecao = lerFiltro(selecao, v.query?.queryState?.Values?.projections?.[0]?.field) }
    return saida
  }

  // Filtros do painel de filtros no nível do relatório e da página valem para todos os visuais, segmentadores inclusive.
  function filtrosHerdados(config) {
    return (config?.filters || []).map((f) => { anotacoes(f.filter, campo(f.field)?.tabela); return lerFiltro(f.filter, f.field) }).filter(Boolean).map((f) => ({ ...f, herdado: true }))
  }
  const doRelatorio = filtrosHerdados(relatorio.filterConfig)

  const indice = ler('Report/definition/pages/pages.json')
  const paginas = (indice.pageOrder || abaixo('Report/definition/pages').filter((n) => !n.endsWith('.json'))).map((pid) => {
    const pasta = `Report/definition/pages/${pid}`
    const pg = ler(`${pasta}/page.json`)
    const estilo = Object.assign({}, ...[base, proprio].map((t) => valor(t.visualStyles?.page?.['*']?.background?.[0] || {})), ...(pg.objects?.background || []).map((b) => valor(b.properties)))
    const visuais = abaixo(`${pasta}/visuals`).map((n) => lerVisual(ler(`${pasta}/visuals/${n}/visual.json`)))
    const herdados = [...doRelatorio, ...filtrosHerdados(pg.filterConfig)], ruim = herdados.find((f) => f.impede)
    for (const v of visuais) if (v.filtros) { v.filtros.push(...herdados.filter((f) => !f.impede)); if (ruim && Object.keys(v.papeis).length) v.impedido ||= ruim.impede }
    return {
      id: pid, nome: pg.displayName, l: pg.width, a: pg.height, oculta: pg.visibility === 'HiddenInViewMode',
      fundo: { cor: estilo.color, transparencia: estilo.transparency || 0 },
      semInteracao: (pg.visualInteractions || []).filter((i) => i.type === 'NoFilter').map((i) => [i.source, i.target]),
      visuais,
    }
  })

  // A seleção de uma segmentação filtra os outros visuais: se ela não foi entendida, eles também ficam sem número.
  const ruins = paginas.flatMap((pg) => pg.visuais.filter((v) => v.selecao?.impede))
  for (const s of ruins) for (const pg of paginas) {
    const daqui = pg.visuais.filter((v) => v === s || (s.sincronia && v.sincronia === s.sincronia))
    for (const v of pg.visuais) if (daqui.some((x) => x !== v && !pg.semInteracao.some(([a, b]) => a === x.id && b === v.id)) && Object.keys(v.papeis || {}).length) v.impedido ||= s.selecao.impede
  }
  for (const s of ruins) { s.impedido ||= s.selecao.impede; delete s.selecao }

  // Seletor cuja tabela é um parâmetro de campo troca os campos dos visuais, em vez de filtrar linhas.
  for (const pg of paginas) for (const v of pg.visuais) {
    const c = v.papeis?.Values?.[0]
    if (/slicer/i.test(v.tipo) && c && opcoesParametro[c.tabela]) v.parametroDe = c.tabela
  }

  // ---------- indicadores (bookmarks) ----------
  const marcadores = {}, grupos = {}
  const pastaMarcadores = 'Report/definition/bookmarks'
  if (partes[`${pastaMarcadores}/bookmarks.json`]) {
    for (const n of abaixo(pastaMarcadores).filter((x) => x.endsWith('.bookmark.json'))) {
      const b = ler(`${pastaMarcadores}/${n}`)
      const op = b.options || {}
      const visivel = {}
      for (const s of Object.values(b.explorationState?.sections || {})) {
        for (const [k, g] of Object.entries(s.visualContainerGroups || {})) {
          visivel[k] = !g.isHidden
          const filhos = (o) => { for (const [kk, x] of Object.entries(o || {})) { visivel[kk] = !x.isHidden; filhos(x.children) } }
          filhos(g.children)
        }
        for (const [k, c] of Object.entries(s.visualContainers || {})) visivel[k] = c.singleVisual?.display?.mode !== 'hidden'
      }
      if (op.applyOnlyToTargetVisuals) for (const k of Object.keys(visivel)) if (!(op.targetVisualNames || []).includes(k)) delete visivel[k]
      marcadores[b.name] = { nome: b.displayName, pagina: op.suppressActiveSection ? null : b.explorationState?.activeSection || null, visivel }
    }
    for (const it of ler(`${pastaMarcadores}/bookmarks.json`).items) if (it.children) grupos[it.name] = it.children
  }

  // ---------- imagens e mapa ----------
  const imagens = {}, TIPOS = { png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' }
  const usadas = new Set(JSON.stringify(paginas).match(/"recurso":"[^"]+"/g)?.map((x) => x.slice(11, -1)))
  for (const n of abaixo(`${RECURSOS}RegisteredResources`)) {
    const tipo = TIPOS[n.split('.').pop().toLowerCase()]
    if (tipo && usadas.has(n)) imagens[n] = `data:${tipo};base64,${paraBase64(partes[`${RECURSOS}RegisteredResources/${n}`])}`
  }
  const mapas = abaixo(`${RECURSOS}SharedResources/Shapemaps`)
  const mapa = mapas.length ? ler(`${RECURSOS}SharedResources/Shapemaps/${mapas[0]}`) : null

  return {
    relatorio: {
      id, nome, paginaInicial: paginas.some((p) => p.id === indice.activePageName) ? indice.activePageName : paginas[0]?.id, paleta: paleta.slice(0, 40), textoSecundario: tema.foregroundNeutralSecondary, texto: tema.foreground,
      paginas, opcoesParametro, camposParametro, marcadores, grupos, imagens, mapa,
    },
    avisos: [...avisos],
  }
}

export function paraBase64(bytes) {
  let t = ''
  for (let i = 0; i < bytes.length; i += 32768) t += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(t)
}
