// Página final, em um arquivo só (as fotos ficam na mesma pasta).
const CAMINHOS = {
  consultas: 'Duas consultas ao modelo', tela: 'Número na tela do original', exportacao: 'Dados exportados do original', analisador: 'Consulta gravada no Desktop', textos: 'Texto do HTML igual ao original',
  filtro: 'Filtro salvo', posicao: 'Posição no publicado', posicaoHtml: 'Posição no HTML', imagem: 'Imagem do HTML', textosReplica: 'Texto da réplica', imagemReplica: 'Imagem da réplica',
}
const ESTADO = { ok: 'Aprovado', diverge: 'Divergente', falta: 'Não conferido', na: 'Não se aplica' }
const TIPOS = { cardVisual: 'Cartão', card: 'Cartão', pivotTable: 'Matriz', tableEx: 'Tabela', slicer: 'Filtro', advancedSlicerVisual: 'Filtro em blocos', textbox: 'Texto', image: 'Imagem', shape: 'Forma', actionButton: 'Botão', pageNavigator: 'Navegação', bookmarkNavigator: 'Navegação' }
const tipo = (t) => TIPOS[t] || (/chart|funnel|map/i.test(t) ? 'Gráfico' : t)
const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const pc = (f) => f === null || f === undefined ? '' : `${(100 * f).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% dos pontos diferentes`
// As fotos ficam na mesma pasta desta página.
const aqui = (a) => a.split('/').pop()
const quando = (t) => t ? new Date(t).toLocaleString('pt-BR') : ''

