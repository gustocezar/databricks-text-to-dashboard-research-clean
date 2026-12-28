// Segunda janela do kit: desenha o original, a réplica e a versão em HTML, lê e fotografa a tela de cada um, compara e grava o parecer.
// Os números já vieram do modelo na janela principal. Aqui eles só são pedidos de novo quando algo diverge.
import { colunaResposta, compararConsultas, compararTextos, conferirLinhas, conferirPosicao, conferirSegmentacao, conferirTela, diferencaImagem, ehTabela, fimSoNaTela, lerAnalisador, lerCsv, lerResposta, LIMITES, parecer, res } from './motor.js'
import { montarHtml } from './pagina-html.js'
import { montarRelatorio } from './relatorio.js'
import lerTextos from './textos.js'

const $ = (id) => document.getElementById(id)
const palco = $('palco')
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (nome, corpo = {}) => {
  const r = await fetch(`../api/${nome}`, { method: 'POST', body: JSON.stringify(corpo) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok && !j.error) throw new Error(j.erro || `falha ${r.status}`)
  return j
}
const salvar = (arquivo, texto) => fetch(`../api/salvar?arquivo=${encodeURIComponent(arquivo)}`, { method: 'POST', body: texto })
const passo = (texto, fracao) => { $('passo').textContent = texto; if (fracao !== undefined) $('barra').value = fracao }
let avisoPendente = Promise.resolve()
const registrar = (texto) => { const li = document.createElement('li'); li.textContent = texto; $('registro').prepend(li); avisoPendente = avisoPendente.then(() => api('passo', { texto })).catch(() => {}) }
const dataCurta = (d) => new Date(Date.parse(`${d}T00:00:00Z`)).toISOString()
const diaSeguinte = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString()
setInterval(() => api('sinal', { janela: 'comparar' }).catch(() => {}), 15000)

// ---------- 1. relatório desenhado pelo Power BI ----------
/** A página como fica em cada cenário: o que está oculto muda conforme o botão. */
const vista = (pagina, c) => ({ ...pagina, visuais: pagina.visuais.map((v) => ({ ...v, oculto: c.ocultos.includes(v.id) })) })

const espera = (rel, evento, ms) => new Promise((ok, falha) => {
  const t = setTimeout(() => { rel.off(evento); falha(new Error('o Power BI demorou demais para desenhar')) }, ms)
  rel.off(evento)
  rel.on(evento, () => { clearTimeout(t); rel.off(evento); ok() })
})

async function abrirPowerBI(publicado, pagina) {
  const m = window['powerbi-client'].models
  window.powerbi.reset(palco)
  palco.style.width = `${pagina.l}px`; palco.style.height = `${pagina.a}px`
  const { token } = await api('acesso')
  const rel = window.powerbi.embed(palco, {
    type: 'report', id: publicado.id, embedUrl: publicado.embedUrl, accessToken: token, tokenType: m.TokenType.Aad, permissions: m.Permissions.Read, pageName: pagina.id,
    settings: {
      panes: { filters: { visible: false }, pageNavigation: { visible: false } }, layoutType: m.LayoutType.Custom, customLayout: { displayOption: m.DisplayOption.FitToPage },
      localeSettings: { language: 'pt-BR', formatLocale: 'pt-BR' }, persistentFiltersEnabled: false, personalBookmarksEnabled: false,
    },
  })
  let erro = null
  rel.on('error', (e) => { erro = e.detail?.detailedMessage || e.detail?.message || 'erro do Power BI' })
  await espera(rel, 'rendered', 120000).catch((e) => { throw new Error(erro || e.message) })
  return rel
}

async function fotografar(publicado, plano, rotulo, avisos, base) {
  const saida = {}
  if (!plano.paginas.length) return saida
  let rel = null
  // Primeiro tudo como foi salvo, depois o período de teste e, por fim, o que só aparece com botões.
  const fila = ['salvo', 'periodo', 'botao'].flatMap((grupo) => plano.paginas.flatMap((p) => p.cenarios.filter((c) => c.id.startsWith(grupo)).map((c) => [vista(p, c), c])))
  for (const [pagina, c] of fila) {
    const cenario = c.id
    passo(`${plano.nome}: lendo ${rotulo === 'original' ? 'o original' : 'a réplica'} no Power BI, página ${pagina.nome}`, base)
    try {
      await api('tela', { l: pagina.l, a: pagina.a + 60 })
      // Cada botão parte do relatório recém-aberto, para um não somar com o outro.
      if (!rel || c.marcador) rel = await abrirPowerBI(publicado, pagina)
      const { token } = await api('acesso')
      await rel.setAccessToken(token)
      palco.style.width = `${pagina.l}px`; palco.style.height = `${pagina.a}px`
      const alvo = (await rel.getPages()).find((p) => p.name === pagina.id)
      if (!alvo) { saida[`${pagina.id}|${cenario}`] = { erro: 'a página não existe no relatório publicado' }; continue }
      if (!alvo.isActive) { const pronto = espera(rel, 'rendered', 120000); await alvo.setActive(); await pronto }
      if (c.marcador) { const pronto = espera(rel, 'rendered', 30000); await rel.bookmarksManager.apply(c.marcador); await pronto.catch(() => {}) }
      const visuais = await alvo.getVisuals()
      if (cenario === 'periodo') for (const s of pagina.segmentacoes.filter((x) => x.teste)) {
        const v = visuais.find((x) => x.name === s.id)
        if (!v) throw new Error('a segmentação de período não foi encontrada')
        const pronto = espera(rel, 'rendered', 120000)
        await v.setSlicerState({ filters: [{ $schema: 'http://powerbi.com/product/schema#advanced', target: { table: s.tabela, column: s.campo }, filterType: 0, logicalOperator: 'And', conditions: [{ operator: 'GreaterThanOrEqual', value: dataCurta(s.teste.de) }, { operator: 'LessThan', value: diaSeguinte(s.teste.ate) }] }] })
        // Se o período já era esse, o Power BI não redesenha.
        await Promise.race([pronto.catch(() => {}), pausa(20000)])
      }
      await pausa(1500)
      const estado = { visuais: {}, segmentacoes: {}, exportacoes: {} }
      for (const v of visuais) estado.visuais[v.name] = { x: v.layout.x, y: v.layout.y, l: v.layout.width, a: v.layout.height, tipo: v.type, titulo: v.title, oculto: v.layout.displayState?.mode === 1 }
      for (const s of pagina.segmentacoes) estado.segmentacoes[s.id] = await visuais.find((x) => x.name === s.id)?.getSlicerState().catch(() => null)
      const arquivo = `${plano.id}/foto-${plano.paginas.findIndex((p) => p.id === pagina.id) + 1}-${cenario}-${rotulo}.png`
      const foto = await api('foto', { x: 0, y: 0, l: pagina.l, a: pagina.a, arquivo })
      if (foto.ok) estado.foto = arquivo
      const lido = await api('textos', { origem: new URL(publicado.embedUrl).origin })
      if (lido.textos) estado.textos = lido.textos; else estado.semTexto = lido.erro
      if (rotulo === 'original') for (const p of pagina.visuais.filter((x) => x.conferencias?.[c.dados]?.a.medidas.length && !x.oculto && (!c.novos || c.novos.includes(x.id)))) {
        const v = visuais.find((x) => x.name === p.id)
        if (!v) continue
        // Pedidos em paralelo não são aceitos pelo Power BI.
        estado.exportacoes[p.id] = await v.exportData(window['powerbi-client'].models.ExportDataType.Summarized).then((r) => ({ csv: r.data }), (e) => ({ erro: e?.detailedMessage || e?.message || 'o Power BI não exporta este visual' }))
      }
      saida[`${pagina.id}|${cenario}`] = estado
    } catch (e) {
      saida[`${pagina.id}|${cenario}`] = { erro: e.message }
      avisos.push(`${pagina.nome}: ${e.message}`)
      if (!rel) break
    }
  }
  window.powerbi.reset(palco)
  return saida
}

// ---------- 2. versão em HTML ----------
async function fotografarHtml(plano, respostas, avisos, base) {
  const saida = {}
  const [modelo, original] = await Promise.all([fetch('relatorio-modelo.html').then((r) => r.text()), fetch(`../resultados/${plano.id}/relatorio.json`).then((r) => r.text())])
  const extras = Object.fromEntries(Object.entries(respostas.brutas).filter(([k]) => /^(modelo|ordem):/.test(k) && lerResposta(respostas.brutas[k]).linhas))
  for (const pagina of plano.paginas) for (const c of pagina.cenarios) {
    const cenario = c.id
    passo(`${plano.nome}: lendo a versão HTML, página ${pagina.nome}`, base)
    let url = null
    try {
      const rel = JSON.parse(original)
      rel.paginaInicial = pagina.id
      if (c.selecoes) rel.selecoes = c.selecoes
      if (c.marcador) for (const v of rel.paginas.find((p) => p.id === pagina.id).visuais) if (v.id in c.visivel) v.oculto = !c.visivel[v.id]
      const html = montarHtml(modelo, rel, { ...Object.fromEntries(pagina.html[c.dados].map((id) => [id, respostas.brutas[id]])), ...extras })
      url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
      await api('tela', { l: pagina.l, a: pagina.a + 200 })
      palco.style.width = `${pagina.l}px`; palco.style.height = `${pagina.a + 120}px`
      const quadro = document.createElement('iframe')
      quadro.width = pagina.l; quadro.height = pagina.a + 120
      const pronto = new Promise((ok) => { quadro.onload = ok })
      quadro.src = url
      palco.replaceChildren(quadro)
      await pronto
      const doc = quadro.contentDocument
      for (let i = 0; i < 40 && !doc.querySelector('.pagina'); i++) await pausa(150)
      const area = doc.querySelector('.pagina')
      if (!area) throw new Error('a versão HTML não abriu')
      await doc.fonts.ready
      await pausa(1800)
      const o = area.getBoundingClientRect(), escala = o.width / pagina.l
      const estado = { visuais: {}, estados: {}, escala }
      for (const el of doc.querySelectorAll('[data-visual]')) {
        const r = el.getBoundingClientRect()
        estado.visuais[el.dataset.visual] = { x: (r.left - o.left) / escala, y: (r.top - o.top) / escala, l: r.width / escala, a: r.height / escala }
        if (el.dataset.estado) estado.estados[el.dataset.visual] = el.dataset.estado
      }
      estado.textos = lerTextos(doc).map((t) => ({ ...t, x: (t.x - o.left) / escala, y: (t.y - o.top) / escala, l: t.l / escala, a: t.a / escala }))
      const arquivo = `${plano.id}/foto-${plano.paginas.findIndex((p) => p.id === pagina.id) + 1}-${cenario}-html.png`
      const foto = await api('foto', { x: o.left, y: o.top, l: o.width, a: o.height, arquivo })
      if (foto.ok) estado.foto = arquivo
      saida[`${pagina.id}|${cenario}`] = estado
    } catch (e) {
      saida[`${pagina.id}|${cenario}`] = { erro: e.message }
      avisos.push(`${pagina.nome} (HTML): ${e.message}`)
    } finally { if (url) URL.revokeObjectURL(url) }
  }
  palco.replaceChildren()
  palco.style.height = '0'
  return saida
}

// ---------- 3. comparação ----------
/** Cada texto pertence ao visual de cima no ponto em que ele aparece. */
function repartir(pagina, textos) {
  if (!textos) return null
  const por = Object.fromEntries(pagina.visuais.map((v) => [v.id, []]))
  const camadas = pagina.visuais.filter((v) => !v.oculto && !['shape', 'image'].includes(v.tipo)).toReversed()
  for (const t of textos) {
    const x = t.x + t.l / 2, y = t.y + t.a / 2
    const dono = camadas.find((v) => x >= v.x && x <= v.x + v.l && y >= v.y && y <= v.y + v.a)
    if (dono) por[dono.id].push(t)
  }
  return por
}

async function pontos(arquivo, l, a, fator) {
  const img = new Image()
  img.src = `../resultados/${arquivo}`
  await img.decode()
  const tela = new OffscreenCanvas(Math.round(l / fator), Math.round(a / fator)), c = tela.getContext('2d', { willReadFrequently: true })
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, 0, 0, tela.width, tela.height)
  return c.getImageData(0, 0, tela.width, tela.height)
}

