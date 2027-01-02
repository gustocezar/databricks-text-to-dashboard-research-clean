// Diz em que passo da entrega cada relatório está, lendo só os resultados que o kit gravou.
//   npm run powerbi:conferir -- --resultados ../kit-databricks/resultados
// Mostra contagens, códigos e nomes de funções, e nunca nomes de relatório, medida, tabela ou visual, nem valores.
// Não usa pacotes: roda só com o Node, sem `npm ci`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

export const EXECUCAO = /^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d$/
// Só nomes desta lista saem na tela: um motivo pode citar uma medida ou uma tabela da empresa.
const FUNCOES = new Set(('ADDCOLUMNS ALL ALLCROSSFILTERED ALLEXCEPT ALLNOBLANKROW ALLSELECTED AVERAGE AVERAGEX CALCULATE CALCULATETABLE CALENDAR CALENDARAUTO CONCATENATEX COUNTROWS CROSSFILTER CROSSJOIN DATEADD DATEDIFF DATESBETWEEN DATESINPERIOD DATESMTD DATESQTD DATESYTD DISTINCTCOUNT DIVIDE EARLIER EOMONTH EXCEPT FILTER FIRSTDATE FORMAT GENERATE HASONEFILTER HASONEVALUE IFERROR INTERSECT ISFILTERED ISCROSSFILTERED ISINSCOPE KEEPFILTERS LASTDATE LASTNONBLANK LOOKUPVALUE MAXX MEDIAN MINX NATURALINNERJOIN NEXTMONTH OFFSET PARALLELPERIOD PATH PERCENTILEX PREVIOUSDAY PREVIOUSMONTH PREVIOUSQUARTER PREVIOUSYEAR RANKX RELATED RELATEDTABLE REMOVEFILTERS SAMEPERIODLASTYEAR SELECTEDVALUE SUBSTITUTEWITHINDEX SUMMARIZE SUMMARIZECOLUMNS SUMX SWITCH TODAY TOPN TOTALMTD TOTALQTD TOTALYTD TREATAS UNICHAR UNION USERELATIONSHIP VALUES WINDOW ' +
  'DateTime.LocalNow Date.From List.Dates List.Generate Table.AddColumn Table.Buffer Table.Combine Table.Distinct Table.ExpandTableColumn Table.FillDown Table.Group Table.Join Table.NestedJoin Table.Pivot Table.RemoveColumns Table.RenameColumns Table.ReplaceValue Table.SelectColumns Table.SelectRows Table.Sort Table.SplitColumn Table.TransformColumnTypes Table.TransformColumns Table.UnpivotOtherColumns Value.NativeQuery').split(' '))

export function funcoes(motivos) {
  const vezes = new Map()
  for (const motivo of motivos) for (const nome of new Set(String(motivo ?? '').match(/[A-Za-z]+(?:\.[A-Za-z]+)?/g))) if (FUNCOES.has(nome)) vezes.set(nome, (vezes.get(nome) ?? 0) + 1)
  return [...vezes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([nome, n]) => `${nome} (${n})`).join(', ')
}

const conta = (itens, teste) => itens.filter(teste).length
const pior = (estados) => estados.includes('diverge') ? 'diverge' : estados.every((e) => e === 'ok') && estados.length ? 'ok' : 'falta'

