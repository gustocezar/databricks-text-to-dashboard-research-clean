import { idConsulta, lerLinhas } from './dax.js'
import { usarModelo } from './formato.js'

// As respostas do modelo, gravadas pelo kit dentro da página. A chave de cada uma é o texto da consulta.
const cache = new Map()
let quando = null

export function carregar(json) {
  for (const [id, r] of Object.entries(json.resultados)) cache.set(id, lerResposta(r))
  lerModelo(json.resultados)
  quando = json.atualizadoEm
}
export const lidoEm = () => quando

function lerResposta(r) {
  const tabela = r?.results?.[0]?.tables?.[0]
  if (tabela) return { estado: 'ok', linhas: tabela.rows || [] }
  return { estado: 'erro', erro: r?.error?.message || r?.results?.[0]?.error?.message || 'A consulta falhou.' }
}

// Sem estes metadados (o modelo pode não liberar), os formatos são deduzidos pelo nome.
function lerModelo(resultados) {
  const linhas = (id) => (lerResposta(resultados[id]).linhas || []).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k.slice(1, -1), v])))
  const ordens = Object.keys(resultados).filter((k) => k.startsWith('ordem:'))
  usarModelo({
    medidas: linhas('modelo:medidas'), colunas: linhas('modelo:colunas'),
    ordens: Object.fromEntries(ordens.map((id) => [id.slice(6), linhas(id).sort((a, b) => (a.ordem > b.ordem) - (a.ordem < b.ordem)).map((l) => l.valor)]).filter(([, l]) => l.length)),
  })
}

export function useConsulta(consulta) {
  if (!consulta) return { estado: 'nenhuma', linhas: [] }
  const r = cache.get(idConsulta(consulta.dax))
  if (!r) return { estado: quando ? 'fora do arquivo' : 'sem dados', linhas: [] }
  if (r.estado !== 'ok') return { ...r, linhas: [] }
  if (!r.lidas) r.lidas = consulta.colunas ? lerLinhas(consulta, r.linhas) : r.linhas
  return { estado: r.linhas.length ? 'ok' : 'vazio', linhas: r.lidas, brutas: r.linhas }
}

export const MENSAGENS = {
  'sem dados': 'Sem números: o modelo não foi consultado',
  'fora do arquivo': 'Esta combinação de filtros não foi gravada',
  vazio: 'Nenhum resultado para estes filtros',
}
