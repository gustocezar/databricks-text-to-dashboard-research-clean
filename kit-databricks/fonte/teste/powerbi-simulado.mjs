// Relatório publicado de mentira, para testar a comparação da tela: responde às consultas com números inventados e desenha o "original" e a "réplica".
// Quem desenha é a própria versão em HTML do kit, em outra origem, e depois recebe o erro plantado. Isso prova que os erros são achados, não que o desenho é igual ao do Power BI.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonico } from '../visual/dax-canonico.js'
import { montarHtml } from '../visual/pagina-html.js'

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov'].map((m) => `${m}/26`)
const DOMINIOS = {
  "'Calendario'[Mês]": MESES, "'Lojas'[Região]": ['Norte', 'Sul', 'Leste'], "'Lojas'[Loja]": ['Loja A', 'Loja B', 'Loja C', 'Loja D'], "'Produtos'[Categoria]": ['Livros', 'Casa', 'Moda', 'Esporte'],
  "'Produtos'[Produto]": ['Produto 1', 'Produto 2'], "'Vendas'[Canal]": ['Loja', 'Site', 'Aplicativo', 'Teste'], "'Vendas'[Porte]": ['Pequeno', 'Grande'],
}
const FORMATOS = { Receita: '"R$" #,##0.00', Pedidos: '#,##0', 'Ticket Médio': '"R$" #,##0.00', '% da Meta': '0.0%' }
const soma = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h }
const valor = (expr, chaves, filtros) => {
  const h = soma(expr + JSON.stringify(chaves) + JSON.stringify(filtros))
  return /%/.test(expr) ? (h % 9000) / 10000 + 0.05 : /Pedidos/.test(expr) ? 100 + h % 900 : 10000 + h % 900000 + (h % 97) / 100
}
const nome = (c) => { const m = c.match(/^'(.+)'\[(.+)\]$/); return `${m[1]}[${m[2]}]` }
const linhas = (rows) => ({ results: [{ tables: [{ rows }] }] })

/** Respostas reais do Power BI para as consultas do plano, para as situações que também comparam com o Databricks. */
const igual = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
function daReferencia(q, reais) {
  for (const { dax, rows } of reais) {
    const r = canonico(dax)
    if (!r || !igual(r.chaves, q.chaves) || !igual(r.filtros.map((f) => f.condicao), q.filtros.map((f) => f.condicao))) continue
    const colunas = [...q.chaves.map((c) => r.chaves.indexOf(c)), ...q.medidas.map((m) => { const i = r.medidas.findIndex((x) => x.expr === m.expr); return i < 0 ? i : r.chaves.length + i })]
    if (colunas.every((i) => i >= 0)) return rows.map((l) => colunas.map((i) => l[i]))
  }
}

