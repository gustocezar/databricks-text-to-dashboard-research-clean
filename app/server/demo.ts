import type { Cell, ChartKind, ChartSpec, DashboardSpec, KpiSpec, ModelId } from '../shared/dashboard'

const chart = (id: string, title: string, kind: ChartKind, columns: string[], rows: Cell[][], yFields: string[], xField = columns[0]): ChartSpec => ({ id, title, kind, columns, rows, xField, yFields })
const kpi = (label: string, value: string | number, delta: string): KpiSpec => ({ label, value, delta })
const months = ['Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function demoContent(modelId: ModelId) {
  switch (modelId) {
    case 'comercial': return {
      title: 'Pipeline e eficiência comercial',
      kpis: [kpi('Pipeline qualificado', 'R$ 14,2 mi', '+9,6%'), kpi('Conversão', '24,6%', '+2,3 p.p.'), kpi('Ticket médio', 'R$ 86 mil', '+4,8%'), kpi('Ciclo de venda', '32 dias', '−5 dias')],
      charts: [
        chart('funil', 'Funil comercial', 'funnel', ['Etapa', 'Oportunidades'], [['Leads', 1280], ['Qualificados', 720], ['Proposta', 410], ['Negociação', 265], ['Fechados', 158]], ['Oportunidades']),
        chart('vendedores', 'Vendas por executivo', 'bar-horizontal', ['Executivo', 'Receita (R$ mil)'], [['Elisa', 920], ['Caio', 810], ['Rui', 740], ['Ana', 690], ['Leo', 610]], ['Receita (R$ mil)']),
        chart('ticket', 'Ticket × ciclo de venda', 'scatter', ['Ciclo (dias)', 'Ticket (R$ mil)'], [[18, 42], [22, 68], [26, 85], [31, 62], [35, 120], [39, 94], [44, 145], [48, 76], [52, 158], [28, 112]], ['Ticket (R$ mil)'], 'Ciclo (dias)'),
      ],
      narrative: 'Exemplo sintético: a maior perda está entre proposta e negociação. O funil e a relação entre ticket e ciclo ajudam a priorizar a revisão comercial.',
      suggestions: ['Detalhe a conversão por etapa', 'Compare os executivos por região', 'Quais oportunidades estão paradas?'],
    }
    case 'operacional': return {
      title: 'Saúde da operação',
      kpis: [kpi('SLA no prazo', '96,4%', '+1,2 p.p.'), kpi('Backlog', '384', '−12,0%'), kpi('Disponibilidade', '99,95%', '+0,03 p.p.'), kpi('Incidentes críticos', '3', '−2 no período')],
      charts: [
        chart('demanda', 'Demanda e capacidade', 'area', ['Hora', 'Demanda', 'Capacidade'], [['08h', 120, 180], ['09h', 180, 220], ['10h', 310, 320], ['11h', 420, 400], ['12h', 390, 410], ['13h', 350, 390], ['14h', 410, 420], ['15h', 460, 430], ['16h', 380, 400]], ['Demanda', 'Capacidade']),
        chart('sla', 'SLA atual · meta 95%', 'gauge', ['Indicador', 'SLA'], [['Dentro do SLA', 96.4]], ['SLA']),
        chart('incidentes', 'Incidentes por dia e turno', 'heatmap', ['Dia', 'Turno', 'Incidentes'], [['Seg', 'Manhã', 2], ['Ter', 'Manhã', 3], ['Qua', 'Manhã', 5], ['Qui', 'Manhã', 4], ['Sex', 'Manhã', 6], ['Seg', 'Tarde', 3], ['Ter', 'Tarde', 5], ['Qua', 'Tarde', 8], ['Qui', 'Tarde', 6], ['Sex', 'Tarde', 9], ['Seg', 'Noite', 1], ['Ter', 'Noite', 2], ['Qua', 'Noite', 4], ['Qui', 'Noite', 3], ['Sex', 'Noite', 5]], ['Incidentes']),
      ],
      narrative: 'Exemplo sintético: o volume cresce entre 10h e 15h, mas o SLA permanece acima da meta. O heatmap evidencia os turnos que exigem atenção.',
      suggestions: ['Mostre o backlog por fila', 'Detalhe os incidentes críticos', 'Compare o SLA com a semana anterior'],
    }
    case 'analitico': return {
      title: 'Comportamento e retenção de clientes',
      kpis: [kpi('Usuários ativos', '24.800', '+11,3%'), kpi('Retenção M3', '61,8%', '+3,4 p.p.'), kpi('ARPU', 'R$ 74', '+6,7%'), kpi('Coortes ativas', '12', '+2 novas')],
      charts: [
        chart('coorte', 'Retenção por coorte', 'heatmap', ['Coorte', 'Período', 'Retenção'], [['Jul', 'M0', 100], ['Jul', 'M1', 72], ['Jul', 'M2', 63], ['Jul', 'M3', 55], ['Ago', 'M0', 100], ['Ago', 'M1', 75], ['Ago', 'M2', 66], ['Ago', 'M3', 58], ['Set', 'M0', 100], ['Set', 'M1', 77], ['Set', 'M2', 69], ['Set', 'M3', 61], ['Out', 'M0', 100], ['Out', 'M1', 79], ['Out', 'M2', 71], ['Out', 'M3', 64]], ['Retenção']),
        chart('boxplot', 'Distribuição de uso por segmento', 'boxplot', ['Segmento', 'Mínimo', 'Q1', 'Mediana', 'Q3', 'Máximo'], [['Básico', 4, 8, 12, 18, 28], ['Pro', 8, 15, 22, 31, 46], ['Business', 12, 24, 36, 48, 68], ['Enterprise', 18, 34, 52, 74, 110]], ['Mínimo', 'Q1', 'Mediana', 'Q3', 'Máximo']),
        chart('treemap', 'Receita por segmento', 'treemap', ['Segmento', 'Receita (R$ mil)'], [['Enterprise', 1240], ['Business', 860], ['Pro', 640], ['Básico', 320], ['Parceiros', 410]], ['Receita (R$ mil)']),
      ],
      narrative: 'Exemplo sintético: coortes recentes retêm mais no terceiro mês. A exploração combina retenção, dispersão e contribuição por segmento.',
      suggestions: ['Compare retenção por canal', 'Mostre outliers do segmento Enterprise', 'Detalhe a coorte de outubro'],
    }
    case 'financeiro': return {
      title: 'Resultado e variação orçamentária',
      kpis: [kpi('Receita', 'R$ 12,6 mi', '+8,4% vs. orçamento'), kpi('EBITDA', 'R$ 2,8 mi', '+5,1%'), kpi('Caixa livre', 'R$ 6,3 mi', '+R$ 0,7 mi'), kpi('Despesa vs. orçamento', '−3,2%', 'Favorável')],
      charts: [
        chart('waterfall', 'Ponte do orçamento ao realizado', 'waterfall', ['Componente', 'Variação (R$ mi)'], [['Orçado', 2.2], ['Receita', 0.5], ['Marketing', -0.25], ['Logística', 0.18], ['Admin', 0.12], ['Investimentos', -0.1], ['Realizado', 2.65]], ['Variação (R$ mi)']),
        chart('caixa', 'Caixa realizado × previsto', 'line', ['Mês', 'Realizado', 'Previsto'], months.map((month, index) => [month, [4.1, 4.5, 4.8, 5.3, 5.8, 6.3][index], [4.0, 4.2, 4.5, 4.9, 5.2, 5.6][index]]), ['Realizado', 'Previsto']),
        chart('despesas', 'Composição de despesas', 'donut', ['Categoria', 'Participação'], [['Pessoal', 44], ['Tecnologia', 21], ['Marketing', 16], ['Logística', 12], ['Administrativo', 7]], ['Participação']),
      ],
      narrative: 'Exemplo sintético: o resultado supera o orçamento por receita e contenção administrativa. A ponte de variação separa os efeitos que explicam o realizado.',
      suggestions: ['Detalhe o desvio de marketing', 'Compare despesas por centro de custo', 'Projete o caixa para o próximo trimestre'],
    }
    case 'governanca': return {
      title: 'Confiabilidade do produto de dados',
      kpis: [kpi('Score de qualidade', '94,2%', '+2,1 p.p.'), kpi('Cobertura de testes', '91,0%', '+6,0 p.p.'), kpi('Regras com falha', '7', '−4 no período'), kpi('Tabelas classificadas', '186', '98% do catálogo')],
      charts: [
        chart('radar', 'Dimensões de qualidade', 'radar', ['Dimensão', 'Atual', 'Meta'], [['Completude', 92, 95], ['Validade', 96, 95], ['Consistência', 91, 95], ['Unicidade', 98, 98], ['Atualidade', 89, 95], ['Cobertura', 91, 95]], ['Atual', 'Meta']),
        chart('falhas', 'Falhas por dimensão', 'bar', ['Dimensão', 'Falhas'], [['Completude', 7], ['Validade', 4], ['Consistência', 3], ['Unicidade', 1], ['Atualidade', 5]], ['Falhas']),
        chart('acessos', 'Incidentes e acessos fora da política', 'bar-line', ['Semana', 'Incidentes', 'Acessos'], [['S1', 14, 2], ['S2', 12, 1], ['S3', 13, 2], ['S4', 10, 1], ['S5', 9, 0], ['S6', 8, 1], ['S7', 7, 0], ['S8', 6, 0]], ['Incidentes', 'Acessos']),
      ],
      narrative: 'Exemplo sintético: a cobertura avança, mas regras críticas de completude ainda falham. O relatório combina qualidade e evidências de acesso.',
      suggestions: ['Liste as regras com falha', 'Mostre tabelas sem classificação', 'Detalhe acessos fora da política'],
    }
    default: return {
      title: 'Resultado consolidado do negócio',
      kpis: [kpi('Receita líquida', 'R$ 8,4 mi', '+12,4%'), kpi('Margem bruta', '42,8%', '+1,8 p.p.'), kpi('NPS', '67', '+5 pontos'), kpi('Clientes ativos', '18.420', '+8,1%')],
      charts: [
        chart('receita', 'Receita realizada × meta', 'line', ['Mês', 'Realizado', 'Meta'], months.map((month, index) => [month, [6.8, 7.2, 7.5, 7.9, 8.1, 8.4][index], [6.4, 6.8, 7.1, 7.4, 7.6, 8.0][index]]), ['Realizado', 'Meta']),
        chart('regioes', 'Receita por região', 'bar', ['Região', 'Receita (R$ mi)'], [['SE', 3.5], ['S', 1.8], ['NE', 1.4], ['CO', 0.9], ['N', 0.8]], ['Receita (R$ mi)']),
        chart('canais', 'Mix de canais', 'donut', ['Canal', 'Participação'], [['Digital', 42], ['Direto', 31], ['Parceiros', 18], ['Lojas', 9]], ['Participação']),
      ],
      narrative: 'Exemplo sintético: a receita supera a meta pelo quarto mês consecutivo. A visão executiva combina tendência, comparação regional e composição por canal.',
      suggestions: ['Explique o crescimento por região', 'Compare margem por canal', 'Mostre a evolução de clientes ativos'],
    }
  }
}

export function createDemoDashboard(question: string, modelId: ModelId): DashboardSpec {
  const content = demoContent(modelId)
  const first = content.charts[0]
  return {
    kind: 'DashboardSpec', version: 1, title: content.title, question, modelId, source: 'synthetic', generatedAt: new Date().toISOString(),
    narrative: content.narrative, kpis: content.kpis, charts: content.charts,
    table: { columns: first.columns, rows: first.rows }, sql: [], suggestedQuestions: content.suggestions,
    rowCount: first.rows.length, truncated: false,
  }
}
