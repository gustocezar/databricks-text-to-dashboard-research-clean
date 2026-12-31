// Monta o plano de conferência de um relatório: o que perguntar ao modelo e o que comparar em cada página, situação e visual.
// As consultas saem de dois leitores independentes do PBIX: o do projeto (a) e o da versão em HTML (b).
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { comparePowerBILayouts, loadPowerBISource, planPowerBIChecks } from '@app/server/powerbi-homologation'
import { buildPowerBIProject, zipPowerBIProject } from '@app/server/powerbi-project'
import { canonico } from './dax-canonico.js'
import { chaveSelecao, colunasOrdenaveis, consultaParametro, consultaVisual, CONSULTAS_MODELO, ehPeriodo, ehSegmentacao, idConsulta, selecoesIniciais, temTotal } from './react/dax.js'

type Json = Record<string, any>
type Arquivos = Record<string, Uint8Array>
const LIMITE = 1024 ** 3

const mais = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const fimDoMes = (dia: string) => new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7), 0)).toISOString().slice(0, 10)
const dataDax = (dia: string) => `DATE(${dia.split('-').map(Number).join(', ')})`
const resumo = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** O período de teste é o primeiro mês do período salvo; se ele já for curto, não há segunda situação. */
function periodoDeTeste(s?: { de?: string; ate?: string }) {
  if (!s?.de) return null
  const ate = fimDoMes(s.de)
  return !s.ate || s.ate > ate ? { de: s.de, ate } : null
}

/** Visuais que só aparecem ao clicar em um botão: escolhe os poucos indicadores que, juntos, mostram todos os que dá. */
function comBotao(rel: Json, pagina: Json, visuais: Json[]) {
  const porId = new Map<string, Json>(pagina.visuais.map((v: Json) => [v.id, v]))
  const aparece = (marcador: Json, id: string) => {
    for (let v = porId.get(id); v; v = v.pai && porId.get(v.pai)) if (v.id in marcador.visivel ? !marcador.visivel[v.id] : v.oculto) return false
    return true
  }
  const candidatos = Object.entries(rel.marcadores as Record<string, Json>).filter(([, m]) => !m.pagina || m.pagina === pagina.id)
  const faltam = new Set<string>(visuais.filter((v) => v.oculto).map((v) => v.id))
  const saida: Json[] = []
  while (faltam.size) {
    const [melhor] = candidatos.map(([id, m]) => ({ id, m, novos: [...faltam].filter((x) => aparece(m, x)) })).sort((a, b) => b.novos.length - a.novos.length)
    if (!melhor?.novos.length) break
    melhor.novos.forEach((x) => faltam.delete(x))
    saida.push({ id: `botao${saida.length + 1}`, dados: 'salvo', marcador: melhor.id, nome: melhor.m.nome, visivel: melhor.m.visivel, novos: melhor.novos, ocultos: visuais.filter((v) => !aparece(melhor.m, v.id)).map((v) => v.id) })
  }
  return saida
}

/** Na matriz, cada nível de linha e de coluna é uma consulta; na tabela, a linha de Total. `abertos`: só o que a tela mostra ao abrir. */
function niveis(v: Json, abertos = false): [number | null, number][] {
  if (v.tipo !== 'pivotTable') return temTotal(v) ? [[null, 1], [0, 0]] : [[null, 1]]
  const ate = (campos: unknown[] | undefined) => Array.from({ length: Math.min(campos?.length ?? 0, abertos ? 1 : 99) + 1 }, (_, i) => i)
  return ate(v.papeis?.Rows).flatMap((l) => ate(v.papeis?.Columns).map((c): [number, number] => [l, c]))
}

