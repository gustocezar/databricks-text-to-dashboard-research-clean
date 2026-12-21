import { models } from './models.js';

const $ = selector => document.querySelector(selector);
const dashboard = $('#dashboard');
const modelList = $('#model-list');
const toast = $('#toast');
const compareDialog = $('#compare-dialog');
let charts = [];
let toastTimer;
let resizeFrame;

const validPeriods = [30, 90, 365];
const storedModel = localStorage.getItem('dashboard-gallery-model');
const storedPeriod = Number(localStorage.getItem('dashboard-gallery-period'));
const state = {
  modelId: models.some(model => model.id === storedModel) ? storedModel : models[0].id,
  period: validPeriods.includes(storedPeriod) ? storedPeriod : 90,
};

const currentModel = () => models.find(model => model.id === state.modelId);
const factor = () => ({ 30: 0.84, 90: 1, 365: 1.16 })[state.period];
const periodLabel = () => ({ 30: 'últimos 30 dias', 90: 'últimos 90 dias', 365: 'últimos 12 meses' })[state.period];

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
}

function buildModelNavigation() {
  modelList.innerHTML = models.map((model, index) => `
    <button class="model-button" type="button" data-model="${model.id}" aria-pressed="${model.id === state.modelId}" aria-label="Selecionar ${model.name}">
      <span class="model-index" aria-hidden="true">${index + 1}</span>
      <span><span class="model-name">${model.name}</span><span class="model-type">${model.type}</span></span>
    </button>
  `).join('');
  modelList.querySelectorAll('[data-model]').forEach(button => {
    button.addEventListener('click', () => selectModel(button.dataset.model));
  });
}

function selectModel(modelId) {
  if (!models.some(model => model.id === modelId)) return;
  state.modelId = modelId;
  localStorage.setItem('dashboard-gallery-model', modelId);
  render();
  document.dispatchEvent(new CustomEvent('gallery:modelchange', { detail: { modelId } }));
}

function selectPeriod(period) {
  if (!validPeriods.includes(period)) return;
  state.period = period;
  localStorage.setItem('dashboard-gallery-period', String(period));
  render();
}

function renderDashboard(model) {
  charts.forEach(chart => chart.dispose());
  charts = [];
  const f = factor();
  dashboard.innerHTML = `
    <header class="dashboard-head">
      <div>
        <div class="dashboard-eyebrow">${model.type}</div>
        <h2 class="dashboard-title">${model.title}</h2>
        <p class="dashboard-subtitle">${model.subtitle}</p>
      </div>
      <div class="refresh"><strong>${model.refresh}</strong>Recorte: ${periodLabel()}<br>Atualizado agora · exemplo local</div>
    </header>
    <section class="kpis" aria-label="Indicadores principais">
      ${model.kpis.map(kpi => `
        <div class="kpi">
          <div class="kpi-label">${kpi.label}</div>
          <div class="kpi-value">${kpi.display(f)}</div>
          <div class="kpi-delta">${kpi.delta}</div>
        </div>
      `).join('')}
    </section>
    <section class="charts" aria-label="Visualizações do modelo">
      ${model.charts.map((chart, index) => `
        <section class="chart-panel ${model.layout[index] === 'wide' ? 'wide' : ''}">
          <h3>${chart.title}</h3>
          <p>${chart.subtitle} · ${chart.kind}</p>
          <div class="chart" id="chart-${model.id}-${index}" data-chart="${chart.kind}" role="img" aria-label="${chart.title}: ${chart.subtitle}"></div>
        </section>
      `).join('')}
    </section>
    <footer class="dashboard-foot">
      <div><div class="insight-title">Leitura recomendada</div><p class="insight-text">${model.insight}</p></div>
      <div class="provenance"><strong>Governança na implementação</strong><br>Fonte, execução, recorte e perfil de acesso devem acompanhar o resultado. Este exemplo não representa dados ou políticas reais.</div>
    </footer>
  `;

  model.charts.forEach((chart, index) => {
    const element = $(`#chart-${model.id}-${index}`);
    const instance = window.echarts.init(element, null, { renderer: 'canvas' });
    instance.setOption(chart.option(f, state.period));
    charts.push(instance);
  });
}

function renderSelection(model) {
  $('#selection-description').textContent = `${model.useWhen} Evite este formato quando: ${model.avoidWhen}`;
  $('#spec-strip').innerHTML = `
    <div class="spec-item"><strong>${model.charts.length} visualizações</strong>${model.charts.map(chart => chart.kind).join(' · ')}</div>
    <div class="spec-item"><strong>Dados necessários</strong>${model.requiredData.join(' · ')}</div>
    <div class="spec-item"><strong>Decisão apoiada</strong>${model.decision}</div>
  `;
}