export function montarRelatorio(r) {
  const conta = (itens, s) => itens.filter((i) => i.parecer.estado === s).length
  const d = r.replicaDefinicao
  const definicao = !d ? '' : d.diferencas.length || d.arquivosAlterados.length
    ? `<p class="diverge">Réplica do Power BI: ${d.diferencas.length} diferença(s) de definição e ${d.arquivosAlterados.length} arquivo(s) alterado(s).</p>`
    : `<p>Réplica do Power BI: definição idêntica ao original, nos ${d.arquivosIguais} arquivos.</p>`
  const grupos = r.paginas.map((p) => {
    const itens = r.itens.filter((i) => i.paginaId === p.id && i.cenario === p.cenario)
    const linhas = itens.map((i) => {
      const nome = i.titulo || tipo(i.tipo)
      const motivo = i.parecer.estado === 'ok' ? `${i.parecer.por.length} caminhos conferem` : i.parecer.por.map((k) => k === 'original' ? 'Nenhum caminho leu o valor no original' : k === 'oculto' ? 'Está oculto e nenhum botão do relatório o mostra sozinho; confira na tela' : `${CAMINHOS[k] || k}: ${i.caminhos[k]?.motivo || ''}`).join(' · ')
      const detalhe = Object.entries(i.caminhos).map(([k, c]) => `<tr><th scope="row">${e(CAMINHOS[k] || k)}</th><td class="${c.estado}">${ESTADO[c.estado]}</td><td>${e(c.motivo)}${c.detalhes.length ? `<ul>${c.detalhes.map((x) => `<li>${e(x)}</li>`).join('')}</ul>` : ''}</td></tr>`).join('')
      return `<details class="item" data-estado="${i.parecer.estado}"><summary><b class="${i.parecer.estado}">${ESTADO[i.parecer.estado]}</b><span>${e(nome)} <small>${e(tipo(i.tipo))}${i.oculto ? ', oculto ao abrir' : ''}</small></span><span class="motivo">${e(motivo)}</span></summary><table>${detalhe}</table>${i.filtros?.length && i.cenario !== 'periodo' ? `<p>Filtros no arquivo: ${e(i.filtros.join('; '))}</p>` : ''}</details>`
    }).join('')
    const foto = (t, a, l) => a ? `<figure><a href="${e(aqui(a))}"><img loading="lazy" src="${e(aqui(a))}" alt="${e(`${t}, página ${p.nome}`)}"></a><figcaption>${e(t)}${l ? `<br>${e(l)}` : ''}</figcaption></figure>` : ''
    const s = conta(itens, 'diverge'), f = conta(itens, 'falta')
    return `<section class="pagina"><h3>${e(p.nome)}${p.cenario === 'periodo' ? ' <small>com o período de teste (primeiro mês)</small>' : p.botao ? ` <small>depois do botão "${e(p.botao)}"</small>` : ''}</h3><p>${conta(itens, 'ok')} aprovados, ${s} divergentes, ${f} não conferidos.${p.erro ? ` ${e(p.erro)}` : ''}</p>
<div class="fotos">${foto('Original', p.original)}${foto('HTML', p.html)}${foto('Diferença do HTML em vermelho', p.difHtml, pc(p.fracaoHtml))}${foto('Réplica do Power BI', p.replica)}${foto('Diferença da réplica em vermelho', p.difReplica, pc(p.fracaoReplica))}</div>${linhas}</section>`
  }).join('')
  const secoes = `<p>${r.publicado ? `Original publicado: ${e(r.publicado.nome)}. ` : ''}${quando(r.inicio)} a ${quando(r.fim)}.</p>${definicao}${r.avisos.length ? `<ul class="avisos">${r.avisos.map((a) => `<li>${e(a)}</li>`).join('')}</ul>` : ''}${grupos}`
  const todos = r.itens, dv = conta(todos, 'diverge'), ft = conta(todos, 'falta')
  const titulo = !todos.length ? 'A conferência não terminou' : dv ? `${dv} itens com divergência` : ft ? `Sem divergência, mas ${ft} itens ficaram sem conferir` : 'Tudo conferido e igual'
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(r.nome)}: comparação da tela</title><style>
:root{--ok:#1a6b3c;--dv:#b42318;--ft:#7a5200;--linha:#d9dde3}body{margin:0 auto;max-width:1200px;padding:24px;font:15px/1.5 "Segoe UI",system-ui,sans-serif;color:#1b1f24;background:#fff}
h1{font-size:26px;margin:0}h2{margin:4px 0;font-size:21px}h3{margin:28px 0 0;font-size:17px}small{color:#5b6470;font-weight:400}table{border-collapse:collapse}td,th{text-align:left;padding:5px 14px 5px 0;vertical-align:top;font-weight:400}thead th{color:#5b6470}
.ok{color:var(--ok)}.diverge{color:var(--dv)}.falta{color:var(--ft)}.na{color:#5b6470}
.item{border-top:1px solid var(--linha)}.item summary{display:grid;grid-template-columns:118px minmax(160px,1fr) 2fr;gap:12px;padding:7px 0;cursor:pointer}.item summary:hover{background:#f5f7f9}.motivo{color:#4b5563;overflow-wrap:anywhere}.item table{margin:0 0 10px 118px}.item>p{margin:0 0 10px 118px}.item ul{margin:2px 0;padding-left:18px}
.fotos{display:flex;gap:14px;overflow-x:auto;padding:8px 0}.fotos figure{margin:0;flex:1 0 220px}.fotos img{width:100%;height:auto;border:1px solid var(--linha)}figcaption{font-size:13px;color:#4b5563}
.botoes{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.botoes button{font:inherit;padding:6px 14px;border:1px solid #9aa3ae;background:#fff;border-radius:4px;cursor:pointer}.botoes button[aria-pressed=true]{background:#1b1f24;color:#fff}
@media(max-width:700px){.item summary{grid-template-columns:1fr}.item table,.item>p{margin-left:0}}</style></head><body>
<h1>${e(r.nome)}</h1><h2>${e(titulo)}</h2><p>Um item só é aprovado quando caminhos independentes concordam, e um deles é o próprio original desenhado pelo Power BI. Se dois discordam, ele aparece como divergente. A decisão final é sua.</p>
<p><b class="ok">${conta(todos, 'ok')} aprovados</b>, <b class="${dv ? 'diverge' : ''}">${dv} divergentes</b> e ${ft} não conferidos.</p>
<div class="botoes" role="group" aria-label="Mostrar"><button data-ver="" aria-pressed="true">Tudo</button><button data-ver="diverge" aria-pressed="false">Divergentes</button><button data-ver="falta" aria-pressed="false">Não conferidos</button><button data-ver="ok" aria-pressed="false">Aprovados</button></div>
${secoes}
<script>for(const b of document.querySelectorAll('[data-ver]'))b.onclick=()=>{for(const x of document.querySelectorAll('[data-ver]'))x.setAttribute('aria-pressed',x===b);for(const i of document.querySelectorAll('.item'))i.hidden=!!b.dataset.ver&&i.dataset.estado!==b.dataset.ver}</script></body></html>`
}
