export const COLORS = ['#2563eb', '#0f9f9a', '#f59e0b', '#e25c47', '#6d7db3', '#54a8d8'];
const FONT = '"Avenir Next", "Trebuchet MS", sans-serif';
const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const base = () => ({
  color: COLORS,
  animation: false,
  aria: { enabled: true },
  textStyle: { fontFamily: FONT, color: '#334155' },
  tooltip: { trigger: 'item', backgroundColor: '#172b4d', borderWidth: 0, textStyle: { color: '#f8fafc', fontFamily: FONT } },
});
const categoryAxis = (data, extra = {}) => ({ type: 'category', data, axisLine: { lineStyle: { color: '#cbd5e1' } }, axisTick: { show: false }, axisLabel: { color: '#64748b', fontFamily: FONT }, ...extra });
const valueAxis = (extra = {}) => ({ type: 'value', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#64748b', fontFamily: FONT }, splitLine: { lineStyle: { color: '#e8edf3' } }, ...extra });
const legend = () => ({ bottom: 0, textStyle: { color: '#64748b', fontFamily: FONT, fontSize: 11 }, itemWidth: 14, itemHeight: 8 });
const grid = () => ({ left: 48, right: 22, top: 34, bottom: 56, containLabel: false });
const lineSeries = (name, data, extra = {}) => ({ name, type: 'line', data, smooth: true, symbolSize: 7, lineStyle: { width: 3 }, ...extra });

export const models = [
  {
    id: 'executivo', name: 'Visão executiva', type: 'Relatório de uma página', decision: 'Priorizar resultados e desvios',
    title: 'Resultado consolidado do negócio', subtitle: 'Receita, rentabilidade e clientes em uma narrativa única para a liderança.',
    refresh: 'Atualização diária', layout: ['wide', 'half', 'half'],
    useWhen: 'Apresentações de diretoria, fechamentos e revisões de resultado.',
    avoidWhen: 'Análises operacionais que exigem muitos filtros ou drill-down detalhado.',
    requiredData: ['Calendário', 'Receita e meta', 'Margem', 'Clientes', 'Canal e região'],
    kpis: [
      { label: 'Receita líquida', display: f => `R$ ${(8.4 * f).toFixed(1).replace('.', ',')} mi`, delta: '+12,4% vs. período anterior' },
      { label: 'Margem bruta', display: f => `${(42.8 + (f - 1) * 4).toFixed(1).replace('.', ',')}%`, delta: '+1,8 p.p.' },
      { label: 'NPS', display: f => Math.round(67 * f).toString(), delta: '+5 pontos' },
      { label: 'Clientes ativos', display: f => (18420 * f).toLocaleString('pt-BR'), delta: '+8,1%' },
    ],
    insight: 'A receita supera a meta pelo quarto mês consecutivo. Sudeste sustenta o crescimento, enquanto o canal digital melhora margem sem elevar o custo de aquisição.',
    charts: [
      { title: 'Receita realizada × meta', subtitle: 'R$ milhões · acumulado mensal', kind: 'Linha com duas séries', option: f => ({
        ...base(), tooltip: { trigger: 'axis' }, legend: legend(), grid: grid(),
        xAxis: categoryAxis(months), yAxis: valueAxis({ name: 'R$ mi' }),
        series: [lineSeries('Realizado', [4.9, 5.4, 5.8, 6.2, 6.1, 6.8, 7.2, 7.5, 7.9, 8.1, 8.3, 8.4].map(v => +(v * f).toFixed(1))), lineSeries('Meta', [4.8, 5.1, 5.5, 5.9, 6.2, 6.4, 6.8, 7.1, 7.4, 7.6, 7.9, 8.0].map(v => +(v * f).toFixed(1)), { lineStyle: { type: 'dashed', width: 2 }, symbol: 'none' })],
      }) },
      { title: 'Receita por região', subtitle: 'Participação no resultado do período', kind: 'Barras', option: f => ({
        ...base(), grid: grid(), xAxis: categoryAxis(['SE', 'S', 'NE', 'CO', 'N']), yAxis: valueAxis({ name: 'R$ mi' }),
        series: [{ type: 'bar', data: [3.5, 1.8, 1.4, 0.9, 0.8].map(v => +(v * f).toFixed(1)), barWidth: 34, itemStyle: { color: '#2563eb', borderRadius: [5, 5, 0, 0] }, label: { show: true, position: 'top', color: '#334155', fontFamily: FONT } }],
      }) },
      { title: 'Mix de canais', subtitle: 'Distribuição percentual da receita', kind: 'Rosca', option: () => ({
        ...base(), tooltip: { trigger: 'item', formatter: '{b}: {d}%' }, legend: legend(),
        series: [{ type: 'pie', radius: ['48%', '72%'], center: ['50%', '45%'], data: [{ name: 'Digital', value: 42 }, { name: 'Direto', value: 31 }, { name: 'Parceiros', value: 18 }, { name: 'Lojas', value: 9 }], label: { formatter: '{d}%', fontFamily: FONT }, itemStyle: { borderColor: '#fafcfb', borderWidth: 3 } }],
      }) },
    ],
  },
  {
    id: 'comercial', name: 'Performance comercial', type: 'Dashboard de funil e equipe', decision: 'Aumentar conversão e velocidade de vendas',
    title: 'Pipeline e eficiência comercial', subtitle: 'Do primeiro contato ao fechamento, com leitura de equipe, ciclo e ticket.',
    refresh: 'Atualização a cada hora', layout: ['half', 'half', 'wide'],
    useWhen: 'Reuniões de vendas, análise de conversão, carteira e produtividade do time.',
    avoidWhen: 'Demonstrações financeiras contábeis ou visão executiva muito sintética.',
    requiredData: ['Etapas do funil', 'Vendedor', 'Ticket', 'Datas de entrada e fechamento', 'Status'],
    kpis: [
      { label: 'Pipeline qualificado', display: f => `R$ ${(14.2 * f).toFixed(1).replace('.', ',')} mi`, delta: '+9,6%' },
      { label: 'Taxa de conversão', display: f => `${(24.6 + (f - 1) * 3).toFixed(1).replace('.', ',')}%`, delta: '+2,3 p.p.' },
      { label: 'Ticket médio', display: f => `R$ ${Math.round(86 * f)} mil`, delta: '+4,8%' },
      { label: 'Ciclo de venda', display: f => `${Math.round(32 / f)} dias`, delta: '−5 dias' },
    ],
    insight: 'A maior perda está entre proposta e negociação. Equipes com ticket mais alto não apresentam o maior ciclo: revisar o discurso de valor pode ser mais efetivo que ampliar descontos.',
    charts: [
      { title: 'Funil comercial', subtitle: 'Oportunidades por etapa', kind: 'Funil', option: f => ({
        ...base(), tooltip: { trigger: 'item', formatter: '{b}: {c}' }, legend: legend(),
        series: [{ type: 'funnel', left: '12%', top: 18, bottom: 45, width: '76%', sort: 'descending', gap: 3, label: { show: true, position: 'inside', formatter: '{b}\n{c}', color: '#fff', fontFamily: FONT, fontSize: 11 }, data: [{ name: 'Leads', value: Math.round(1280 * f) }, { name: 'Qualificados', value: Math.round(720 * f) }, { name: 'Proposta', value: Math.round(410 * f) }, { name: 'Negociação', value: Math.round(265 * f) }, { name: 'Fechados', value: Math.round(315 * f / 2) }] }],
      }) },
      { title: 'Vendas por executivo', subtitle: 'Receita fechada · R$ mil', kind: 'Barras horizontais', option: f => ({
        ...base(), grid: { left: 82, right: 30, top: 20, bottom: 35 }, xAxis: valueAxis(), yAxis: categoryAxis(['Elisa', 'Caio', 'Rui', 'Ana', 'Leo'], { inverse: true }),
        series: [{ type: 'bar', data: [920, 810, 740, 690, 610].map(v => Math.round(v * f)), barWidth: 20, itemStyle: { color: '#0f9f9a', borderRadius: [0, 5, 5, 0] }, label: { show: true, position: 'right', color: '#334155', fontFamily: FONT } }],
      }) },
      { title: 'Ticket × ciclo de venda', subtitle: 'Cada ponto representa uma oportunidade', kind: 'Dispersão', option: () => ({
        ...base(), grid: grid(), xAxis: valueAxis({ name: 'Ciclo (dias)', nameLocation: 'middle', nameGap: 30 }), yAxis: valueAxis({ name: 'Ticket (R$ mil)' }),
        series: [{ type: 'scatter', symbolSize: d => Math.max(10, Math.min(26, d[2] / 8)), data: [[18, 42, 70], [22, 68, 90], [26, 85, 130], [31, 62, 80], [35, 120, 170], [39, 94, 120], [44, 145, 180], [48, 76, 95], [52, 158, 190], [28, 112, 145], [33, 136, 150], [41, 55, 65]], itemStyle: { color: '#2563eb', opacity: .72 }, emphasis: { itemStyle: { opacity: 1 } } }],
      }) },
    ],
  },
  {
    id: 'operacional', name: 'Operação em tempo real', type: 'Dashboard de monitoramento', decision: 'Agir sobre filas, SLA e incidentes',
    title: 'Saúde da operação', subtitle: 'Sinais de serviço, capacidade e incidentes para times que precisam agir rapidamente.',
    refresh: 'Atualização a cada 5 minutos', layout: ['wide', 'half', 'half'],
    useWhen: 'Centros de operação, atendimento, plataforma digital e acompanhamento de SLA.',
    avoidWhen: 'Relatórios formais de fechamento ou exploração estatística longa.',
    requiredData: ['Timestamp', 'Fila', 'SLA', 'Status', 'Incidentes', 'Capacidade'],
    kpis: [
      { label: 'SLA no prazo', display: f => `${(96.4 + (f - 1) * 2).toFixed(1).replace('.', ',')}%`, delta: '+1,2 p.p.' },
      { label: 'Backlog', display: f => Math.round(384 / f).toLocaleString('pt-BR'), delta: '−12,0%' },
      { label: 'Disponibilidade', display: () => '99,95%', delta: '+0,03 p.p.' },
      { label: 'Incidentes críticos', display: f => Math.max(1, Math.round(3 / f)).toString(), delta: '−2 no período' },
    ],
    insight: 'O volume cresce entre 10h e 15h, mas o SLA permanece acima da meta. O backlog da fila Sul exige redistribuição temporária de capacidade antes do próximo pico.',
    charts: [
      { title: 'Demanda e capacidade', subtitle: 'Atendimentos por hora · últimas 12 horas', kind: 'Área com duas séries', option: f => ({
        ...base(), tooltip: { trigger: 'axis' }, legend: legend(), grid: grid(),
        xAxis: categoryAxis(['08h', '09h', '10h', '11h', '12h', '13h', '14h', '15h', '16h', '17h', '18h', '19h']), yAxis: valueAxis(),
        series: [lineSeries('Demanda', [120, 180, 310, 420, 390, 350, 410, 460, 380, 290, 210, 150].map(v => Math.round(v * f)), { areaStyle: { opacity: .16 } }), lineSeries('Capacidade', [180, 220, 320, 400, 410, 390, 420, 430, 400, 320, 240, 180].map(v => Math.round(v * f)), { areaStyle: { opacity: .08 }, lineStyle: { type: 'dashed', width: 2 } })],
      }) },
      { title: 'SLA atual', subtitle: 'Meta contratada: 95%', kind: 'Gauge', option: f => ({
        ...base(),
        series: [{ type: 'gauge', startAngle: 210, endAngle: -30, min: 80, max: 100, progress: { show: true, width: 16, itemStyle: { color: '#0f9f9a' } }, axisLine: { lineStyle: { width: 16, color: [[.75, '#e25c47'], [.9375, '#f59e0b'], [1, '#dbe7e5']] } }, pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, anchor: { show: false }, detail: { valueAnimation: false, fontSize: 32, fontFamily: FONT, color: '#172b4d', offsetCenter: [0, '15%'], formatter: '{value}%' }, data: [{ value: +(96.4 + (f - 1) * 2).toFixed(1), name: 'Dentro do SLA' }], title: { fontFamily: FONT, color: '#64748b', fontSize: 12 } }],
      }) },
      { title: 'Incidentes por dia e turno', subtitle: 'Intensidade por volume de ocorrências', kind: 'Heatmap', option: () => ({
        ...base(), tooltip: { position: 'top' }, grid: { left: 60, right: 20, top: 20, bottom: 65 },
        xAxis: categoryAxis(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']), yAxis: categoryAxis(['Manhã', 'Tarde', 'Noite']),
        visualMap: { min: 0, max: 10, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#e5f3f2', '#65c5be', '#e25c47'] }, textStyle: { color: '#64748b', fontFamily: FONT } },
        series: [{ type: 'heatmap', data: [[0,0,2],[1,0,3],[2,0,5],[3,0,4],[4,0,6],[5,0,2],[6,0,1],[0,1,3],[1,1,5],[2,1,8],[3,1,6],[4,1,9],[5,1,3],[6,1,2],[0,2,1],[1,2,2],[2,2,4],[3,2,3],[4,2,5],[5,2,2],[6,2,1]], label: { show: true, fontFamily: FONT }, itemStyle: { borderColor: '#fafcfb', borderWidth: 3 } }],
      }) },
    ],
  },
  {
    id: 'analitico', name: 'Explorador analítico', type: 'Relatório de exploração', decision: 'Descobrir padrões e segmentos',
    title: 'Comportamento e retenção de clientes', subtitle: 'Uma superfície para investigar coortes, distribuição, segmentos e relações entre métricas.',
    refresh: 'Atualização semanal', layout: ['wide', 'half', 'half'],
    useWhen: 'Análise de produto, marketing, cohort, segmentação e investigação ad hoc.',
    avoidWhen: 'Monitoramento de incidentes ou uma narrativa executiva com pouca interação.',
    requiredData: ['Cliente anonimizado', 'Coorte', 'Evento e data', 'Receita', 'Segmento'],
    kpis: [
      { label: 'Usuários ativos', display: f => (24800 * f).toLocaleString('pt-BR'), delta: '+11,3%' },
      { label: 'Retenção M3', display: f => `${(61.8 + (f - 1) * 3).toFixed(1).replace('.', ',')}%`, delta: '+3,4 p.p.' },
      { label: 'ARPU', display: f => `R$ ${(74 * f).toFixed(0)}`, delta: '+6,7%' },
      { label: 'Coortes ativas', display: () => '12', delta: '+2 novas' },
    ],
    insight: 'Coortes recentes retêm mais no terceiro mês. O segmento Enterprise concentra receita, mas o grupo de produto digital apresenta a maior variância de uso e merece análise de outliers.',
    charts: [
      { title: 'Retenção por coorte', subtitle: 'Percentual de usuários ativos por mês desde a aquisição', kind: 'Heatmap de coorte', option: () => ({
        ...base(), tooltip: { position: 'top', formatter: p => `${p.value[2]}% retidos` }, grid: { left: 65, right: 25, top: 25, bottom: 65 },
        xAxis: categoryAxis(['M0', 'M1', 'M2', 'M3', 'M4', 'M5']), yAxis: categoryAxis(['Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'], { inverse: true }),
        visualMap: { min: 20, max: 100, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#f2e5d0', '#75c7c0', '#1d4ed8'] }, textStyle: { fontFamily: FONT, color: '#64748b' } },
        series: [{ type: 'heatmap', data: [[0,0,100],[1,0,72],[2,0,63],[3,0,55],[4,0,49],[5,0,45],[0,1,100],[1,1,75],[2,1,66],[3,1,58],[4,1,52],[5,1,48],[0,2,100],[1,2,77],[2,2,69],[3,2,61],[4,2,56],[5,2,50],[0,3,100],[1,3,79],[2,3,71],[3,3,64],[4,3,58],[5,3,53],[0,4,100],[1,4,81],[2,4,74],[3,4,67],[4,4,61],[5,4,56],[0,5,100],[1,5,83],[2,5,76],[3,5,70],[4,5,64],[5,5,59]], label: { show: true, formatter: p => p.value[2], fontFamily: FONT, fontSize: 10 }, itemStyle: { borderColor: '#fafcfb', borderWidth: 2 } }],
      }) },
      { title: 'Distribuição de uso', subtitle: 'Sessões mensais por segmento', kind: 'Boxplot', option: () => ({
        ...base(), tooltip: { trigger: 'item' }, grid: grid(), xAxis: categoryAxis(['Básico', 'Pro', 'Business', 'Enterprise']), yAxis: valueAxis({ name: 'Sessões' }),
        series: [{ type: 'boxplot', data: [[4,8,12,18,28],[8,15,22,31,46],[12,24,36,48,68],[18,34,52,74,110]], itemStyle: { color: '#dbeafe', borderColor: '#2563eb', borderWidth: 2 } }],
      }) },
      { title: 'Receita por segmento', subtitle: 'Área proporcional à contribuição', kind: 'Treemap', option: () => ({
        ...base(), tooltip: { formatter: '{b}: R$ {c} mil' },
        series: [{ type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false }, top: 15, bottom: 10, left: 5, right: 5, data: [{ name: 'Enterprise', value: 1240 }, { name: 'Business', value: 860 }, { name: 'Pro', value: 640 }, { name: 'Básico', value: 320 }, { name: 'Parceiros', value: 410 }], label: { show: true, formatter: '{b}\nR$ {c} mil', fontFamily: FONT, fontSize: 12 }, itemStyle: { borderColor: '#fafcfb', borderWidth: 4, gapWidth: 3 } }],
      }) },
    ],
  },
  {
    id: 'financeiro', name: 'Relatório financeiro', type: 'Relatório formal e analítico', decision: 'Explicar resultado, caixa e desvios',
    title: 'Resultado e variação orçamentária', subtitle: 'Uma ponte entre o orçado e o realizado, com composição de despesas e tendência de caixa.',
    refresh: 'Fechamento mensal', layout: ['wide', 'half', 'half'],
    useWhen: 'Fechamento, FP&A, revisão de orçamento e prestação de contas gerencial.',
    avoidWhen: 'Dados não reconciliados ou métricas ainda sujeitas a ajustes contábeis.',
    requiredData: ['Plano de contas', 'Orçamento', 'Realizado', 'Centro de custo', 'Fluxo de caixa'],
    kpis: [
      { label: 'Receita', display: f => `R$ ${(12.6 * f).toFixed(1).replace('.', ',')} mi`, delta: '+8,4% vs. orçamento' },
      { label: 'EBITDA', display: f => `R$ ${(2.8 * f).toFixed(1).replace('.', ',')} mi`, delta: '+5,1%' },
      { label: 'Caixa livre', display: f => `R$ ${(6.3 * f).toFixed(1).replace('.', ',')} mi`, delta: '+R$ 0,7 mi' },
      { label: 'Despesa vs. orçamento', display: () => '−3,2%', delta: 'Favorável' },
    ],
    insight: 'O resultado supera o orçamento por receita e contenção administrativa. Marketing apresenta desvio desfavorável parcialmente compensado por eficiência logística e postergação de investimentos.',
    charts: [
      { title: 'Ponte do orçamento ao realizado', subtitle: 'EBITDA · R$ milhões', kind: 'Waterfall', option: f => {
        const values = [2.2, .5, -.25, .18, .12, -.1, 2.65].map(v => +(v * f).toFixed(2));
        const starts = [0, 2.2, 2.45, 2.45, 2.63, 2.65, 0].map(v => +(v * f).toFixed(2));
        return {
          ...base(), tooltip: { trigger: 'axis', formatter: p => `${p[0].name}<br/>Variação: R$ ${p[1].value} mi` }, grid: grid(),
          xAxis: categoryAxis(['Orçado', 'Receita', 'Marketing', 'Logística', 'Admin', 'Investimentos', 'Realizado']), yAxis: valueAxis({ name: 'R$ mi' }),
          series: [{ name: 'Base', type: 'bar', stack: 'total', itemStyle: { color: 'transparent' }, data: starts, silent: true }, { name: 'Valor', type: 'bar', stack: 'total', data: values.map((v, i) => ({ value: Math.abs(v), itemStyle: { color: i === 0 || i === 6 ? '#2563eb' : v >= 0 ? '#0f9f9a' : '#e25c47', borderRadius: [4,4,0,0] } })), label: { show: true, position: 'top', formatter: p => values[p.dataIndex], fontFamily: FONT } }],
        };
      } },
      { title: 'Caixa realizado × previsto', subtitle: 'Saldo mensal · R$ milhões', kind: 'Linha comparativa', option: f => ({
        ...base(), tooltip: { trigger: 'axis' }, legend: legend(), grid: grid(), xAxis: categoryAxis(months.slice(6)), yAxis: valueAxis(),
        series: [lineSeries('Realizado', [4.1,4.5,4.8,5.3,5.8,6.3].map(v => +(v*f).toFixed(1))), lineSeries('Previsto', [4.0,4.2,4.5,4.9,5.2,5.6].map(v => +(v*f).toFixed(1)), { lineStyle: { type: 'dashed', width: 2 } })],
      }) },
      { title: 'Composição de despesas', subtitle: 'Participação no total', kind: 'Rosca', option: () => ({
        ...base(), tooltip: { formatter: '{b}: {d}%' }, legend: legend(),
        series: [{ type: 'pie', radius: ['45%','70%'], center: ['50%','45%'], data: [{name:'Pessoal',value:44},{name:'Tecnologia',value:21},{name:'Marketing',value:16},{name:'Logística',value:12},{name:'Administrativo',value:7}], label: { formatter: '{d}%', fontFamily: FONT }, itemStyle: { borderColor: '#fafcfb', borderWidth: 3 } }],
      }) },
    ],
  },
  {
    id: 'governanca', name: 'Qualidade & governança', type: 'Relatório de confiança dos dados', decision: 'Controlar qualidade, acesso e risco',
    title: 'Confiabilidade do produto de dados', subtitle: 'Qualidade, cobertura de testes, classificação e incidentes para sustentar decisões governadas.',
    refresh: 'Atualização a cada hora', layout: ['half', 'half', 'wide'],
    useWhen: 'Produtos de dados críticos, auditoria, operação de plataforma e controle de acesso.',
    avoidWhen: 'Exploração comercial sem necessidade de evidências de qualidade ou linhagem.',
    requiredData: ['Regras de qualidade', 'Tabela e owner', 'Classificação', 'Logs de acesso', 'Incidentes'],
    kpis: [
      { label: 'Score de qualidade', display: f => `${(94.2 + (f - 1) * 2).toFixed(1).replace('.', ',')}%`, delta: '+2,1 p.p.' },
      { label: 'Cobertura de testes', display: () => '91,0%', delta: '+6,0 p.p.' },
      { label: 'Regras com falha', display: f => Math.max(2, Math.round(7 / f)).toString(), delta: '−4 no período' },
      { label: 'Tabelas classificadas', display: f => `${Math.round(186 * f)}`, delta: '98% do catálogo' },
    ],
    insight: 'A cobertura avança, mas duas regras críticas de completude ainda falham na tabela de clientes. Não há acessos fora da política no recorte; as evidências precisam acompanhar o relatório exportado.',
    charts: [
      { title: 'Dimensões de qualidade', subtitle: 'Score atual × meta por dimensão', kind: 'Radar', option: () => ({
        ...base(), legend: legend(), tooltip: { trigger: 'item' },
        radar: { center: ['50%','48%'], radius: '62%', indicator: [{name:'Completude',max:100},{name:'Validade',max:100},{name:'Consistência',max:100},{name:'Unicidade',max:100},{name:'Atualidade',max:100},{name:'Cobertura',max:100}], axisName: { color: '#475569', fontFamily: FONT, fontSize: 11 }, splitArea: { areaStyle: { color: ['#f8fafc','#edf2f7'] } }, splitLine: { lineStyle: { color: '#dbe3ec' } }, axisLine: { lineStyle: { color: '#dbe3ec' } } },
        series: [{ type: 'radar', data: [{name:'Atual',value:[92,96,91,98,89,91],areaStyle:{opacity:.18},lineStyle:{width:3}},{name:'Meta',value:[95,95,95,98,95,95],lineStyle:{type:'dashed',width:2},symbol:'none'}] }],
      }) },
      { title: 'Falhas por dimensão', subtitle: 'Regras que exigem tratamento', kind: 'Barras', option: f => ({
        ...base(), grid: grid(), xAxis: categoryAxis(['Completude','Validade','Consistência','Unicidade','Atualidade'], { axisLabel: { rotate: 25, color: '#64748b', fontFamily: FONT, fontSize: 10 } }), yAxis: valueAxis(),
        series: [{ type: 'bar', data: [7,4,3,1,5].map(v => Math.max(1,Math.round(v*f))), barWidth: 28, itemStyle: { color: '#e25c47', borderRadius: [5,5,0,0] }, label: { show: true, position: 'top', fontFamily: FONT, color: '#334155' } }],
      }) },
      { title: 'Incidentes e acessos fora da política', subtitle: 'Série semanal · evidência de tendência', kind: 'Barras + linha', option: () => ({
        ...base(), tooltip: { trigger: 'axis' }, legend: legend(), grid: grid(), xAxis: categoryAxis(['S1','S2','S3','S4','S5','S6','S7','S8']), yAxis: [valueAxis({ name: 'Incidentes' }), valueAxis({ name: 'Acessos', min: 0, max: 6, splitLine: { show: false } })],
        series: [{ name:'Incidentes de qualidade',type:'bar',data:[14,12,13,10,9,8,7,6],barWidth:24,itemStyle:{color:'#2563eb',borderRadius:[4,4,0,0]} }, { name:'Acessos fora da política',type:'line',yAxisIndex:1,data:[2,1,2,1,0,1,0,0],lineStyle:{width:3,color:'#e25c47'},itemStyle:{color:'#e25c47'},symbolSize:8 }],
      }) },
    ],
  },
];
