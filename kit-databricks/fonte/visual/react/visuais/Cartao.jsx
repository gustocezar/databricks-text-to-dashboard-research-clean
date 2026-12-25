import { formatar } from '../formato.js'
import { FONTE, px, resolverCor } from '../estilos.js'
import { useContextoLocal } from '../contexto.js'

export function Cartao({ v, papeis, r }) {
  const { rel } = useContextoLocal()
  const linha = r.linhas[0]
  const valor = v.o.value || {}, rotulo = v.o.label || {}
  if (valor.base?.show === false && rotulo.base?.show === false) return null
  const arranjo = v.o.layout?.base || {}, n = (x) => x ?? 0
  // Margem interna de cada cartão, do tema ou do visual. A de cima cede quando o conteúdo não cabe.
  const margem = (ref) => { const m = { ...v.o.padding?.base, ...v.o.padding?.medida?.[ref] }, u = m.paddingUniform ?? 0; return m.paddingIndividual ? [m.topMargin ?? u, m.rightMargin ?? u, m.leftMargin ?? u] : [u, u, u] }
  const refsAntes = String(arranjo.contentOrder || '').startsWith('referenceLabel')
  return <div className="cartoes" style={{ alignContent: arranjo.alignment === 'bottom' ? 'end' : undefined, padding: `${n(arranjo.topOuterMargin)}px ${n(arranjo.rightOuterMargin)}px 0 ${n(arranjo.leftOuterMargin)}px`, gridTemplateColumns: `repeat(${Math.min(papeis.Data.length, v.o.layout?.base?.columnCount || papeis.Data.length)}, 1fr)` }}>
    {papeis.Data.map((c) => {
      const est = { ...valor.base, ...valor.medida?.[c.ref] }, rot = { ...rotulo.base, ...rotulo.medida?.[c.ref] }
      const texto = formatar(c, linha?.de(c), { unidade: est.labelDisplayUnits ?? 0, casas: est.labelPrecision })
      const chamada = est.show !== false && <div style={{ fontFamily: FONTE, fontSize: px(est.fontSize ?? 21), color: resolverCor(est.fontColor, linha) || rel.texto, fontWeight: est.bold ? 700 : 400, fontStyle: est.italic ? 'italic' : 'normal', textAlign: est.horizontalAlignment || 'left', whiteSpace: est.textWrap === false ? 'nowrap' : 'normal', lineHeight: 1.05 }}>{texto || '—'}</div>
      const nome = rot.show !== false && <div style={{ fontFamily: FONTE, fontSize: px(rot.fontSize ?? 12), color: rel.textoSecundario, textAlign: est.horizontalAlignment || 'left' }}>{rot.text || c.nome}</div>
      const refs = <Referencias v={v} c={c} linha={linha} />
      const [cima, direita, esquerda] = margem(c.ref)
      return <div key={c.ref} className="cartao" style={{ paddingRight: direita, paddingLeft: esquerda }}>
        <i className="folga" style={{ flexBasis: cima }} />
        {refsAntes && refs}
        {rot.position === 'belowValue' ? <>{chamada}{nome}</> : <>{nome}{chamada}</>}
        {!refsAntes && refs}
      </div>
    })}
  </div>
}

function Referencias({ v, c, linha }) {
  const { rel } = useContextoLocal()
  const o = v.o
  const chaves = Object.keys(o.referenceLabel?.medida || {}).filter((k) => k.startsWith(`${c.ref}|`))
    // Rótulo sem medida é sobra de edição no arquivo: o Power BI não o mostra.
    .filter((k) => o.referenceLabel.medida[k].value?.campo || o.referenceLabelDetail?.medida?.[k]?.detailValue?.campo)
  if (!chaves.length) return null
  const est = (n, k) => ({ ...o[n]?.base, ...o[n]?.medida?.[c.ref], ...o[n]?.medida?.[k] })
  const colunas = o.referenceLabelLayout?.base?.arrangement === 'columns'
  return <div className={`referencias ${colunas ? 'lado' : ''}`}>
    {chaves.map((k) => {
      const ref = o.referenceLabel.medida[k].value?.campo
      const t = est('referenceLabelTitle', k), n = est('referenceLabelValue', k), d = est('referenceLabelDetail', k)
      const css = (p, pre, cor) => ({ fontFamily: p[`${pre}FontFamily`] ? `${p[`${pre}FontFamily`].replaceAll("''", "'")}, ${FONTE}` : FONTE, fontSize: px(p[`${pre}FontSize`] ?? 10.5), color: resolverCor(p[`${pre}FontColor`], linha) || cor, fontWeight: p[`${pre}Bold`] ? 700 : 400, fontStyle: p[`${pre}Italic`] ? 'italic' : 'normal' })
      const detalhe = d.detailValue?.campo
      const fundo = d.enableBackground === false ? undefined : resolverCor(d.detailBackgroundColor, linha) || '#EBEBEB'
      return <div key={k} className="referencia">
        {t.show !== false && <span style={css(t, 'title', rel.textoSecundario)}>{t.titleContentType === 'custom' ? t.titleText : ref?.campo}</span>}
        {n.show !== false && ref && <span style={css(n, 'value', rel.texto)}>{formatar(ref, linha?.de(ref)) || '—'}</span>}
        {d.show !== false && detalhe && <span className="detalhe" style={{ ...css(d, 'detail', rel.textoSecundario), background: fundo }}>{formatar(detalhe, linha?.de(detalhe)) || '—'}</span>}
      </div>
    })}
  </div>
}

/** Cartão clássico: um valor grande no meio e o nome embaixo. */
export function CartaoSimples({ v, papeis, r }) {
  const { rel } = useContextoLocal()
  const c = papeis.Values[0], linha = r.linhas[0], est = v.o.labels?.base || {}, nome = v.o.categoryLabels?.base || {}
  // O valor diminui para caber, como no original.
  const texto = formatar(c, linha?.de(c), { unidade: est.labelDisplayUnits ?? 0, casas: est.labelPrecision }) || '—'
  const tamanho = Math.min(px(est.fontSize ?? 45), v.a * 0.5, (v.l - 16) / Math.max(1, texto.length) / 0.58)
  return <div className="cartao-simples" style={{ fontFamily: FONTE }}>
    <div style={{ fontSize: tamanho, color: resolverCor(est.color, linha) || rel.texto, fontWeight: est.bold ? 700 : 400, lineHeight: 1.1 }}>{texto}</div>
    {nome.show !== false && <div style={{ fontSize: Math.min(px(nome.fontSize ?? 12), v.a * 0.17), color: nome.color || rel.textoSecundario }}>{c.nome}</div>}
  </div>
}
