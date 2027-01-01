// Catálogo de relatórios: modelos prontos, modernos, abertos com os números do modelo publicado. Fica separado da versão fiel, que é a comparada com o Power BI.
// A pessoa diz na tela qual campo é a receita, o produto e assim por diante; o kit lê os totais por mês e confere se as partes somam o total do próprio Power BI.
import { strToU8, zipSync } from 'fflate'
import type { PowerBIReportSpec } from '@app/shared/powerbi'
import { el, lista, tela, type Campo, type Item } from './telas'
import { agrupar } from './visual/catalogo/base.js'
import { colunaResposta, lerResposta } from './visual/motor.js'

type Json = Record<string, any>
type Tabelas = PowerBIReportSpec['model']['tables']
/** `id` é o campo escrito em DAX: 'Tabela'[Coluna], [Medida] ou SUM('Tabela'[Coluna]). */
export interface CampoDoModelo { id: string; nome: string; tabela: string; medida: boolean; data?: boolean }
export type Mapa = Record<string, string>
export interface DadosDoCatalogo { nome: string; lidoEm: string; nomes: Record<string, string>; meses: string[]; linhas: Json[]; avisos: string[]; /** Filtros gravados no relatório, que o catálogo não aplica. */ filtros: string[] }

const MESES = 24
const GRUPOS = ['produto', 'regiao', 'canal'], VALORES = ['rec', 'per', 'com', 'des', 'meta']
const PAPEIS: [string, string, boolean, string][] = [
  ['mes', 'Data', true, 'Uma coluna do tipo data, de preferência a da tabela de calendário.'], ['rec', 'Receita ou prêmio', true, 'O valor principal dos relatórios.'], ['produto', 'Produto ou ramo', true, ''],
  ['regiao', 'Região', false, ''], ['canal', 'Canal', false, ''],
  ['per', 'Perdas ou sinistros', false, 'Abre o modelo de risco.'], ['com', 'Comissões', false, ''], ['des', 'Despesas', false, 'Com perdas, comissões e despesas, abrem também a ponte do resultado, o caminho do dinheiro e a simulação.'], ['meta', 'Meta', false, 'Em valor, não em percentual.'],
]
const PISTAS: Record<string, RegExp[]> = {
  mes: [/^data$/, /^(dt|data)\b/, /\bdata\b/], rec: [/premio ganho/, /premio|receita|faturamento/, /vendas|valor/], produto: [/\bramo\b/, /categoria/, /produto/, /linha|carteira/], regiao: [/regiao/, /\buf\b|estado|filial|sucursal/], canal: [/canal/, /corretor|origem/],
  per: [/sinistro/, /perda|inadimpl/], com: [/comiss|comercializ/], des: [/despesa/, /custo/], meta: [/\bmeta\b/, /orcad|orcamento/],
}
/** Taxas, médias e contagens não somam: nunca são sugeridas como valor. */
const NAO_SOMA = /%|\b(taxa|indice|media|medio|ticket|percentual|participacao|variacao|qtd|quantidade|numero|ranking|acumulado|anterior|ly|ytd)\b/

const limpa = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const coluna = (tabela: string, campo: string) => `'${tabela.replaceAll("'", "''")}'[${campo.replaceAll(']', ']]')}]`
const nomeDe = (id: string) => id.match(/\[((?:[^\]]|\]\])+)\]\)?$/)?.[1]?.replaceAll(']]', ']') ?? id

/** Os campos que o relatório usa e, se o modelo foi lido, também os outros. */
export function camposDisponiveis(relatorio: Json | undefined, tabelas: Tabelas = []): CampoDoModelo[] {
  const saida = new Map<string, CampoDoModelo>(), juntar = (c: CampoDoModelo) => { const x = saida.get(c.id); saida.set(c.id, { ...c, data: c.data || x?.data }) }
  const parametros = relatorio?.opcoesParametro ?? {}
  for (const g of relatorio?.paginas ?? []) for (const v of g.visuais) for (const c of Object.values(v.papeis ?? {}).flat() as Json[]) {
    if (!c?.campo || (c.tabela && c.tabela in parametros)) continue
    if (c.tipo === 'coluna') juntar({ id: coluna(c.tabela, c.campo), nome: c.campo, tabela: c.tabela, medida: false, data: v.tipo === 'slicer' && v.definidos?.data?.mode === 'Between' })
    else if (c.tipo === 'medida') juntar({ id: `[${c.campo.replaceAll(']', ']]')}]`, nome: c.campo, tabela: c.tabela ?? '', medida: true })
    else if (c.funcao === 'SUM') juntar({ id: `SUM(${coluna(c.tabela, c.campo)})`, nome: `Soma de ${c.campo}`, tabela: c.tabela, medida: true })
  }
  for (const t of tabelas) {
    for (const m of t.measures) juntar({ id: `[${m.name.replaceAll(']', ']]')}]`, nome: m.name, tabela: t.name, medida: true })
    for (const c of t.columns) juntar({ id: coluna(t.name, c.name), nome: c.name, tabela: t.name, medida: false, data: /date/i.test(c.dataType) })
  }
  return [...saida.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.tabela.localeCompare(b.tabela, 'pt-BR'))
}

