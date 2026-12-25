/** Página única, que abre com dois cliques: o desenho genérico do kit com o relatório e, se houver, os números. */
export function montarHtml(modelo, rel, resultados) {
  const cofre = (id, x) => `<script type="application/json" id="${id}">${JSON.stringify(x).replaceAll('<', '\\u003c')}</script>`
  const dados = resultados && Object.keys(resultados).length ? cofre('dados', { atualizadoEm: new Date().toISOString(), resultados }) : ''
  return modelo.replace('<!--relatorio-->', () => cofre('relatorio', rel) + dados)
}