/** Catálogo: números que somam, feitos da soma de cada célula do mês. [Ticket Médio] não soma, como uma média de verdade. */
export const celula = (medida, mes, chaves) => 1000 + soma(`${medida}|${mes}|${chaves.join('|')}`) % 90000 + 0.25
const LISTAS = { "'Produtos'[Categoria]": ['Livros', 'Casa', 'Moda', 'Esporte', 'Jogos', 'Papelaria'], "'Lojas'[Região]": ['Norte', 'Sul', 'Leste'], "'Vendas'[Canal]": ['Loja', 'Site'] }
function catalogo(dax) {
  const medidas = [...dax.matchAll(/"m(\d+)", (.+?)(?=, "m|\n|$)/g)].map((m) => m[2]), [, a1, m1, a2, m2] = dax.match(/>= DATE\((\d+), (\d+), 1\).*< DATE\((\d+), (\d+), 1\)/).map(Number)
  const meses = []; for (let n = a1 * 12 + m1 - 1; n < a2 * 12 + m2 - 1; n++) meses.push(`${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`)
  const grupos = dax.match(/ROLLUPGROUP\((.*?)\), "total"/)?.[1].split(', ')
  const combinar = (gs) => gs.reduce((c, g) => c.flatMap((p) => LISTAS[g].map((x) => [...p, x])), [[]])
  // A célula é sempre produto, região e canal: agrupar por menos colunas soma as que faltam.
  const chaves = combinar(Object.keys(LISTAS)), posicao = (grupos ?? []).map((g) => Object.keys(LISTAS).indexOf(g))
  const de = (medida, ks) => meses.reduce((s, mes) => s + ks.reduce((t, k) => t + celula(medida, mes, k), 0), 0) * (/Ticket/.test(medida) ? 1 / ks.length : /Comiss/.test(medida) ? -1 : 1)
  const linha = (ks) => Object.fromEntries(medidas.map((m, i) => [`[m${i}]`, de(m, ks)]))
  return linhas([...(grupos ? combinar(grupos).map((k) => ({ ...Object.fromEntries(grupos.map((g, i) => [nome(g), k[i]])), '[total]': false, ...linha(chaves.filter((c) => posicao.every((p, i) => c[p] === k[i]))) })) : []), { ...Object.fromEntries((grupos ?? []).map((g) => [nome(g), null])), ...(grupos ? { '[total]': true } : {}), ...linha(chaves) }])
}

/** O mesmo pedido, escrito de qualquer jeito, recebe sempre o mesmo número. */
export function responder(dax, erro = '', reais = []) {
  if (erro === 'sem-info' && /INFO\./.test(dax)) return { error: { code: 'DatasetExecuteQueriesError', message: 'INFO não é aceita aqui' } }
  if (/MINX\(/.test(dax)) return linhas([/Calendario/.test(dax) ? { '[min]': '2023-05-02T00:00:00', '[max]': '2026-11-11T00:00:00' } : { '[min]': 'abr', '[max]': 'set' }])
  if (/^EVALUATE\nSUMMARIZECOLUMNS\([^]*>= DATE\(\d+, \d+, 1\) && .* < DATE\(\d+, \d+, 1\)[^]*"m0", /.test(dax)) return catalogo(dax)
  if (/INFO\.VIEW\.MEASURES/.test(dax)) return linhas(Object.entries(FORMATOS).map(([m, f]) => ({ '[medida]': m, '[formato]': f })))
  if (/INFO\.VIEW\.COLUMNS/.test(dax)) return linhas([{ '[tabela]': 'Calendario', '[coluna]': 'Mês', '[formato]': null, '[ordem]': 'Mês Ordem' }])
  if (/"valor"/.test(dax)) return linhas(MESES.map((v, i) => ({ '[valor]': v, '[ordem]': i + 1 })))
  if (/ROW\("min"/.test(dax)) return linhas([{ '[min]': '2026-01-01T00:00:00', '[max]': '2026-12-31T00:00:00' }])
  const q = canonico(dax)
  if (!q) return { error: { code: 'consulta não suportada pelo simulador' } }
  const achadas = daReferencia(q, reais)
  if (achadas) return linhas(achadas.map((l) => Object.fromEntries([...q.chaves.map(nome), ...q.medidas.map((m) => `[${m.nome}]`)].map((c, i) => [c, l[i]]))))
  let combinacoes = [[]]
  for (const c of q.chaves) {
    const lista = DOMINIOS[c].filter((x) => q.filtros.every((f) => f.colunas[0] !== c || !/IN\{/.test(f.condicao) || f.condicao.includes(`"${x}"`) !== f.condicao.startsWith('NOT(')))
    combinacoes = combinacoes.flatMap((p) => lista.map((x) => [...p, x]))
  }
  const filtros = q.filtros.map((f) => f.condicao).sort(), ordem = q.chaves.map((c, i) => [c, i]).sort()
  const r = linhas(combinacoes.map((k) => ({ ...Object.fromEntries(q.chaves.map((c, i) => [nome(c), k[i]])), ...Object.fromEntries(q.medidas.map((m) => [`[${m.nome}]`, valor(m.expr, ordem.map(([, i]) => k[i]), filtros)])) })))
  // Duas consultas para o mesmo visual que discordam: só a segunda escrita recebe o erro.
  if (erro === 'consulta' && /DEFINE/.test(dax) && !q.chaves.length && q.medidas.length === 1 && /\[Ticket Médio\]/.test(dax)) r.results[0].tables[0].rows[0]['[m0]'] += 1
  return r
}

const NO_ORIGINAL = {
  valor: `[...document.querySelectorAll('[data-visual="pedidos"] *')].find(e=>!e.children.length&&/^\\d+$/.test(e.textContent)).textContent='999999'`,
  cor: `document.querySelector('[data-visual="receita"]').style.background='#ffe08a'`,
  tabela: `[...document.querySelectorAll('[data-visual="lojas"] td')].find(e=>/^\\d+$/.test(e.textContent)).textContent='1'`,
  'linha-total': `document.querySelector('[data-visual="lojas"] tr.total td:last-child').textContent='R$ 1,00'`,
  formato: `for(const x of document.querySelectorAll('[data-visual="lojas"] td'))if(/R\\$/.test(x.textContent))x.textContent=x.textContent.replace(/,\\d+$/,'')`,
}
const NA_REPLICA = { replica: `document.querySelector('[data-visual="titulo"]').style.background='#ffd0d0'` }

/** A página publicada, na situação pedida. */
export function desenhar(resultados, modelo, { pagina: paginaId, cenario, papel }, erro, reais) {
  const ler = (nome) => JSON.parse(readFileSync(join(resultados, nome), 'utf8'))
  const plano = ler('plano-visual.json'), rel = ler('relatorio.json'), pagina = plano.paginas.find((p) => p.id === paginaId), c = pagina.cenarios.find((x) => x.id === cenario)
  rel.paginaInicial = paginaId
  if (c.selecoes) rel.selecoes = c.selecoes
  if (c.marcador) for (const v of rel.paginas.find((p) => p.id === paginaId).visuais) if (v.id in c.visivel) v.oculto = !c.visivel[v.id]
  const respostas = Object.fromEntries([...pagina.html[c.dados].map((id) => [id, plano.consultas[id]]), ...plano.consultasModelo.map((x) => [x.id, x.dax]), ['ordem:Calendario|Mês', '"valor"']].map(([id, dax]) => [id, responder(dax, '', reais)]))
  const mudanca = (papel === 'original' ? NO_ORIGINAL : NA_REPLICA)[erro] ?? ''
  return montarHtml(modelo, rel, respostas).replace('</head>', () => '<style>.barra{display:none!important}</style></head>')
    .replace('</body>', () => `<script>const pronto=()=>document.querySelector('.pagina')?setTimeout(()=>{try{${mudanca}}catch(e){}parent.postMessage('desenhado','*')},900):setTimeout(pronto,50);pronto()</script></body>`)
}