/** Filtros do relatório, das páginas e das segmentações. Os números do catálogo vêm do modelo, sem eles, e podem não bater com o que a pessoa vê no Power BI. */
export const filtrosGravados = (contexto: PowerBIReportSpec['filterContext'] = []) => [...new Set(contexto.filter((f) => f.scope !== 'visual').map((f) => f.description))]
export const avisoDeFiltros = (filtros: string[]) => `Os números são do modelo, sem os filtros gravados no relatório, e podem ser diferentes dos que aparecem nele. ${filtros.length === 1 ? 'Filtro' : 'Filtros'} que não ${filtros.length === 1 ? 'vale' : 'valem'} aqui: ${filtros.slice(0, 6).join('; ')}${filtros.length > 6 ? `; e mais ${filtros.length - 6}` : ''}.`

export function sugerir(campos: CampoDoModelo[]): Mapa {
  const mapa: Mapa = {}, usados = new Set<string>()
  for (const [papel] of PAPEIS) {
    const servem = campos.filter((c) => c.medida === VALORES.includes(papel) && !usados.has(c.id) && (!c.medida || !NAO_SOMA.test(limpa(c.nome))) && (papel !== 'mes' || c.data !== false))
      // Entre datas de mesmo nome, a do calendário.
      .sort((a, b) => papel === 'mes' ? Number(/calend|date|tempo/.test(limpa(b.tabela))) - Number(/calend|date|tempo/.test(limpa(a.tabela))) : 0)
    const achado = PISTAS[papel]!.map((p) => servem.find((c) => p.test(limpa(c.nome)))).find(Boolean)
    if (achado) { mapa[papel] = achado.id; usados.add(achado.id) }
  }
  return mapa
}

/** O que foi digitado vira DAX de leitura, e nada além do nome de um campo passa. */
export function lerCampo(texto: string, medida: boolean): string {
  const t = texto.trim(), c = t.match(/^'?((?:[^'[\]]|'')+?)'?\[((?:[^\]]|\]\])+)\]$/), soma = t.match(/^SUM\((.+)\)$/i)
  if (medida) {
    if (/^\[(?:[^\]]|\]\])+\]$/.test(t)) return t
    const dentro = soma ? soma[1]! : c ? t : ''
    if (dentro) return `SUM(${lerCampo(dentro, false)})`
    throw new Error(`Não entendi "${t}". Escreva a medida entre colchetes, como [Receita].`)
  }
  if (!c) throw new Error(`Não entendi "${t}". Escreva a tabela e a coluna, como Calendario[Data].`)
  return coluna(c[1]!.replaceAll("''", "'"), c[2]!.replaceAll(']]', ']'))
}

const dia = (ano: number, mes: number) => `DATE(${ano}, ${mes}, 1)`
const periodo = (c: string, [a, m]: number[], quantos: number) => { const f = new Date(Date.UTC(a!, m! - 1 + quantos, 1)); return `FILTER(KEEPFILTERS(VALUES(${c})), ${c} >= ${dia(a!, m!)} && ${c} < ${dia(f.getUTCFullYear(), f.getUTCMonth() + 1)})` }

