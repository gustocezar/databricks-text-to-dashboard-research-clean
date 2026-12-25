export const px = (pt) => pt * 4 / 3
export const FONTE = 'Arial, Helvetica, sans-serif'

export function rgba(hex, transparencia = 0) {
  if (!hex) return 'transparent'
  const h = hex.length === 9 ? hex : hex + 'ff'
  const [r, g, b, a] = [1, 3, 5, 7].map((i) => parseInt(h.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${((a / 255) * (1 - transparencia / 100)).toFixed(3)})`
}

export function caixa(o) {
  const b = (n) => o[n]?.base || {}
  const [fundo, borda, sombra, resp] = [b('background'), b('border'), b('dropShadow'), b('padding')]
  const css = { padding: `${resp.top ?? 0}px ${resp.right ?? 0}px ${resp.bottom ?? 0}px ${resp.left ?? 0}px` }
  if (fundo.show !== false) css.background = rgba(fundo.color || '#FFFFFF', fundo.transparency)
  if (borda.show) { css.border = `${borda.width ?? 1}px solid ${borda.color}`; css.borderRadius = borda.radius }
  if (sombra.show) {
    const rad = (sombra.angle ?? 0) * Math.PI / 180, d = sombra.shadowDistance ?? 0
    css.boxShadow = `${(Math.cos(rad) * d).toFixed(1)}px ${(Math.sin(rad) * d).toFixed(1)}px ${sombra.shadowBlur}px ${sombra.shadowSpread}px ${rgba(sombra.color || '#000000', sombra.transparency)}`
  }
  return css
}

export function textoCss(p, cor) {
  return {
    fontFamily: p.fontFamily ? `${p.fontFamily.split(',')[0].replaceAll("'", '')}, ${FONTE}` : FONTE,
    fontSize: px(p.fontSize ?? 10.5), color: p.fontColor || cor,
    fontWeight: p.bold ? 700 : 400, fontStyle: p.italic ? 'italic' : 'normal', textAlign: p.alignment || p.horizontalAlignment || 'left',
  }
}

export const misturar = (cores, t) => {
  if (!Number.isFinite(t)) return cores[0]
  const pos = Math.max(0, Math.min(1, t)) * (cores.length - 1), i = Math.min(cores.length - 2, Math.floor(pos)), f = pos - i
  const ler = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16))
  const [a, b] = [ler(cores[i]), ler(cores[i + 1])]
  return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('')
}

// Cor condicional do Power BI: a primeira regra verdadeira vence.
export function resolverCor(cor, linha) {
  if (!cor?.casos) return typeof cor === 'string' ? cor : undefined
  const testar = (c) => {
    if (c.e) return c.e.every(testar)
    if (c.ou) return c.ou.some(testar)
    if (c.nao) return !testar(c.nao)
    const v = linha?.de(c.a)
    if (v === null || v === undefined) return false
    return { '=': v === c.b, '>': v > c.b, '>=': v >= c.b, '<': v < c.b, '<=': v <= c.b }[c.op]
  }
  return cor.casos.find((c) => testar(c.se))?.valor
}
