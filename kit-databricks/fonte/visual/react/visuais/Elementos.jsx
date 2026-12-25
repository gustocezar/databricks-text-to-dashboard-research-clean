import { useContextoLocal } from '../contexto.js'
import { FONTE, px, rgba } from '../estilos.js'

function useAcao(v) {
  const { aplicarMarcador, irPara } = useContextoLocal()
  const l = v.o.visualLink?.base
  if (!l?.show) return {}
  const agir = () => l.type === 'Bookmark' ? aplicarMarcador(l.bookmark) : l.type === 'PageNavigation' && irPara(l.navigationSection)
  return { role: 'button', tabIndex: 0, className: 'clicavel', 'aria-label': v.definidos.title?.text || v.o.text?.base?.text || 'Botão', onClick: agir, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); agir() } } }
}

export function Forma({ v }) {
  const acao = useAcao(v)
  const b = (n) => v.o[n]?.base || {}
  const [forma, fundo, linha, sombra, txt, giro] = ['shape', 'fill', 'outline', 'shadow', 'text', 'rotation'].map(b)
  const cor = linha.lineColor, peso = linha.show === false ? 0 : linha.weight ?? 1
  if (forma.tileShape === 'line') {
    const vertical = Math.abs((giro.shapeAngle || giro.angle || 0) % 180) === 90
    return <div {...acao} style={{ position: 'absolute', background: cor, ...(vertical ? { left: '50%', top: 0, bottom: 0, width: peso, marginLeft: -peso / 2 } : { top: '50%', left: 0, right: 0, height: peso, marginTop: -peso / 2 }) }} />
  }
  const raio = forma.tileShape === 'oval' ? '50%' : forma.tileShape === 'rectangleRounded' ? Math.min(v.l, v.a) * (forma.rectangleRoundedCurve ?? 20) / 100 : 0
  const css = {
    position: 'absolute', inset: 0, borderRadius: raio, background: fundo.show === false ? undefined : rgba(fundo.fillColor, fundo.transparency),
    border: peso ? `${peso}px solid ${cor}` : undefined, boxShadow: sombra.show ? `0 0 ${sombra.shadowBlur ?? 10}px ${rgba(sombra.color || '#000000', sombra.transparency ?? 70)}` : undefined,
    display: 'flex', alignItems: 'center', justifyContent: { left: 'flex-start', right: 'flex-end' }[txt.horizontalAlignment] || 'center',
  }
  return <div {...acao} style={css}>
    {txt.show && <span style={{ fontFamily: FONTE, fontSize: px(txt.fontSize ?? 10.5), color: txt.fontColor, fontWeight: txt.bold ? 700 : 400, padding: `${txt.topMargin ?? 0}px ${txt.rightMargin ?? 9}px 0 ${txt.leftMargin ?? 9}px`, lineHeight: 1 }}>{txt.text}</span>}
  </div>
}

export function Botao({ v }) {
  const acao = useAcao(v)
  const t = v.o.text?.base || {}, f = v.o.fill?.base || {}
  return <div {...acao} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: f.show === false ? undefined : rgba(f.fillColor, f.transparency), color: t.fontColor, fontFamily: FONTE, fontSize: px(t.fontSize ?? 10.5) }}>{t.show !== false && t.text}</div>
}

export function Imagem({ v }) {
  const { rel } = useContextoLocal()
  const acao = useAcao(v)
  const i = v.o.image?.base || {}
  const src = rel.imagens[i.sourceFile?.image?.url?.recurso]
  return src ? <img {...acao} src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', opacity: 1 - (i.transparency || 0) / 100 }} /> : null
}

export function Texto({ v }) {
  const paragrafos = v.o.general?.base?.paragraphs || []
  const { rel } = useContextoLocal()
  const linhas = paragrafos.map((p, i) => {
    const El = p.listType ? 'li' : 'p'
    return <El key={i} style={{ textAlign: p.horizontalTextAlignment || 'left' }}>
      {p.textRuns.map((t, k) => { const s = t.textStyle || {}; return <span key={k} style={{ color: s.color, fontWeight: s.fontWeight, fontStyle: s.fontStyle, textDecoration: s.textDecoration, fontFamily: FONTE, fontSize: px(parseFloat(s.fontSize || '10.5')) }}>{t.value || '\u00a0'}</span> })}
    </El>
  })
  return <div className="caixa-texto" style={{ color: rel.texto }}>{linhas}</div>
}

const estadoDe = (o, ...nomes) => Object.assign({}, o?.base, ...nomes.map((n) => o?.estado?.[n]))

export function NavegadorPaginas({ v }) {
  const { rel, pagina, irPara } = useContextoLocal()
  const mostra = v.o.pages || {}
  const abas = rel.paginas.filter((p) => mostra.estado?.[p.id]?.showPage ?? (mostra.base?.showByDefault !== false && !(p.oculta && !mostra.base?.showHiddenPages)))
  return <nav className="abas" style={{ gap: v.o.layout?.base?.cellPadding ?? 4 }} aria-label="Páginas do relatório">
    {abas.map((p) => {
      const ativa = p.id === pagina.id
      const t = estadoDe(v.o.text, ativa && 'selected'), barra = estadoDe(v.o.accentBar, ativa && 'selected'), f = estadoDe(v.o.fill, ativa && 'selected')
      return <button key={p.id} aria-current={ativa ? 'page' : undefined} onClick={() => irPara(p.id)}
        style={{ fontFamily: FONTE, fontSize: px(t.fontSize), color: t.fontColor, fontWeight: t.bold ? 700 : 400, background: f.show === false ? 'transparent' : f.fillColor, boxShadow: barra.show ? `inset 0 -${barra.width || 2}px ${barra.color}` : undefined, '--barra': `inset 0 -4px ${v.o.accentBar?.estado?.hover?.color || t.fontColor}` }}>{p.nome}</button>
    })}
  </nav>
}

export function NavegadorMarcadores({ v }) {
  const { rel, aplicarMarcador, marcadorAtivo } = useContextoLocal()
  const b = v.o.bookmarks?.base || {}
  const itens = rel.grupos[b.bookmarkGroup] || []
  const atual = marcadorAtivo[b.bookmarkGroup] || b.selectedBookmark
  const forma = estadoDe(v.o.shape)
  return <div className="marcadores" style={{ gap: v.o.layout?.base?.cellPadding ?? 4 }}>
    {itens.map((id) => {
      const ativo = id === atual
      const t = estadoDe(v.o.text, ativo && 'selected'), f = estadoDe(v.o.fill, ativo && 'selected'), l = estadoDe(v.o.outline, ativo && 'selected')
      return <button key={id} aria-pressed={ativo} onClick={() => aplicarMarcador(id, b.bookmarkGroup)}
        style={{ fontFamily: FONTE, fontSize: px(t.fontSize), color: ativo ? v.o.text?.estado?.selected?.fontColor || '#fff' : t.fontColor || rel.texto, fontWeight: t.bold ? 700 : 400, background: f.show === false ? '#fff' : f.fillColor || '#fff', border: l.show === false ? 0 : `${l.weight ?? 1}px solid ${l.transparency === 100 ? 'transparent' : l.lineColor}`, borderRadius: forma.rectangleRoundedCurve ?? 0, padding: `0 ${t.rightMargin ?? 12}px 0 ${t.leftMargin ?? 12}px` }}>{rel.marcadores[id]?.nome}</button>
    })}
  </div>
}