/** Os passos de um relatório, na ordem em que precisam ser resolvidos. `estado`: ok, corrigir, falta ou aviso. */
export function conferirRelatorio(pasta) {
  const tem = (nome) => existsSync(join(pasta, nome))
  const ler = (nome) => {
    if (!tem(nome)) return null
    try { return JSON.parse(readFileSync(join(pasta, nome), 'utf8').replace(/^\uFEFF/, '')) } catch { throw new Error(`${nome} está cortado ou estragado. Rode o kit de novo.`) }
  }
  const plano = ler('plano.json'), evidencia = ler('evidencia.json'), parcial = ler('parcial.json'), tela = ler('comparacao-visual.json'), prova = ler('prova-por-visual.json')
  const passos = [], passo = (nome, estado, detalhe, acao = '') => passos.push({ nome, estado, detalhe, acao })

  if (!plano) passo('Modelo lido', 'falta', tem('pedido-ao-administrador.md') ? 'o Fabric não entregou o modelo' : 'a conversão não rodou', tem('pedido-ao-administrador.md') ? 'Entregar pedido-ao-administrador.md a quem administra o modelo, ou escolher na tela o arquivo do modelo.' : 'Rodar o kit e marcar também a conversão para o Databricks.')
  else {
    const campos = plano.missingFields?.length ?? 0
    passo('Mesma versão do relatório e do modelo', campos ? 'corrigir' : 'ok', campos ? `${campos} campo(s) do relatório não existem no modelo` : `relatório ${plano.source?.report ?? '?'}, modelo ${plano.source?.model ?? '?'}`, 'Confirmar com o responsável qual arquivo vale. Não trocar campo por nome parecido nem criar relacionamento.')
    // Os recortes extras de cada medida (`measure`) não estão no relatório: alguns ficam sem tradução de propósito e não prendem a entrega.
    const doRelatorio = plano.checks.filter((c) => c.kind !== 'measure')
    const medidas = plano.measures.filter((m) => m.status === 'not-converted'), consultas = doRelatorio.filter((c) => !c.sql), visuais = plano.visuals.filter((v) => v.reason), tabelas = plano.tables.filter((t) => t.reason), visoes = plano.baseViews.filter((v) => v.reason)
    const faltam = medidas.length + consultas.length + visuais.length + tabelas.length + visoes.length
    const citadas = funcoes([...medidas, ...consultas, ...visuais, ...tabelas, ...visoes].map((x) => x.reason))
    passo('Tudo convertido', faltam ? 'corrigir' : doRelatorio.length ? 'ok' : 'falta', faltam ? `sem tradução: ${medidas.length} de ${plano.measures.length} medidas, ${consultas.length} de ${doRelatorio.length} consultas dos visuais, ${visuais.length} visuais, ${tabelas.length} tabelas, ${visoes.length} visões${citadas ? `. Funções citadas nos motivos: ${citadas}` : ''}` : `${plano.measures.length} medidas e ${doRelatorio.length} consultas dos visuais`, 'Ver nao-converte.md. Reproduzir cada forma com dados fictícios, corrigir o conversor com teste e rodar o kit de novo.')

    const rota = (nome) => (evidencia?.outcomes ?? []).map((o) => o.routes[nome]).filter((r) => r.status !== 'not-converted')
    const resumo = (r) => `${conta(r, (x) => x.status === 'passed')} iguais, ${conta(r, (x) => x.status === 'divergent')} diferentes, ${conta(r, (x) => x.status === 'pending')} não conferidas`
    const estado = (r) => r.some((x) => x.status === 'divergent') ? 'corrigir' : !r.length || r.some((x) => x.status === 'pending') ? 'falta' : 'ok'
    const sql = rota('sql'), parou = parcial?.concluido === false
    passo('Databricks igual ao Power BI', parou && estado(sql) !== 'corrigir' ? 'falta' : estado(sql), `${resumo(sql)}${parou ? '. A execução parou antes do fim' : ''}`, estado(sql) === 'corrigir' ? 'Abrir relatorio.html, conferir data da atualização, filtros e origem, e só depois a tradução.' : parou ? 'Rodar o kit de novo com "Continuar de onde a última execução parou" marcado.' : 'Ver o motivo de cada consulta em relatorio.html: acesso, limite ou erro.')
    const metrica = rota('metricView'), genie = rota('genie')
    if (metrica.length) passo('Metric view igual ao Power BI', estado(metrica), resumo(metrica), 'Criar as visões depende de autorização. Com elas criadas, rodar o kit de novo.')
    if (genie.length) passo('Genie igual ao Power BI', estado(genie) === 'falta' ? 'aviso' : estado(genie), `${resumo(genie)}${estado(genie) === 'falta' ? '. Não impede a entrega do relatório' : ''}`, 'Conferir o filtro e o selo da resposta diferente antes de liberar a Genie.')
  }

  const arquivos = [['replica-power-bi.zip', 'réplica'], ['relatorio-em-html.html', 'HTML'], ['projeto-react.zip', 'React']], ausentes = arquivos.filter(([nome]) => !tem(nome)).map(([, rotulo]) => rotulo)
  passo('Réplica, HTML e React criados', ausentes.length ? 'falta' : 'ok', ausentes.length ? `faltam: ${ausentes.join(', ')}` : 'os três arquivos existem', 'Rodar o kit e marcar também "Recriar o relatório".')

  const porVisual = new Map(), itens = tela?.itens ?? []
  for (const i of itens) porVisual.set(`${i.paginaId}/${i.id}`, [...porVisual.get(`${i.paginaId}/${i.id}`) ?? [], i])
  const daTela = [...porVisual.values()].map((x) => pior(x.map((i) => i.parecer.estado)))
  const semReplica = itens.length > 0 && !itens.some((i) => i.caminhos.imagemReplica)
  passo('Tela igual à do original', daTela.includes('diverge') ? 'corrigir' : !daTela.length || daTela.includes('falta') || semReplica ? 'falta' : 'ok',
    daTela.length ? `${conta(daTela, (e) => e === 'ok')} visuais iguais, ${conta(daTela, (e) => e === 'diverge')} diferentes, ${conta(daTela, (e) => e === 'falta')} não conferidos${semReplica ? '. A réplica publicada não foi comparada' : ''}` : 'a comparação da tela não rodou',
    semReplica && !daTela.includes('diverge') ? 'Só o responsável decide publicar a réplica, sempre com outro nome. Publicada, rodar o kit com ela escolhida; sem publicar, retirar a réplica do escopo da tela por escrito.' : 'Ver comparacao-visual.html. Visual que o HTML não desenha: criar o tipo ou retirar do escopo por escrito.')

  const provas = (prova?.visuals ?? []).map((v) => v.status)
  passo('Prova por visual', provas.includes('diverge') ? 'corrigir' : !provas.length || provas.includes('falta') ? 'falta' : 'ok', provas.length ? `${conta(provas, (e) => e === 'ok')} de ${provas.length} aprovados` : 'não existe', provas.length ? 'Resolver os passos acima e rodar as duas comparações na mesma execução.' : 'Rodar a conversão e a comparação da tela na mesma execução.')
  return { plano: plano?.id, passos, proximo: passos.find((p) => p.estado === 'corrigir' || p.estado === 'falta') }
}