/** Compara as duas fotos ponto a ponto e atribui cada ponto ao visual que está por cima. */
async function compararFotos(pagina, foto1, foto2, { fator, limiar, limite }, arquivoDif, nome) {
  const p = await pontos(foto1, pagina.l, pagina.a, fator), q = await pontos(foto2, pagina.l, pagina.a, fator)
  const { marcas } = diferencaImagem(p.data, q.data, limiar)
  const dono = new Int32Array(p.width * p.height).fill(-1)
  pagina.visuais.forEach((v, i) => {
    if (v.oculto) return
    const x0 = Math.max(0, Math.round(v.x / fator)), x1 = Math.min(p.width, Math.round((v.x + v.l) / fator)), y1 = Math.min(p.height, Math.round((v.y + v.a) / fator))
    for (let y = Math.max(0, Math.round(v.y / fator)); y < y1; y++) if (x1 > x0) dono.fill(i, y * p.width + x0, y * p.width + x1)
  })
  const total = new Map(), dif = new Map()
  let fora = 0
  dono.forEach((i, k) => { total.set(i, (total.get(i) || 0) + 1); if (marcas[k]) { dif.set(i, (dif.get(i) || 0) + 1); fora++ } })
  // Imagem de apoio: o original esmaecido com as diferenças em vermelho.
  const tela = new OffscreenCanvas(p.width, p.height), c = tela.getContext('2d')
  for (let k = 0; k < marcas.length; k++) for (let j = 0; j < 3; j++) p.data[k * 4 + j] = marcas[k] ? [214, 40, 40][j] : 200 + p.data[k * 4 + j] * 0.21
  c.putImageData(p, 0, 0)
  const tamanho = { l: p.width, a: p.height }
  const bitmap = document.createElement('canvas')
  bitmap.width = tamanho.l; bitmap.height = tamanho.a
  bitmap.getContext('2d').drawImage(tela, 0, 0)
  await api('tela', { l: Math.max(tamanho.l, 800), a: tamanho.a + 60 })
  palco.style.width = `${tamanho.l}px`; palco.style.height = `${tamanho.a}px`
  bitmap.style.display = 'block'
  palco.replaceChildren(bitmap)
  await pausa(150)
  await api('foto', { x: 0, y: 0, ...tamanho, arquivo: arquivoDif }).catch(() => {})
  palco.replaceChildren(); palco.style.height = '0'
  return {
    fracao: fora / marcas.length,
    visuais: Object.fromEntries(pagina.visuais.map((v, i) => {
      if (v.oculto) return [v.id, res('na', 'oculto ao abrir')]
      if (!total.get(i)) return [v.id, res('na', 'coberto por outro visual')]
      const f = (dif.get(i) || 0) / total.get(i), pc = `${(100 * f).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% dos pontos diferentes de ${nome}`
      return [v.id, res(f <= limite ? 'ok' : 'diverge', pc)]
    })),
  }
}

