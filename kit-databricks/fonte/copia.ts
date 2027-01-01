// Recria o relatório a partir do PBIX, como projeto do Power BI Desktop e como página HTML, e pede a comparação da tela com o original.
import type { PowerBIReportSpec } from '@app/shared/powerbi'
import { strToU8, zipSync } from 'fflate'
import { lerResposta } from './visual/motor.js'
import { converterRelatorio } from './visual/converter.js'
import { montarHtml } from './visual/pagina-html.js'
import { montarPlano, montarReplica, type Replica } from './visual/plano'
import { consultaOrdem } from './visual/react/dax.js'

type Json = Record<string, any>
export interface Publicado { id: string; name: string; embedUrl: string }
/** O que a pessoa escolheu na tela. Sem `original`, só os arquivos são criados. */
export interface Comparacao { original?: Publicado; replica?: Publicado; analisador?: Json; periodo: boolean }
export interface Copia { avisos: string[]; replica?: Replica; html: boolean; trabalho?: Json }

interface Pedido {
  id: string; nome: string; area: string; modelo: string; semNumeros: boolean
  arquivo: { nome: string; dados: Uint8Array; /** Vieram só as páginas de um PBIX grande. */ semDados?: boolean; partes: Record<string, Uint8Array> }
  comparacao: Comparacao
  /** As tabelas do modelo, se a definição dele puder ser lida. */
  definicao: () => Promise<PowerBIReportSpec['model']['tables'] | undefined>
}
interface Ajuda {
  api: (nome: string, corpo?: Json) => Promise<{ codigo: number; json: Json }>
  salvar: (arquivo: string, conteudo: unknown) => Promise<void>
  gravar: (arquivo: string, dados: Uint8Array) => Promise<void>
  passo: (texto: string) => void
}

/** Pergunta tudo ao modelo uma vez. As respostas servem para o HTML e para a comparação. */
async function perguntar(p: Pedido, plano: Json, a: Ajuda, avisos: string[]): Promise<Record<string, Json>> {
  const brutas: Record<string, Json> = {}
  const pedir = async (id: string, dax: string) => { brutas[id] = (await a.api('consulta', { area: p.area, modelo: p.modelo, dax }).catch((e) => ({ json: { error: { message: String(e?.message ?? e) } } }))).json }
  const ids = Object.keys(plano.consultas)
  for (const [i, id] of ids.entries()) {
    a.passo(`${p.nome}: lendo os números do relatório (${i + 1} de ${ids.length})`)
    await pedir(id, plano.consultas[id])
    // Se as primeiras falham todas, o problema é de acesso, e não de uma consulta.
    if (i === 3 && ids.slice(0, 4).every((x) => lerResposta(brutas[x]).erro)) throw new Error(`O Power BI não respondeu às consultas do relatório: ${lerResposta(brutas[id]).erro}`)
  }
  // Formatos e ordem das colunas, que o HTML usa para escrever e ordenar como o original.
  for (const c of plano.consultasModelo) await pedir(c.id, c.dax)
  // O serviço pode recusar essas perguntas. A definição do modelo tem a mesma informação.
  if (plano.consultasModelo.some((c: Json) => lerResposta(brutas[c.id]).erro)) {
    const tabelas = await p.definicao().catch(() => undefined)
    if (tabelas) {
      const resposta = (rows: Json[]) => ({ results: [{ tables: [{ rows }] }] })
      brutas['modelo:medidas'] = resposta(tabelas.flatMap((t) => t.measures.map((m) => ({ '[medida]': m.name, '[formato]': m.formatString ?? null }))))
      brutas['modelo:colunas'] = resposta(tabelas.flatMap((t) => t.columns.map((c) => ({ '[tabela]': t.name, '[coluna]': c.name, '[formato]': c.formatString ?? null, '[ordem]': c.sortByColumn ?? null }))))
    } else avisos.push('O Power BI não informou o formato das medidas nem a ordem das colunas. O HTML os deduz pelo nome, então a escrita dos números e a ordem dos itens podem diferir do original.')
  }
  const colunas: Json[] = lerResposta(brutas['modelo:colunas']).linhas ?? []
  for (const c of plano.ordenaveis) {
    const ordem = colunas.find((l) => l['[tabela]'] === c.tabela && l['[coluna]'] === c.campo)?.['[ordem]']
    if (ordem) await pedir(`ordem:${c.tabela}|${c.campo}`, consultaOrdem(c, ordem))
  }
  return brutas
}

