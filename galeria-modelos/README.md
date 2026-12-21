# Galeria de modelos de dashboards

Galeria interativa para escolher a apresentação antes de gerar um dashboard ou relatório com dados do Databricks.

## Modelos incluídos

- **Visão executiva:** linha comparativa, barras e rosca para uma narrativa de diretoria.
- **Performance comercial:** funil, barras horizontais e dispersão para pipeline e equipe.
- **Operação em tempo real:** área, gauge e heatmap para demanda, SLA e incidentes.
- **Explorador analítico:** coorte, boxplot e treemap para padrões e segmentos.
- **Relatório financeiro:** waterfall, linha comparativa e rosca para orçamento e resultado.
- **Qualidade & governança:** radar, barras e combinação linha/barra para confiança dos dados.

Todos os valores são sintéticos. Não há conexão com Databricks, backend, contas ou dados reais.

## Executar localmente

```bash
npm install
npm run dev
```

Para gerar a versão estática:

```bash
npm run build
```

A versão gerada fica em `dist/`. O ECharts é carregado de um arquivo local, sem CDN.

## Interações

- Selecionar um dos seis modelos.
- Alterar o período dos dados sintéticos entre 30 dias, 90 dias e 12 meses.
- Comparar finalidade, gráficos e limitações em uma tabela.
- Copiar um prompt detalhado com o modelo escolhido.
- Baixar uma especificação `DashboardSpec` em JSON.
- Preservar modelo e período somente no `localStorage` do navegador.

## Uso no fluxo proposto

A galeria é uma etapa de descoberta visual. Na implementação real, o agente deve apresentar modelos compatíveis com a pergunta, permitir a escolha e usar a especificação selecionada como contrato para o preview React/ECharts. Dados, permissões, SQL e auditoria continuam no fluxo governado descrito no relatório principal.