/** A última data do campo de um filtro de período, para saber se o fim mostrado na tela é só o limite dos dados. */
async function maiorData(plano, s) {
  const campo = `'${s.tabela.replaceAll("'", "''")}'[${s.campo.replaceAll(']', ']]')}]`
  const r = lerResposta(await api('consulta', { area: plano.area, modelo: plano.modelo, dax: `EVALUATE ROW("v", MAX(${campo}))` }).catch((e) => ({ error: { message: e.message } })))
  const v = r.linhas?.[0]?.['[v]']
  return typeof v === 'string' ? v.slice(0, 10) : null
}

async function comparar(plano, respostas, original, replica, html, analisador, avisos) {
  const itens = [], paginas = []
  const comBotao = new Set(plano.paginas.flatMap((p) => p.cenarios.flatMap((c) => (c.novos || []).map((id) => `${p.id}/${id}`))))
  for (const inteira of plano.paginas) for (const c of inteira.cenarios) {
    const pagina = vista(inteira, c), cenario = c.id
    passo(`${plano.nome}: comparando a página ${pagina.nome}`)
    const chave = `${pagina.id}|${cenario}`, o = original?.[chave], r = replica?.[chave], h = html[chave]
    const textos = { o: repartir(pagina, o?.textos), r: repartir(pagina, r?.textos), h: repartir(pagina, h?.textos) }
    const dif = (n) => `${plano.id}/foto-${plano.paginas.findIndex((p) => p.id === pagina.id) + 1}-${cenario}-diferenca-${n}.png`
    const semFoto = (motivo) => ({ fracao: null, visuais: Object.fromEntries(pagina.visuais.map((v) => [v.id, v.oculto ? res('na', 'oculto ao abrir') : res('falta', motivo)])) })
    const porque = o?.erro || 'sem a foto do original'
    const imgHtml = o?.foto && h?.foto ? await compararFotos(pagina, o.foto, h.foto, { fator: 2, limiar: 48, limite: LIMITES.imagemHtml }, dif('html'), 'HTML') : semFoto(porque)
    const imgReplica = o?.foto && r?.foto ? await compararFotos(pagina, o.foto, r.foto, { fator: 1, limiar: 24, limite: LIMITES.imagemReplica }, dif('replica'), 'réplica') : replica ? semFoto(r?.erro || (o?.foto ? 'sem a foto da réplica' : porque)) : null
    paginas.push({ id: pagina.id, nome: pagina.nome, cenario, botao: c.nome, original: o?.foto, replica: r?.foto, html: h?.foto, difHtml: imgHtml.fracao === null ? null : dif('html'), difReplica: imgReplica && imgReplica.fracao !== null ? dif('replica') : null, fracaoHtml: imgHtml.fracao, fracaoReplica: imgReplica?.fracao, erro: o?.erro || h?.erro })
    const extras = o?.visuais ? Object.entries(o.visuais).filter(([id, v]) => v.tipo !== 'group' && !pagina.visuais.some((x) => x.id === id)).map(([, v]) => v.titulo || v.tipo) : []
    if (extras.length) avisos.push(`${pagina.nome}: o original publicado tem visual que não está no PBIX enviado (${extras.join('; ')}). O arquivo pode ser de outra versão.`)
    // Cada visual entra uma vez por situação: os ocultos só na tela do botão que os mostra.
    const entram = pagina.visuais.filter((v) => c.novos ? c.novos.includes(v.id) : !v.oculto || (cenario === 'salvo' && !comBotao.has(`${pagina.id}/${v.id}`)))
    const ultimoDia = {}
    for (const s of pagina.segmentacoes) if (fimSoNaTela(s, o?.segmentacoes?.[s.id])) ultimoDia[s.id] = await maiorData(plano, s)
    for (const v of entram) {
      const c = v.conferencias?.[inteira.cenarios.find((x) => x.id === cenario).dados], caminhos = {}, seg = pagina.segmentacoes.find((s) => s.id === v.id)
      if (c) {
        caminhos.consultas = v.impedido ? res('falta', `o segundo leitor não montou a consulta: ${v.impedido}`) : compararConsultas(c, respostas.lidas, plano.parametros)
        if (!v.oculto) {
          caminhos.tela = o?.erro ? res('falta', o.erro) : conferirTela(v.tipo, textos.o?.[v.id], c, respostas.lidas)
          const x = o?.exportacoes?.[v.id]
          caminhos.exportacao = x?.csv ? ((l) => conferirLinhas(l[0] || [], l.slice(1), c, respostas.lidas, 'dados exportados'))(lerCsv(x.csv)) : res('falta', x?.erro || o?.erro || 'sem exportação')
        }
        if (cenario !== 'periodo' && analisador) caminhos.analisador = analisador[v.id] || res('falta', 'visual sem consulta gravada')
        if (!v.oculto) {
          const semDados = h?.estados?.[v.id] && !['ok', 'vazio', 'nenhuma'].includes(h.estados[v.id])
          caminhos.textos = semDados ? res('falta', `HTML: ${h.estados[v.id]}`) : compararTextos(v.tipo, textos.o?.[v.id], textos.h?.[v.id], c, respostas.lidas, 'HTML')
          if (r) caminhos.textosReplica = compararTextos(v.tipo, textos.o?.[v.id], textos.r?.[v.id], c, respostas.lidas, 'réplica')
        }
      }
      // Tem números, mas um dos leitores não soube perguntar por eles: posição e imagem iguais não bastam para aprovar.
      if (!c && v.pendente) caminhos.consultas = res('falta', `o primeiro leitor não montou a consulta: ${v.pendente}`)
      if (seg && cenario !== 'periodo') caminhos.filtro = conferirSegmentacao(seg, o?.segmentacoes?.[v.id], ultimoDia[v.id])
      if (seg && cenario === 'periodo' && seg.teste) caminhos.filtro = conferirSegmentacao({ ...seg, salvo: seg.teste }, o?.segmentacoes?.[v.id])
      if (o && !o.erro) {
        const p = o.visuais[v.id]
        const absoluta = conferirPosicao(v, p, LIMITES.posicao, 'publicado')
        // Dentro de um grupo, a posição pode vir contada a partir do grupo.
        caminhos.posicao = absoluta.estado === 'diverge' && v.relativo && p && conferirPosicao({ ...v, ...v.relativo }, p, LIMITES.posicao, 'publicado').estado === 'ok' ? res('ok', 'mesma posição no grupo') : absoluta
      } else caminhos.posicao = res('falta', porque)
      caminhos.posicaoHtml = h?.erro ? res('falta', h.erro) : conferirPosicao(v, h.visuais[v.id], LIMITES.posicao, 'HTML')
      // Sem os números, a foto do HTML não representa o visual.
      const estadoHtml = h?.estados?.[v.id]
      caminhos.imagem = !v.oculto && estadoHtml && !['ok', 'vazio', 'nenhuma'].includes(estadoHtml) ? res('falta', 'o HTML ficou sem os dados deste visual') : imgHtml.visuais[v.id]
      if (imgReplica) caminhos.imagemReplica = imgReplica.visuais[v.id]
      itens.push({ pagina: pagina.nome, paginaId: pagina.id, cenario, id: v.id, titulo: v.titulo, tipo: v.tipo, oculto: v.oculto, comNumeros: Boolean(c || v.pendente), filtros: v.filtros, consultas: c && [c.a.id, ...c.b.map((x) => x.id)],
        // Para a prova por visual: como ler cada nível da matriz e o total da tabela, com as medidas na ordem do primeiro leitor.
        niveis: c && ehTabela(v.tipo) ? c.b.map((x) => ({ id: x.id, chaves: x.chaves.map(colunaResposta), medidas: c.a.medidas.map((m) => { const y = x.medidas.find((z) => z.expr === m.expr); return y ? `[${y.nome}]` : null }) })) : undefined, caminhos })
    }
  }
  return { itens, paginas }
}

