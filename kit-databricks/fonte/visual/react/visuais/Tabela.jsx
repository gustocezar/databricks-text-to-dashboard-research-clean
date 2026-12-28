import { useState } from 'react'
import { useContextoLocal } from '../contexto.js'
import { chaveCampo, consultaVisual, temTotal } from '../dax.js'
import { useConsulta } from '../dados.js'
import { compararCategoria, formatar, rotuloCategoria } from '../formato.js'
import { FONTE, px } from '../estilos.js'
import { SemDados } from './SemDados.jsx'

export function Tabela(p) { return p.v.tipo === 'pivotTable' ? <Matriz {...p} /> : <Simples {...p} /> }

function estilos(v, rel) {
  const b = (n) => v.o[n]?.base || {}
  const g = b('grid'), c = b('columnHeaders'), val = b('values'), lin = b('rowHeaders')
  return {
    g, val, pad: g.rowPadding ?? 4,
    cab: { fontSize: px(c.fontSize ?? g.textSize ?? 10.5), fontWeight: c.bold === false ? 400 : 700, color: c.fontColor || rel.texto, background: limpo(c.backColor) || '#fff', textAlign: (c.alignment || 'left').toLowerCase() },
    linha: { fontSize: px(lin.fontSize ?? g.textSize ?? 10.5) }, valor: { fontSize: px(val.fontSize ?? g.textSize ?? 10.5) },
    borda: { borderRight: g.gridVertical ? `1px solid ${g.gridVerticalColor}` : 0, borderBottom: g.gridHorizontal ? `${g.gridHorizontalWeight ?? 1}px solid ${g.gridHorizontalColor}` : 0 },
    fundo: (i) => limpo(i % 2 ? val.backColorSecondary : val.backColorPrimary),
    cor: (i) => (i % 2 ? val.fontColorSecondary : val.fontColorPrimary) || rel.texto,
  }
}
const limpo = (c) => (c && !(c.length === 9 && c.endsWith('00')) ? c : undefined)
const larguraDe = (v, c) => v.o.columnWidth?.medida?.[c.ref]?.value

// Uma coluna por valor do campo de colunas, com o total no fim. Sem campo de colunas, só as medidas.
function Matriz({ v, papeis, r, selecoes }) {
  const { rel, pagina } = useContextoLocal()
  const [abertos, setAbertos] = useState(() => new Set())
  const total = useConsulta(consultaVisual(rel, pagina, v, selecoes, 0, 0)), totais = useConsulta(consultaVisual(rel, pagina, v, selecoes, 0, 1))
  const e = estilos(v, rel), linhas = papeis.Rows, medidas = papeis.Values, campoColuna = papeis.Columns?.[0]
  const valores = campoColuna ? [...new Set(r.linhas.map((l) => l.de(campoColuna)))].sort((a, b) => compararCategoria(a, b, campoColuna)) : []
  const alternar = (k) => setAbertos((a) => { const n = new Set(a); n.has(k) ? n.delete(k) : n.add(k); return n })
  const cab = { ...e.cab, ...e.borda, padding: e.pad, textAlign: e.cab.textAlign === 'left' ? 'right' : e.cab.textAlign }
  const nomes = [...valores.flatMap((x) => medidas.map((m) => [m, medidas.length > 1 ? `${rotuloCategoria(x)} ${m.nome}` : rotuloCategoria(x)])), ...medidas.map((m) => [m, campoColuna ? medidas.length > 1 ? `Total ${m.nome}` : 'Total' : m.nome])]
  const comum = { v, e, selecoes, linhas, medidas, campoColuna, valores, abertos, alternar }
  return <div className="rolagem" tabIndex={0} aria-label="Tabela"><table style={{ fontFamily: FONTE }}>
    <thead><tr>
      <th style={{ ...cab, minWidth: larguraDe(v, linhas[0]) || Math.min(200, v.l / 3), textAlign: 'left' }}>{linhas[0].nome}</th>
      {nomes.map(([m, nome], i) => <th key={i} style={{ ...cab, width: larguraDe(v, m), minWidth: larguraDe(v, m) }}>{nome}</th>)}
    </tr></thead>
    <tbody>
      <Nivel {...comum} nivel={1} caminho={[]} />
      {r.estado === 'ok' && total.linhas[0] && <tr className="total"><th scope="row" style={{ ...e.linha, ...e.borda, padding: e.pad }}>Total</th><Celulas {...comum} linha={total.linhas[0]} porColuna={(x) => totais.linhas.find((l) => l.de(campoColuna) === x)} /></tr>}
    </tbody>
  </table>{r.estado !== 'ok' && <SemDados r={r} />}</div>
}