/** A execução mais recente de cada relatório. As anteriores não completam a última. */
export function conferirEntrega(resultados) {
  const raiz = resolve(resultados)
  if (!existsSync(raiz)) throw new Error('Ainda não há pasta de resultados. Antes da primeira execução do kit, isso é esperado e não é falha de instalação. Siga o roteiro até rodar o kit, ou informe --resultados se ela estiver em outro lugar.')
  const ultimas = new Map()
  for (const execucao of readdirSync(raiz).filter((n) => EXECUCAO.test(n)).sort()) for (const nome of readdirSync(join(raiz, execucao))) if (statSync(join(raiz, execucao, nome)).isDirectory()) ultimas.set(nome, execucao)
  if (!ultimas.size) throw new Error('Nenhum relatório nos resultados. Rode o kit primeiro.')
  return [...ultimas].sort(([a], [b]) => a < b ? -1 : 1).map(([nome, execucao], i) => {
    try { return { numero: i + 1, execucao, ...conferirRelatorio(join(raiz, execucao, nome)) } } catch (erro) {
      const quebrado = { nome: 'Arquivos legíveis', estado: 'falta', detalhe: erro instanceof TypeError ? 'um arquivo tem formato inesperado; pode ser de outra versão do kit' : erro.message, acao: 'Rodar o kit de novo.' }
      return { numero: i + 1, execucao, passos: [quebrado], proximo: quebrado }
    }
  })
}

const MARCAS = { ok: '[ok]      ', corrigir: '[CORRIGIR]', falta: '[FALTA]   ', aviso: '[aviso]   ' }
export const escrever = (relatorios) => [...relatorios.flatMap((r) => [
  `Relatório ${r.numero} (ordem alfabética das pastas), execução ${r.execucao}${r.plano ? `, plano ${r.plano}` : ''}`,
  ...r.passos.map((p) => `  ${MARCAS[p.estado]} ${p.nome}: ${p.detalhe}`),
  r.proximo ? `  Próximo passo: ${r.proximo.acao}` : '  Próximo passo: aceite do responsável, com as páginas abertas lado a lado. Este comando não homologa.', '',
]), `${conta(relatorios, (r) => !r.proximo)} de ${relatorios.length} relatório(s) prontos para o aceite do responsável.`].join('\n')

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { resultados: { type: 'string', default: join(import.meta.dirname, '../../kit-databricks/resultados') } } })
    const relatorios = conferirEntrega(values.resultados)
    console.log(escrever(relatorios))
    if (relatorios.some((r) => r.proximo)) process.exitCode = 2
  } catch (erro) { console.error(erro.message); process.exitCode = 1 }
}