/** Uma divergência de valor só vale se o modelo continua respondendo igual: ele pode ter sido atualizado no meio. */
async function reconferir(plano, itens, respostas) {
  const suspeitos = itens.filter((i) => ['consultas', 'tela', 'exportacao', 'analisador'].some((k) => i.caminhos[k]?.estado === 'diverge'))
  const mudou = new Map()
  for (const i of suspeitos.slice(0, 60)) for (const id of i.consultas) {
    if (mudou.has(id)) continue
    const nova = lerResposta(await api('consulta', { area: plano.area, modelo: plano.modelo, dax: plano.consultas[id] }).catch((e) => ({ error: { message: e.message } })))
    const ordenar = (r) => JSON.stringify((r.linhas || []).map((l) => JSON.stringify(l)).sort())
    mudou.set(id, !nova.erro && ordenar(nova) !== ordenar(respostas.lidas[id] || {}))
  }
  let n = 0
  for (const i of suspeitos) if (i.consultas.some((id) => mudou.get(id))) {
    n++
    for (const k of ['consultas', 'tela', 'exportacao', 'analisador']) if (i.caminhos[k]?.estado === 'diverge') i.caminhos[k] = res('falta', 'o modelo mudou durante a conferência; rode de novo', i.caminhos[k].detalhes)
  }
  return n
}

