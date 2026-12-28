// Lê o texto visível de uma página, com a posição de cada trecho. Não altera nada.
export default function lerTextos(raiz) {
  const saida = []
  const ler = (doc, dx, dy) => {
    const jan = doc.defaultView
    if (!jan || !doc.body) return
    const andar = doc.createTreeWalker(doc.body, 4)
    const visivel = new Map()
    const aparece = (el) => {
      if (!el || el === doc.documentElement) return true
      if (visivel.has(el)) return visivel.get(el)
      const s = jan.getComputedStyle(el)
      const v = s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && aparece(el.parentElement)
      visivel.set(el, v)
      return v
    }
    // Texto cortado por uma área de rolagem não conta como visível.
    const cortado = (el, r) => {
      for (let p = el; p && p !== doc.body; p = p.parentElement) {
        const s = jan.getComputedStyle(p)
        if (!/(auto|scroll|hidden|clip)/.test(s.overflow + s.overflowX + s.overflowY)) continue
        const q = p.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2
        if (q.width && q.height && (cx < q.left || cx > q.right || cy < q.top || cy > q.bottom)) return true
      }
      return false
    }
    // No HTML do kit, a linha de Total fica presa embaixo e cobre as linhas que passam por trás dela.
    const coberto = (el, r) => {
      const total = el.closest('.rolagem table')?.querySelector('tr.total')
      return Boolean(total && !total.contains(el) && r.top + r.height / 2 > total.firstElementChild.getBoundingClientRect().top)
    }
    const intervalo = doc.createRange()
    for (let n = andar.nextNode(); n; n = andar.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim(), el = n.parentElement
      if (!t || !el || /^(SCRIPT|STYLE|TITLE|DESC|NOSCRIPT|OPTION)$/i.test(el.tagName) || !aparece(el)) continue
      intervalo.selectNodeContents(n)
      const r = intervalo.getBoundingClientRect()
      if (r.width < 1 || r.height < 3 || cortado(el, r) || coberto(el, r)) continue
      saida.push({ t, x: r.left + dx, y: r.top + dy, l: r.width, a: r.height })
    }
    for (const q of doc.querySelectorAll('iframe')) {
      try { const r = q.getBoundingClientRect(); if (q.contentDocument) ler(q.contentDocument, dx + r.left, dy + r.top) } catch { /* outra origem */ }
    }
  }
  ler(raiz, 0, 0)
  return saida
}
