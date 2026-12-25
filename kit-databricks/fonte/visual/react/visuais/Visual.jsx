import { Component } from 'react'
import { useContextoLocal } from '../contexto.js'
import { consultaVisual, idConsulta, papeisAtivos } from '../dax.js'
import { useConsulta } from '../dados.js'
import { formatar } from '../formato.js'
import { caixa, px, textoCss } from '../estilos.js'
import { Cartao, CartaoSimples } from './Cartao.jsx'
import { Barras, Linhas, Mapa, Rosca } from './Graficos.jsx'
import { Funil } from './Funil.jsx'
import { Tabela } from './Tabela.jsx'
import { Blocos, Segmentacao } from './Segmentacao.jsx'
import { Botao, Forma, Imagem, NavegadorMarcadores, NavegadorPaginas, Texto } from './Elementos.jsx'

const CORPOS = {
  card: CartaoSimples, cardVisual: Cartao, barChart: Barras, clusteredBarChart: Barras, columnChart: Barras, clusteredColumnChart: Barras, areaChart: Linhas, lineChart: Linhas,
  donutChart: Rosca, pieChart: Rosca, shapeMap: Mapa, funnel: Funil, pivotTable: Tabela, tableEx: Tabela, slicer: Segmentacao, listSlicer: Segmentacao, advancedSlicerVisual: Blocos,
}
const SIMPLES = { shape: Forma, image: Imagem, textbox: Texto, actionButton: Botao, pageNavigator: NavegadorPaginas, bookmarkNavigator: NavegadorMarcadores }

export function Visual({ v, pos }) {
  const Simples = SIMPLES[v.tipo]
  // Um visual que não pode ser desenhado diz isso no lugar dele, e não derruba a página.
  const motivo = v.impedido || (!Simples && !CORPOS[v.tipo] ? `o tipo ${v.tipo} ainda não é desenhado no HTML` : '')
  if (motivo) return <NaoDesenhado v={v} pos={pos} motivo={motivo} />
  return <Protecao reserva={<NaoDesenhado v={v} pos={pos} motivo="a configuração deste visual não foi reconhecida" />}>
    {Simples ? <div className="visual simples" data-visual={v.id} data-tipo={v.tipo} style={{ ...pos, ...caixa(v.o) }}><Simples v={v} /></div> : <VisualDeDados v={v} pos={pos} />}
  </Protecao>
}

class Protecao extends Component {
  state = { falhou: false }
  static getDerivedStateFromError() { return { falhou: true } }
  render() { return this.state.falhou ? this.props.reserva : this.props.children }
}

const NaoDesenhado = ({ v, pos, motivo }) => <section className="visual com-corpo" data-visual={v.id} data-tipo={v.tipo} data-estado={motivo} style={{ ...pos, ...caixa(v.o) }}><div className="sem-dados">Não desenhado: {motivo}</div></section>

function VisualDeDados({ v, pos }) {
  const { rel, pagina, selecoes } = useContextoLocal()
  const papeis = papeisAtivos(rel, pagina, v, selecoes)
  const consulta = consultaVisual(rel, pagina, v, selecoes)
  const r = useConsulta(consulta)
  const Corpo = CORPOS[v.tipo]
  const t = v.o.title?.base || {}, s = v.o.subTitle?.base || {}, esp = v.o.spacing?.base || {}
  const unica = r.linhas[0]
  const resolver = (x) => x?.campo ? formatar(x.campo, unica?.de(x.campo)) : x
  const titulo = t.show !== false && v.definidos.title?.text ? resolver(t.text) : null
  // O texto do subtítulo pode vir de uma medida; sem dados ele fica indicado, não inventado.
  const textoSub = v.definidos.subTitle?.text
  const subtitulo = s.show !== false && textoSub ? resolver(textoSub) || (textoSub.campo ? '—' : '') : null
  const divisor = v.o.divider?.base
  return <section className="visual com-corpo" data-visual={v.id} data-tipo={v.tipo} data-consulta={consulta ? idConsulta(consulta.dax) : undefined} data-estado={r.estado} style={{ ...pos, ...caixa(v.o) }} aria-label={typeof titulo === 'string' && titulo ? titulo : undefined}>
    {titulo && <h3 style={textoCss({ fontSize: 15, ...t }, rel.texto)}>{titulo}</h3>}
    {subtitulo && <p className="subtitulo" style={{ ...textoCss({ fontSize: 12, ...s }, rel.textoSecundario), marginTop: esp.spaceAboveSubtitle ?? 2 }}>{subtitulo}</p>}
    {!/^card/.test(v.tipo) && divisor?.show && <hr style={{ borderTop: `${divisor.width || 1}px solid ${divisor.color || '#e0e0e0'}`, marginTop: esp.spaceAboveDivider ?? 16 }} />}
    <div className="corpo" style={{ marginTop: titulo || subtitulo ? esp.spaceAbovePlotArea ?? (v.tipo === 'card' ? 0 : 16) : 0, fontSize: px(10.5) }}>
      <Corpo v={v} papeis={papeis} r={r} selecoes={selecoes} />
    </div>
  </section>
}
