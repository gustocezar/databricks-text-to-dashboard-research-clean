import { Agente, Historia, Resumo } from './executivos.jsx'
import { Fluxo, Ponte, Simulador } from './financeiros.jsx'
import { Bolhas } from './risco.jsx'
import { Explorador } from './operacao.jsx'

// Para acrescentar ou retirar um modelo: um componente que recebe os dados já calculados e uma entrada nesta lista.
// `precisa` diz que dados ele exige; o catálogo só oferece o modelo quando a base os tem.
const claro = { fundo: '#f2f3f1', cartao: '#ffffff', tinta: '#15181d', fraca: '#5c626b', grade: '#e6e7e4', ac: '#0b6b50', bom: '#1d8a5f', ruim: '#c4473a', neutro: '#8b939c', frio: '#cfe3f7', meio: '#f1ead9', quente: '#ef8a62' }
const noite = { escuro: true, fundo: '#0d1115', cartao: '#161c22', tinta: '#eef2f5', fraca: '#9ba6b0', grade: '#28313a', ac: '#35c6b4', bom: '#37b47e', ruim: '#e8705f', neutro: '#74808b', frio: '#9cc4ea', meio: '#e6dcc3', quente: '#ef8a62' }
export const MODELOS = [
  { id: 'resumo', nome: 'Resumo da diretoria', frase: 'O período em uma página: receita, resultado e o que mudou.', quando: 'Abertura de reunião e fechamento do mês', nivel: 'Simples', publico: 'Executivo', precisa: [], feito: 'ECharts', tema: claro, Comp: Resumo, pistas: ['resumo', 'diretoria', 'executiv', 'visao geral', 'uma pagina', 'kpi', 'indicadores', 'fechamento', 'meta', 'como esta', 'simples', 'rapido'] },
  { id: 'historia', nome: 'Resultado em telas', frase: 'Uma apresentação que anda sozinha, com uma ideia por tela.', quando: 'Telão, reunião geral e conselho', nivel: 'Simples', publico: 'Executivo', precisa: [], feito: 'ECharts', tema: { ...noite, fundo: '#0b3d2e' }, Comp: Historia, pistas: ['apresentacao', 'apresentar', 'historia', 'telao', 'tv', 'conselho', 'reuniao', 'slides', 'contar', 'animad'] },
  { id: 'agente', nome: 'Agente de plantão', frase: 'Percorre os números, aponta o que pede ação e leva ao relatório certo.', quando: 'Começo do dia de quem decide', nivel: 'Simples', publico: 'Executivo', precisa: [], feito: 'Regras sobre os dados', tema: { ...claro, fundo: '#e7efea' }, Comp: Agente, pistas: ['alerta', 'atencao', 'agente', 'prioridade', 'o que mudou', 'problema', 'preocupa', 'acao', 'agir', 'hoje', 'pergunt'] },
  { id: 'ponte', nome: 'Ponte do resultado', frase: 'Degrau por degrau, da receita ao que sobra.', quando: 'Explicar o resultado e a mudança contra o período anterior', nivel: 'Intermediário', publico: 'Financeiro', precisa: ['custos'], feito: 'ECharts', tema: { ...claro, fundo: '#ffffff', ac: '#1b2a41' }, Comp: Ponte, pistas: ['resultado', 'dre', 'ponte', 'cascata', 'lucro', 'margem', 'explicar', 'variacao', 'orcamento', 'por que'] },
  { id: 'fluxo', nome: 'Caminho do dinheiro', frase: 'De onde a receita vem e em que ela se transforma.', quando: 'Mostrar a composição para quem não é da área', nivel: 'Intermediário', publico: 'Financeiro', precisa: ['custos'], feito: 'ECharts', tema: { ...claro, fundo: '#efecf6', ac: '#4b2a8a' }, Comp: Fluxo, pistas: ['fluxo', 'caminho', 'dinheiro', 'para onde', 'de onde', 'composicao', 'despesas', 'gastos', 'custos', 'caixa'] },
  { id: 'simulador', nome: 'E se…', frase: 'Mexa nas premissas e veja o resultado responder na hora.', quando: 'Orçamento, planejamento e teste de estresse', nivel: 'Completo', publico: 'Financeiro', precisa: ['custos'], feito: 'ECharts', tema: { ...claro, fundo: '#e9eefb', ac: '#1f4fd1' }, Comp: Simulador, pistas: ['simul', 'cenario', 'e se', 'estresse', 'projec', 'previs', 'planejamento', 'premissa', 'sensibilidade'] },
  { id: 'bolhas', nome: 'Risco em movimento', frase: 'Tamanho e risco de cada linha de negócio, mês a mês.', quando: 'Enxergar quem está piorando antes de virar problema', nivel: 'Intermediário', publico: 'Risco', precisa: ['per'], feito: 'ECharts', tema: { ...noite, fundo: '#0c2a3e', cartao: '#0c2a3e', grade: '#1e4560', fraca: '#a3bccb', ac: '#8fd3ff' }, Comp: Bolhas, pistas: ['risco', 'evolucao', 'sinistralidade', 'inadimplencia', 'perda', 'bolha', 'comparar', 'movimento', 'piorando', 'regioes'] },
  { id: 'explorador', nome: 'Explorador completo', frase: 'Mapa de blocos e tabela para abrir, ordenar e levar ao Excel.', quando: 'Análise detalhada e conferência', nivel: 'Completo', publico: 'Operacional', precisa: [], feito: 'ECharts', tema: claro, Comp: Explorador, pistas: ['explorar', 'detalh', 'tabela', 'excel', 'analise', 'abrir', 'completo', 'canal', 'corretor', 'ranking', 'lista'] },
]
const CLARAS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'], ESCURAS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b']
export const temaDe = (m, v) => ({ ...m.tema, cor: (p) => (m.tema.escuro ? ESCURAS : CLARAS)[Math.max(0, v.produtos.indexOf(p)) % 5] })
const NOME = { per: 'perdas ou sinistros', custos: 'perdas, comissões e despesas' }
for (const m of MODELOS) {
  m.serve = (b) => m.precisa.every((p) => b.tem[p])
  m.falta = (b) => m.precisa.filter((p) => !b.tem[p]).map((p) => NOME[p]).join(' e ')
}