/** Lê até 24 meses. Uma consulta por mês, e cada uma traz junto o total que o Power BI calcula para aquele mês. */
export async function lerDados(nome: string, mapa: Mapa, consultar: (dax: string) => Promise<Json>, passo: (t: string) => void): Promise<DadosDoCatalogo> {
  const pedir = async (dax: string): Promise<Json[]> => { const r = lerResposta(await consultar(dax)); if (r.erro) throw new Error(`O Power BI recusou a consulta: ${r.erro}`); return r.linhas! }
  const data = mapa.mes!, grupos = GRUPOS.filter((g) => mapa[g]), valores = VALORES.filter((v) => mapa[v]), avisos: string[] = []
  const nomes = Object.fromEntries(Object.entries(mapa).filter(([, id]) => id).map(([k, id]) => [k, nomeDe(id)]))
  passo(`${nome}: procurando o período com dados`)
  const comValor = `FILTER(VALUES(${data}), CALCULATE(${mapa.rec}) <> 0)`
  const [limites] = await pedir(`EVALUATE ROW("min", MINX(${comValor}, ${data}), "max", MAXX(${comValor}, ${data}))`)
  const de = String(limites?.['[min]'] ?? ''), ate = String(limites?.['[max]'] ?? '')
  if (!limites?.['[max]']) throw new Error(`${nomes.rec} não tem nenhum valor por ${nomes.mes}. Confira os dois campos.`)
  if (!/^\d{4}-\d\d-\d\d/.test(de) || !/^\d{4}-\d\d-\d\d/.test(ate)) throw new Error(`${nomes.mes} não é uma coluna de data. Escolha uma coluna do tipo data.`)
  const conta = (d: string) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1, fim = conta(ate), inicio = Math.max(conta(de), fim - MESES + 1)
  const mesDe = (n: number) => [Math.floor(n / 12), n % 12 + 1], texto = (n: number) => mesDe(n).map((x) => String(x).padStart(2, '0')).join('-')
  const medidas = valores.map((v, i) => `"m${i}", ${mapa[v]}`).join(', '), linhas: Json[] = [], soma = valores.map(() => 0)
  const ler = (l: Json) => valores.map((_, i) => Number(l[`[m${i}]`] ?? 0))
  const confere = (partes: number[], total: number[], onde: string) => valores.forEach((v, i) => {
    if (Math.abs(partes[i]! - total[i]!) > Math.max(0.01, Math.abs(total[i]!) * 1e-6)) throw new Error(`${nomes[v]} não pode ser somada: as partes dão ${partes[i]!.toLocaleString('pt-BR')} e o Power BI mostra ${total[i]!.toLocaleString('pt-BR')} ${onde}. Escolha uma medida que soma, e não média, taxa ou contagem de itens distintos.`)
  })
  for (let n = inicio; n <= fim; n++) {
    passo(`${nome}: lendo ${texto(n)} (${n - inicio + 1} de ${fim - inicio + 1} meses)`)
    const r = await pedir(`EVALUATE\nSUMMARIZECOLUMNS(\n  ROLLUPADDISSUBTOTAL(ROLLUPGROUP(${grupos.map((g) => mapa[g]).join(', ')}), "total"),\n  ${periodo(data, mesDe(n), 1)},\n  ${medidas}\n)`)
    if (!r.length) continue
    const total = r.find((l) => l['[total]'] === true), partes = r.filter((l) => l['[total]'] !== true)
    if (!total) throw new Error('O Power BI não devolveu o total do mês, então os números não podem ser conferidos.')
    confere(valores.map((_, i) => partes.reduce((s, l) => s + ler(l)[i]!, 0)), ler(total), `em ${texto(n)}`)
    ler(total).forEach((x, i) => { soma[i]! += x })
    for (const l of partes) { const x = ler(l); linhas.push({ mes: texto(n), ...Object.fromEntries(GRUPOS.map((g) => [g, mapa[g] ? String(l[colunaResposta(mapa[g]!)] ?? '').trim() || '(Em branco)' : 'Todos'])), ...Object.fromEntries(VALORES.map((v) => [v, mapa[v] ? x[valores.indexOf(v)] : 0])) }) }
  }
  passo(`${nome}: conferindo o total`)
  const [geral] = await pedir(`EVALUATE\nSUMMARIZECOLUMNS(\n  ${periodo(data, mesDe(inicio), fim - inicio + 1)},\n  ${medidas}\n)`)
  confere(soma, ler(geral ?? {}), 'no período todo')
  // Há modelos que guardam o que sai como número negativo.
  for (const v of ['per', 'com', 'des']) if (mapa[v] && soma[valores.indexOf(v)]! < 0) { for (const l of linhas) l[v] = -l[v]; avisos.push(`${nomes[v]} vem negativo no Power BI e aparece aqui com o sinal trocado.`) }
  if (conta(de) < inicio) avisos.push(`Só os últimos ${MESES} meses foram lidos.`)
  const ultimo = new Date(Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7), 0)).getUTCDate()
  if (+ate.slice(8, 10) < ultimo) avisos.push(`O último mês vai só até ${ate.slice(8, 10)}/${ate.slice(5, 7)}/${ate.slice(0, 4)}: a comparação com o período anterior fica menor do que seria com o mês completo.`)
  const agrupado = agrupar(linhas) as { linhas: Json[]; juntados: string[] }
  if (agrupado.juntados.length) avisos.push(`Em ${agrupado.juntados.map((g) => nomes[g]).join(' e ')}, aparecem os quatro maiores, e os outros estão somados em "Outros".`)
  return { nome, lidoEm: new Date().toISOString(), nomes, meses: Array.from({ length: fim - inicio + 1 }, (_, i) => texto(inicio + i)), linhas: agrupado.linhas, avisos, filtros: [] }
}