async function lerProvas(plano, respostas, provas) {
  const saida = {}
  const porVisual = new Map(provas.flatMap((p) => [...lerAnalisador(p)]))
  for (const pagina of plano.paginas) for (const v of pagina.visuais) {
    const consultas = porVisual.get(v.id), c = v.conferencias?.salvo
    if (!consultas || !c) continue
    // A API aceita um resultado por consulta; visuais com mais de um ficam sem este caminho.
    if (consultas.length > 1 || (consultas[0].match(/^\s*EVALUATE\b/gm) || []).length !== 1) { saida[v.id] = res('falta', 'o Power BI usou mais de um resultado neste visual'); continue }
    passo(`${plano.nome}: executando as consultas gravadas no Desktop`)
    const r = lerResposta(await api('consulta', { area: plano.area, modelo: plano.modelo, dax: consultas[0] }).catch((e) => ({ error: { message: e.message } })))
    if (r.erro) { saida[v.id] = res('falta', `o modelo recusou a consulta gravada: ${r.erro}`); continue }
    const cab = Object.keys(r.linhas[0] || {})
    saida[v.id] = conferirLinhas(cab, r.linhas.map((l) => cab.map((k) => l[k])), c, respostas.lidas, 'consulta do Desktop')
  }
  return saida
}

