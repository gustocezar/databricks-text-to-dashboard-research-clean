// Fica no lugar da biblioteca oficial da Microsoft nos testes, com a mesma forma de uso. O testar.mjs põe em ERRO o erro plantado.
(() => {
  const models = { TokenType: { Aad: 0 }, Permissions: { Read: 0 }, LayoutType: { Custom: 1 }, DisplayOption: { FitToPage: 0 }, ExportDataType: { Summarized: 0 } }
  window['powerbi-client'] = { models }
  const ERRO = '__ERRO__'
  window.powerbi = {
    reset(el) { el.replaceChildren() },
    embed(el, cfg) {
      if (ERRO === 'fechada') { window.close(); return }
      const ouvintes = {}, origem = new URL(cfg.embedUrl).origin
      let plano, atual = cfg.pageName, cenario = {}, quadro
      const emitir = (n) => ouvintes[n]?.({})
      const desenhar = async () => {
        plano ||= await (await fetch('../resultados/loja/plano-visual.json')).json()
        quadro = document.createElement('iframe')
        const p = pagina(atual)
        quadro.width = p.l; quadro.height = p.a
        quadro.src = `${cfg.embedUrl}&pagina=${atual}&cenario=${cenario[atual] || 'salvo'}`
        el.replaceChildren(quadro)
      }
      const pagina = (id) => plano.paginas.find((p) => p.id === id)
      window.onmessage = (e) => { if (e.origin === origem && e.data === 'desenhado') emitir('rendered') }
      desenhar()
      const estados = {}
      return {
        on: (n, f) => { ouvintes[n] = f }, off: (n) => { delete ouvintes[n] }, setAccessToken: async () => {},
        bookmarksManager: { apply: async (nome) => { cenario[atual] = pagina(atual).cenarios.find((c) => c.marcador === nome).id; await desenhar() } },
        getPages: async () => plano.paginas.map((p) => ({
          name: p.id, isActive: p.id === atual, setActive: async () => { atual = p.id; await desenhar() },
          getVisuals: async () => p.visuais.map((v) => ({
            name: v.id, title: v.titulo, type: v.tipo, layout: { x: v.x + (ERRO === 'posicao' && v.id === 'canais' ? 30 : 0), y: v.y, width: v.l, height: v.a, displayState: { mode: v.oculto ? 1 : 0 } },
            getSlicerState: async () => {
              const s = p.segmentacoes.find((x) => x.id === v.id)
              if (estados[p.id + v.id]) return estados[p.id + v.id]
              if (!s?.salvo) return { filters: [] }
              const ate = ERRO === 'filtro' && p.id === 'visaoGeral' ? '2026-12-01T00:00:00.000Z' : new Date(Date.parse(s.salvo.ate) + 864e5).toISOString()
              return { filters: [{ conditions: [{ operator: 'GreaterThanOrEqual', value: `${s.salvo.de}T00:00:00.000Z` }, { operator: 'LessThan', value: ate }] }] }
            },
            setSlicerState: async (e) => { estados[p.id + v.id] = e; cenario[p.id] = 'periodo'; await desenhar() },
            exportData: async () => {
              if (v.tipo === 'donutChart') throw { message: 'exportação não permitida' }
              const c = v.conferencias[p.cenarios.find((c) => c.id === (cenario[p.id] || 'salvo')).dados].a
              const r = await (await fetch(`${origem}/simular`, { method: 'POST', body: plano.consultas[c.id] })).json()
              const linhas = r.results[0].tables[0].rows, cab = Object.keys(linhas[0])
              if (ERRO === 'exportacao' && v.id === 'categorias') linhas[1]['[v1]'] += 50
              return { data: [cab.map((k) => k.replace(/^.*\[|\]$/g, '')), ...linhas.map((l) => cab.map((k) => typeof l[k] === 'number' ? (v.id === 'lojas' ? `"${l[k].toLocaleString('pt-BR', { maximumFractionDigits: 2 })}"` : l[k]) : l[k]))].map((l) => l.join(',')).join('\r\n') }
            },
          })),
        })),
      }
    },
  }
})()