/** Pergunta os campos e já lê os números: uma medida que não serve é recusada aqui, com a tela ainda aberta. */
export async function telaCatalogo(nome: string, campos: CampoDoModelo[], filtros: string[], antes: Mapa, lembrar: (m: Mapa) => Promise<unknown>, ler: (m: Mapa) => Promise<DadosDoCatalogo>): Promise<DadosDoCatalogo | undefined> {
  const padrao = { ...sugerir(campos), ...antes }
  const item = (c: CampoDoModelo): Item => ({ id: c.id, nome: c.nome, detalhe: c.tabela })
  const entradas = PAPEIS.map(([papel, rotulo, obrigatorio, ajuda]) => {
    const medida = VALORES.includes(papel), itens = campos.filter((c) => c.medida === medida && (papel !== 'mes' || c.data || !campos.some((x) => x.data)))
    return [papel, rotulo, obrigatorio, lista(rotulo, itens.map(item), padrao[papel] ?? '', { fixos: [{ id: '', nome: obrigatorio ? 'Escolha' : 'Não tem' }], digitar: `${rotulo}: ${medida ? '[Medida]' : 'Tabela[Coluna]'}`, ajuda })] as const
  }) as (readonly [string, string, boolean, Campo<string>])[]
  return tela<DadosDoCatalogo | undefined>(`Catálogo de ${nome}: o que é cada campo?`, [
    el('p', {}, 'O catálogo abre modelos de relatório prontos com os números deste. Confira o que o kit sugeriu. O que não tiver pode ficar em "Não tem": os modelos que dependem disso ficam indisponíveis.'), ...(filtros.length ? [el('p', {}, avisoDeFiltros(filtros))] : []), ...entradas.map(([, , , c]) => c.no),
  ], [
    { nome: 'Criar o catálogo', enquanto: 'Lendo os números no Power BI. Leva até um minuto.', fazer: async () => {
      const mapa: Mapa = {}
      for (const [papel, rotulo, obrigatorio, c] of entradas) {
        const v = c.valor()
        if (!v && obrigatorio) throw new Error(`Escolha o campo de ${rotulo.toLowerCase()}.`)
        if (v) mapa[papel] = lerCampo(v, VALORES.includes(papel))
      }
      const repetido = Object.entries(mapa).find(([k, v]) => Object.entries(mapa).some(([x, y]) => x !== k && y === v))
      if (repetido) throw new Error(`${nomeDe(repetido[1])} foi escolhido em dois lugares.`)
      const dados = { ...await ler(mapa), filtros }
      // O "Não tem" também é resposta: sem ele, a sugestão voltaria na próxima vez.
      await lembrar(Object.fromEntries(PAPEIS.map(([papel]) => [papel, mapa[papel] ?? ''])))
      return dados
    } },
    { nome: 'Seguir sem o catálogo', fazer: () => undefined },
  ])
}

/** A página que abre com dois cliques e o mesmo código como projeto React. */
export async function montarCatalogo(dados: DadosDoCatalogo): Promise<{ html: string; projeto: Uint8Array }> {
  const modelo = await (await fetch('catalogo-modelo.html')).text(), projeto: Record<string, string> = await (await fetch('projeto-catalogo.json')).json()
  projeto['dados/catalogo.json'] = JSON.stringify(dados)
  return {
    html: modelo.replace('<!--dados-->', () => `<script type="application/json" id="catalogo">${JSON.stringify(dados).replaceAll('<', '\\u003c')}</script>`),
    projeto: zipSync(Object.fromEntries(Object.entries(projeto).map(([n, t]) => [`catalogo-react/${n}`, strToU8(t)]))),
  }
}