// ---------- execução ----------
async function homologar({ id, original: publicado, replica: outra, analisador: provas, periodo }, fracao) {
  const ler = async (nome) => (await fetch(`../resultados/${id}/${nome}`)).json()
  const plano = await ler('plano-visual.json'), brutas = await ler('valores-visual.json')
  if (!periodo) for (const p of plano.paginas) p.cenarios = p.cenarios.filter((c) => c.id !== 'periodo')
  const inicio = new Date(), avisos = [...plano.avisos], respostas = { brutas, lidas: Object.fromEntries(Object.entries(brutas).map(([k, r]) => [k, lerResposta(r)])) }
  registrar(`${plano.nome}: comparando a tela do original com ${outra ? 'a réplica e ' : ''}o HTML`)
  const original = await fotografar(publicado, plano, 'original', avisos, fracao(0))
  const replica = outra ? await fotografar(outra, plano, 'replica', avisos, fracao(0.35)) : null
  if (!outra) avisos.push('Réplica do Power BI: nenhuma publicada foi escolhida. Ela foi conferida só pela definição do arquivo.')
  const html = await fotografarHtml(plano, respostas, avisos, fracao(0.65))
  const analisador = provas ? await lerProvas(plano, respostas, [provas]).catch((e) => { avisos.push(`Analisador de Desempenho: ${e.message}`); return null }) : null
  const { itens, paginas } = await comparar(plano, respostas, original, replica, html, analisador, avisos)
  const n = await reconferir(plano, itens, respostas)
  if (n) avisos.push(`${n} visual(is) mudaram de valor durante a conferência porque o modelo foi atualizado. Rode de novo.`)
  for (const i of itens) i.parecer = parecer(i.caminhos, i.comNumeros, i.oculto)
  const conta = (e) => itens.filter((i) => i.parecer.estado === e).length
  registrar(`${plano.nome}: ${conta('ok')} aprovados, ${conta('diverge')} com divergência, ${conta('falta')} não conferidos`)
  const resultado = { id, nome: plano.nome, inicio: inicio.toISOString(), fim: new Date().toISOString(), publicado: { id: publicado.id, nome: publicado.name }, impressao: plano.impressao, replicaDefinicao: plano.replica, avisos, paginas, itens }
  await salvar(`${id}/comparacao-visual.json`, `${JSON.stringify({ kind: 'PowerBIVisualEvidence', version: 1, ...resultado }, null, 1)}\n`)
  await salvar(`${id}/comparacao-visual.html`, montarRelatorio(resultado))
  return { id, ok: conta('ok'), diverge: conta('diverge'), falta: conta('falta') }
}

async function executar() {
  document.documentElement.classList.add('foto')
  const { trabalhos } = await api('comparar/trabalhos'), resumos = []
  for (const [i, t] of trabalhos.entries()) {
    try { resumos.push(await homologar(t, (f) => (i + f) / trabalhos.length)) } catch (e) { registrar(`${t.id}: a comparação da tela parou. ${e.message}`); resumos.push({ id: t.id, erro: e.message }) }
  }
  passo('Pronto. Esta janela vai fechar.', 1)
  await avisoPendente
  await api('comparar/fim', { resumos })
}
executar().catch(async (e) => { passo(`A comparação parou: ${e.message}`); await api('comparar/fim', { resumos: [], falha: e.message }).catch(() => {}) })