function render() {
  const model = currentModel();
  modelList.querySelectorAll('[data-model]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.model === model.id));
  });
  document.querySelectorAll('[data-period]').forEach(button => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.period) === state.period));
  });
  document.body.dataset.selectedModel = model.id;
  document.body.dataset.period = String(state.period);
  renderDashboard(model);
  renderSelection(model);
}

function specification(model) {
  return {
    schemaVersion: '1.0',
    kind: 'DashboardSpec',
    selectedModel: model.id,
    modelName: model.name,
    reportType: model.type,
    objective: model.decision,
    title: model.title,
    subtitle: model.subtitle,
    period: periodLabel(),
    refresh: model.refresh,
    useWhen: model.useWhen,
    avoidWhen: model.avoidWhen,
    requiredData: model.requiredData,
    kpis: model.kpis.map(kpi => kpi.label),
    charts: model.charts.map((chart, index) => ({
      title: chart.title,
      subtitle: chart.subtitle,
      kind: chart.kind,
      layout: model.layout[index],
    })),
    narrativeExample: model.insight,
    presentation: {
      density: model.id === 'executivo' ? 'low' : model.id === 'operacional' ? 'high' : 'medium',
      palette: ['#2563eb', '#0f9f9a', '#f59e0b', '#e25c47'],
      font: 'Avenir Next / Trebuchet MS',
    },
    governance: {
      dataMode: 'synthetic-preview-only',
      productionRequirements: ['BFF', 'OAuth U2M/OBO ou service principal com claims', 'Unity Catalog', 'SQL read-only', 'auditoria', 'limites de payload'],
    },
  };
}

function promptFor(model) {
  const spec = specification(model);
  return [
    `Crie um dashboard no modelo “${model.name}” (${model.type}).`,
    `Objetivo da decisão: ${model.decision}.`,
    `Título sugerido: ${model.title}.`,
    `Contexto de uso: ${model.useWhen}`,
    `Indicadores: ${spec.kpis.join(', ')}.`,
    `Visualizações: ${model.charts.map(chart => `${chart.title} (${chart.kind})`).join('; ')}.`,
    `Dados necessários: ${model.requiredData.join(', ')}.`,
    `Frequência de atualização: ${model.refresh}.`,
    'Antes de gerar a interface, apresente as fontes e métricas que serão usadas e pergunte apenas se alguma ambiguidade mudar o resultado.',
    'Acesse o Databricks por um BFF autenticado. Não exponha PAT, client secret ou claims no navegador; aplique Unity Catalog, SQL read-only, limites de resultado e auditoria.',
    'Entregue uma prévia React com ECharts e, se solicitado, uma exportação HTML identificada como snapshot. Não invente valores quando os dados reais não estiverem disponíveis.',
  ].join('\n\n');
}

async function copyPrompt() {
  const model = currentModel();
  const text = promptFor(model);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  notify(`Prompt de “${model.name}” copiado.`);
}

function downloadSpecification() {
  const model = currentModel();
  const content = JSON.stringify(specification(model), null, 2);
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `dashboard-spec-${model.id}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify(`Especificação de “${model.name}” baixada.`);
}

function openComparison() {
  $('#compare-content').innerHTML = `
    <table class="compare-table">
      <thead><tr><th>Modelo</th><th>Melhor uso</th><th>Gráficos</th><th>Evite quando</th><th>Ação</th></tr></thead>
      <tbody>${models.map(model => `
        <tr>
          <td>${model.name}<br><small>${model.type}</small></td>
          <td>${model.useWhen}</td>
          <td>${model.charts.map(chart => chart.kind).join('<br>')}</td>
          <td>${model.avoidWhen}</td>
          <td><button class="btn" type="button" data-compare-select="${model.id}">Selecionar</button></td>
        </tr>
      `).join('')}</tbody>
    </table>
  `;
  $('#compare-content').querySelectorAll('[data-compare-select]').forEach(button => {
    button.addEventListener('click', () => {
      selectModel(button.dataset.compareSelect);
      compareDialog.close();
      $('#page-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  compareDialog.showModal();
}

buildModelNavigation();
render();

document.querySelectorAll('[data-period]').forEach(button => {
  button.addEventListener('click', () => selectPeriod(Number(button.dataset.period)));
});
$('#copy-button').addEventListener('click', copyPrompt);
$('#download-button').addEventListener('click', downloadSpecification);
$('#compare-button').addEventListener('click', openComparison);
$('#close-dialog').addEventListener('click', () => compareDialog.close());
compareDialog.addEventListener('click', event => {
  if (event.target === compareDialog) compareDialog.close();
});
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => charts.forEach(chart => chart.resize()));
});