function Celulas({ e, medidas, valores, linha, porColuna }) {
  const celula = (m, l, k) => <td key={k} style={{ ...e.valor, ...e.borda, padding: e.pad }}>{formatar(m, l?.de(m))}</td>
  return <>{valores.flatMap((x, i) => { const l = porColuna(x); return medidas.map((m) => celula(m, l, `${i}|${m.ref}`)) })}{medidas.map((m) => celula(m, linha, m.ref))}</>
}

// Cada nível aberto da matriz é uma consulta própria, como no Power BI: totais não são somados na tela.
function Nivel({ nivel, caminho, ...comum }) {
  const { v, e, linhas, medidas, campoColuna, abertos, alternar, selecoes } = comum
  const { rel, pagina } = useContextoLocal()
  const r = useConsulta(consultaVisual(rel, pagina, v, selecoes, nivel, 0)), rc = useConsulta(consultaVisual(rel, pagina, v, selecoes, nivel, 1))
  if (r.estado !== 'ok') return nivel > 1 ? <tr><td colSpan={99}><SemDados r={r} /></td></tr> : null
  const campo = linhas[nivel - 1], chave = (l) => JSON.stringify(linhas.slice(0, nivel).map((c) => l.de(c)))
  const ordenaPor = v.ordem && medidas.find((m) => chaveCampo(m) === chaveCampo(v.ordem))
  const minhas = r.linhas.filter((l) => caminho.every((x, i) => l.de(linhas[i]) === x))
    .sort((a, b) => ordenaPor ? (v.ordem.direcao === 'ASC' ? 1 : -1) * ((a.de(ordenaPor) ?? 0) - (b.de(ordenaPor) ?? 0)) : (v.ordem?.direcao === 'DESC' ? -1 : 1) * compararCategoria(a.de(campo), b.de(campo), campo))
  return minhas.map((l, i) => {
    const aqui = [...caminho, l.de(campo)], k = JSON.stringify(aqui), aberto = abertos.has(k), temFilhos = nivel < linhas.length
    return [<tr key={k} style={{ background: e.fundo(i), color: e.cor(i) }}>
      <th scope="row" style={{ ...e.linha, ...e.borda, padding: e.pad, paddingLeft: e.pad + (nivel - 1) * 22 }}>
        {temFilhos && <button className="expandir" aria-expanded={aberto} aria-label={aberto ? 'Recolher' : 'Expandir'} onClick={() => alternar(k)}>{aberto ? '−' : '+'}</button>}{rotuloCategoria(l.de(campo))}
      </th>
      <Celulas {...comum} linha={l} porColuna={(x) => rc.linhas.find((q) => chave(q) === k && q.de(campoColuna) === x)} />
    </tr>, aberto && <Nivel key={`${k}+`} {...comum} nivel={nivel + 1} caminho={aqui} />]
  })
}

function Simples({ v, papeis, r, selecoes }) {
  const { rel, pagina } = useContextoLocal()
  // O total é uma pergunta própria ao modelo: média e contagem distinta não se somam.
  const total = useConsulta(temTotal(v) ? consultaVisual(rel, pagina, v, selecoes, 0, 0) : null).linhas[0]
  const e = estilos(v, rel), cols = papeis.Values
  const ord = v.ordem || cols[0], s = v.ordem?.direcao === 'DESC' ? -1 : 1
  const linhas = [...r.linhas].sort((a, b) => s * compararCategoria(a.de(ord), b.de(ord), ord))
  return <div className="rolagem" tabIndex={0} aria-label="Tabela"><table style={{ fontFamily: FONTE }}>
    <thead><tr>{cols.map((c) => <th key={c.ref} style={{ ...e.cab, ...e.borda, width: larguraDe(v, c), minWidth: larguraDe(v, c), padding: e.pad }}>{c.nome}</th>)}</tr></thead>
    <tbody>{linhas.map((l, i) => <tr key={i} style={{ background: e.fundo(i), color: e.cor(i) }}>{cols.map((c) => <td key={c.ref} style={{ ...e.valor, ...e.borda, padding: e.pad, textAlign: typeof l.de(c) === 'number' ? 'right' : 'left', whiteSpace: 'normal' }}>{formatar(c, l.de(c))}</td>)}</tr>)}
      {r.estado === 'ok' && total && <tr className="total">{cols.map((c, i) => <td key={c.ref} style={{ ...e.valor, ...e.borda, padding: e.pad, textAlign: c.tipo === 'coluna' ? 'left' : 'right' }}>{c.tipo !== 'coluna' ? formatar(c, total.de(c)) : i ? '' : 'Total'}</td>)}</tr>}
    </tbody>
  </table>{r.estado !== 'ok' && <SemDados r={r} />}</div>
}