export function montarPlano(rel: Json, dados: Uint8Array, arquivo: string): Json {
  const original = loadPowerBISource(dados, arquivo, LIMITE), plano = planPowerBIChecks(original)
  const consultas: Record<string, string> = {}
  const guardar = (dax: string) => { const id = idConsulta(dax); consultas[id] = dax; return id }
  const inicial: Json = selecoesIniciais(rel)

  const paginas = rel.paginas.map((pagina: Json) => {
    const porId = new Map<string, Json>(pagina.visuais.map((v: Json) => [v.id, v]))
    const lugar = (v: Json): { x: number; y: number; oculto: boolean } => {
      const pai = v.pai && porId.get(v.pai), p = pai ? lugar(pai) : { x: 0, y: 0, oculto: false }
      return { x: p.x + v.x, y: p.y + v.y, oculto: p.oculto || Boolean(v.oculto) }
    }
    const segmentacoes: Json[] = pagina.visuais.filter((v: Json) => ehSegmentacao(v) && !v.parametroDe && !v.impedido)
    const teste: Json = {}, trocas: [string, string][] = []
    for (const s of segmentacoes.filter(ehPeriodo)) {
      const novo = periodoDeTeste(inicial[chaveSelecao(s)])
      const salvo = (original.spec.filterContext ?? []).find((f) => f.scope === 'slicer' && f.page === pagina.id && f.visual === s.id)
      if (!novo || !salvo?.dax?.length) continue
      teste[chaveSelecao(s)] = novo
      const c = s.papeis.Values[0], coluna = `'${c.tabela.replaceAll("'", "''")}'[${c.campo.replaceAll(']', ']]')}]`
      for (const d of salvo.dax) trocas.push([d, `FILTER(KEEPFILTERS(VALUES(${coluna})), (${coluna} >= ${dataDax(novo.de)} && ${coluna} < ${dataDax(mais(novo.ate, 1))}))`])
    }
    const cenarios: { id: string; selecoes: Json; trocas: [string, string][] }[] = [{ id: 'salvo', selecoes: inicial, trocas: [] }]
    if (trocas.length) cenarios.push({ id: 'periodo', selecoes: { ...inicial, ...teste }, trocas })

    // Na ordem em que são pintados: quem vem depois fica por cima.
    const pintura = (pai: string | null): Json[] => pagina.visuais.filter((v: Json) => (v.pai || null) === pai).sort((a: Json, b: Json) => a.z - b.z).flatMap((v: Json) => v.tipo === 'grupo' ? pintura(v.id) : [v])
    const visuais = pintura(null).map((v) => {
      const chave = `${pagina.id}/${v.id}`
      const check = plano.checks.find((c) => c.id === chave), pendente = plano.pending.find((c) => c.id === chave)
      const titulo = v.definidos?.title?.text?.campo?.campo || v.definidos?.title?.text || (check || pendente)?.title.split(' › ').pop() || ''
      const base = { id: v.id, tipo: v.tipo, titulo: typeof titulo === 'string' ? titulo : '', ...lugar(v), l: v.l, a: v.a, relativo: v.pai ? { x: v.x, y: v.y } : undefined, pendente: pendente?.reason, impedido: v.impedido }
      if (!check) return base
      const conferencias: Json = {}
      for (const cenario of cenarios) {
        let dax = check.dax
        for (const [de, para] of cenario.trocas) dax = dax.replaceAll(de, () => para)
        const a = canonico(dax)!, b = new Map<string, Json>()
        for (const [nivel, colunas] of niveis(v)) {
          const c = consultaVisual(rel, pagina, v, cenario.selecoes, nivel, colunas)
          if (!c) continue
          const k = canonico(c.dax)!
          b.set(guardar(c.dax), { chaves: k.chaves, medidas: k.medidas, filtros: k.filtros, avisos: k.avisos })
        }
        conferencias[cenario.id] = { a: { id: guardar(dax), chaves: check.keys, chavesDax: a.chaves, medidas: a.medidas, nomes: check.values, filtros: a.filtros }, b: [...b].map(([id, x]) => ({ id, ...x })) }
      }
      return { ...base, filtros: check.filters, conferencias }
    })

    // Tudo o que a versão em HTML pede ao abrir a página, inclusive as opções dos filtros.
    const html: Record<string, string[]> = {}
    for (const cenario of cenarios) {
      const ids = new Set<string>()
      for (const v of pagina.visuais) {
        if (ehSegmentacao(v) && v.parametroDe) { const dax = consultaParametro(rel, v); if (dax) ids.add(guardar(dax)); continue }
        for (const [nivel, colunas] of niveis(v, true)) { const c = consultaVisual(rel, pagina, v, cenario.selecoes, nivel, colunas); if (c) ids.add(guardar(c.dax)) }
      }
      html[cenario.id] = [...ids]
    }
    return {
      id: pagina.id, nome: pagina.nome, l: pagina.l, a: pagina.a, oculta: Boolean(pagina.oculta), visuais, html,
      cenarios: [...cenarios.map((c) => ({ id: c.id, dados: c.id, selecoes: c.id === 'salvo' ? undefined : c.selecoes, ocultos: visuais.filter((v) => v.oculto).map((v) => v.id) })), ...comBotao(rel, pagina, visuais)],
      segmentacoes: segmentacoes.map((s) => { const c = s.papeis.Values[0]; return { id: s.id, tabela: c.tabela, campo: c.campo, periodo: ehPeriodo(s), salvo: inicial[chaveSelecao(s)] || null, teste: teste[chaveSelecao(s)] || null } }),
    }
  })
  return { versao: 1, id: rel.id, nome: rel.nome, impressao: resumo(dados), parametros: Object.keys(rel.opcoesParametro), consultas, consultasModelo: CONSULTAS_MODELO, ordenaveis: colunasOrdenaveis(rel), paginas }
}

export interface Replica { zip: Uint8Array; avisos: string[]; definicao: { diferencas: unknown[]; arquivosIguais: number; arquivosAlterados: string[] } }

/** A réplica é um projeto do Power BI Desktop (PBIP). A definição dela é comparada com a do original, arquivo por arquivo e propriedade por propriedade. */
export function montarReplica(dados: Uint8Array, arquivo: string): Replica {
  const projeto = buildPowerBIProject(dados, arquivo, LIMITE), zip = zipPowerBIProject(projeto)
  const doOriginal = unzipSync(dados, { filter: (e) => /^Report[\\/](definition|StaticResources|CustomVisuals|Layout$)/.test(e.name) }) as Arquivos
  const daReplica = new Map([...projeto.files].filter(([n]) => /\.Report\//.test(n)).map(([n, b]) => [n.replace(/^.*?\.Report\//, ''), b]))
  // No formato antigo o layout muda só de codificação; quem compara o conteúdo dele é a comparação de propriedades.
  const nomes = Object.entries(doOriginal).filter(([n, b]) => b.length && !/Layout$/.test(n)).map(([n, b]) => [n.replaceAll('\\', '/').slice(7), b] as const)
  const alterados = nomes.filter(([n, b]) => { const r = daReplica.get(n); return !r || resumo(r) !== resumo(b) }).map(([n]) => n)
  return { zip, avisos: projeto.warnings, definicao: { diferencas: comparePowerBILayouts(loadPowerBISource(dados, arquivo, LIMITE), loadPowerBISource(zip, 'replica.zip', LIMITE)), arquivosIguais: nomes.length - alterados.length, arquivosAlterados: alterados } }
}