export async function copiar(p: Pedido, a: Ajuda): Promise<Copia> {
  const saida: Copia = { avisos: [], html: false }
  a.passo(`${p.nome}: recriando o relatório`)
  if (p.arquivo.semDados) saida.avisos.push('A réplica do Power BI não foi criada, porque o PBIX é grande e o kit leu só as páginas dele. Ela sai no app, com o comando powerbi:extrair.')
  else if (!/\.zip$/i.test(p.arquivo.nome)) {
    try {
      saida.replica = montarReplica(p.arquivo.dados, p.arquivo.nome)
      saida.avisos.push(...saida.replica.avisos)
      await a.gravar(`${p.id}/replica-power-bi.zip`, saida.replica.zip)
    } catch (e) { saida.avisos.push(`A réplica do Power BI não foi criada: ${e instanceof Error ? e.message : e}`) }
  } else saida.avisos.push('O arquivo já é um projeto do Power BI. Não há réplica para criar: ele mesmo pode ser aberto no Power BI Desktop.')

  if (!Object.keys(p.arquivo.partes).some((n) => n === 'Report/definition/report.json')) {
    saida.avisos.push('A versão em HTML não foi criada, porque o relatório está no formato antigo. Abra a réplica no Power BI Desktop, salve como PBIX no formato novo (PBIR) e rode o kit com esse arquivo.')
    return saida
  }
  const { relatorio, avisos } = converterRelatorio(p.arquivo.partes, p.id, p.nome) as { relatorio: Json; avisos: string[] }
  saida.avisos.push(...avisos)
  const fora = relatorio.paginas.flatMap((g: Json) => g.visuais.filter((v: Json) => v.impedido).map((v: Json) => `${g.nome}: ${v.impedido}`))
  if (fora.length) saida.avisos.push(`${fora.length} visual(is) ficaram sem desenho no HTML. ${[...new Set(fora)].slice(0, 6).join('; ')}.`)
  const modelo = await (await fetch('relatorio-modelo.html')).text()
  await a.salvar(`${p.id}/relatorio.json`, JSON.stringify(relatorio))
  let brutas: Record<string, Json> = {}
  const plano = { ...montarPlano(relatorio, p.arquivo.dados, p.arquivo.nome), replica: saida.replica?.definicao ?? null }
  if (p.semNumeros) saida.avisos.push('O HTML ficou sem números, porque o modelo publicado não foi localizado.')
  else try { brutas = await perguntar(p, plano, a, saida.avisos) } catch (e) { saida.avisos.push(`O HTML ficou sem números. ${e instanceof Error ? e.message : e}`) }
  const comNumeros = Object.keys(brutas).length > 0
  await a.salvar(`${p.id}/relatorio-em-html.html`, montarHtml(modelo, relatorio, brutas))
  saida.html = true
  // Mesmos componentes e mesmos números da versão em HTML, que é a comparada com o original.
  const projeto: Record<string, string> = await (await fetch('projeto-react.json')).json()
  projeto['dados/relatorio.json'] = `${JSON.stringify(relatorio, null, 1)}\n`
  if (comNumeros) projeto['dados/numeros.json'] = JSON.stringify({ atualizadoEm: new Date().toISOString(), resultados: brutas })
  await a.gravar(`${p.id}/projeto-react.zip`, zipSync(Object.fromEntries(Object.entries(projeto).map(([n, t]) => [`projeto-react/${n}`, strToU8(t)]))))
  if (!p.comparacao.original) return saida
  if (!comNumeros) { saida.avisos.push('A comparação da tela não foi feita, porque ela depende dos números do modelo.'); return saida }
  await a.salvar(`${p.id}/plano-visual.json`, JSON.stringify({ ...plano, area: p.area, modelo: p.modelo, avisos: saida.avisos }))
  await a.salvar(`${p.id}/valores-visual.json`, JSON.stringify(brutas))
  saida.trabalho = { id: p.id, ...p.comparacao }
  return saida
}
