import type { PowerBIReportSpec, PowerBITargetPlan } from '../shared/powerbi'

export function buildPowerBITargetPlans(spec: Omit<PowerBIReportSpec, 'targets' | 'summary' | 'assessment'>): PowerBITargetPlan[] {
  const visuals = spec.report.pages.flatMap((page) => page.visuals)
  const supportedVisuals = visuals.filter((visual) => Boolean(visual.mappedKind)).length
  const reviewVisuals = visuals.length - supportedVisuals
  const visualCoveragePct = visuals.length ? Math.round((supportedVisuals / visuals.length) * 100) : 0
  const nativeReady = spec.source.inputKind === 'pbit' && spec.source.hasReadableModel
  const hasDatabricksSource = spec.model.tables.some((table) => table.sources.some((source) => source.connector === 'Databricks'))
  const coverage = { visualCoveragePct, supportedVisuals, reviewVisuals }

  return [
    {
      ...coverage,
      target: 'powerbi',
      name: 'Manter Power BI + Databricks SQL',
      fit: hasDatabricksSource ? 'recommended' : 'conditional',
      readiness: 'source-optimization',
      pros: [
        'Preserva relatório, DAX, visuais, bookmarks e interações no produto original.',
        'Permite modernizar a fonte e o desempenho sem reescrever a camada de apresentação.',
        'Quickstarts cobrem DirectQuery, Import, Dual, agregações, particionamento e pushdown.',
      ],
      cons: [
        'Não remove licenças, capacidade nem operação do Power BI.',
        'Repoint e otimização não comprovam equivalência de números, RLS ou atualização.',
        'A análise estrutural não detecta sozinha gargalos nem valida o workspace Microsoft.',
      ],
      requirements: [
        hasDatabricksSource ? 'Linhagem Databricks identificada; confirmar objetos e credenciais no ambiente real.' : 'Confirmar se a fonte atual é Databricks ou planejar o repoint para Databricks SQL.',
        'Revisar modo de armazenamento, conectividade, licenciamento e identidade por usuário.',
        'Medir desempenho e reconciliar números antes e depois de cada alteração.',
      ],
      steps: [
        'Inventariar fontes e escolher DirectQuery, Import ou Dual por partição.',
        'Usar o acelerador de repoint quando necessário e os quickstarts para otimização.',
        'Executar powerbi-analyzer e revisar os achados sem aplicar mudanças automáticas em produção.',
        'Comparar medidas, RLS, atualização e tempo de resposta antes do aceite.',
      ],
    },
    {
      ...coverage,
      target: 'aibi',
      name: 'Databricks AI/BI + metric views',
      fit: nativeReady ? 'recommended' : spec.source.hasReadableModel ? 'conditional' : 'limited',
      readiness: 'native-path',
      pros: [
        'Caminho nativo com Genie Code para criar dashboard e metric views.',
        'Semântica reutilizável, linhagem e controle de acesso pelo Unity Catalog.',
        'Kasal pode complementar a migração semântica com extração, tradução e validação.',
      ],
      cons: [
        'A conversão é agêntica e exige revisão; cobertura estrutural não garante equivalência de números ou interações.',
        'O importador nativo recebe PBIT/TMDL, não PBIX diretamente.',
        'RLS, OLS, membros de papéis e visuais customizados exigem redesenho e aceite específicos.',
      ],
      requirements: [
        'Recursos de IA parceira habilitados na conta e no workspace.',
        'PBIT para relatório + modelo; TMDL quando somente o modelo for migrado.',
        'Catálogo/schema de destino e permissões para criar views e dashboards.',
      ],
      steps: nativeReady ? [
        'Abrir Dashboards no Databricks e escolher Import from Power BI.',
        'Enviar o PBIT e uma captura de tela de cada página para referência visual.',
        'Revisar metric views, relacionamentos, filtros e números com o Genie Code.',
        'Validar RLS/identidade antes de publicar e compartilhar.',
      ] : [
        spec.source.inputKind === 'pbix'
          ? 'Abrir o PBIX no Power BI Desktop e exportar como PBIT, ou salvar como PBIP.'
          : 'Exportar o relatório como PBIT para usar o caminho nativo mais direto.',
        'Repetir a análise para confirmar a cobertura do modelo legível.',
        'Executar a importação no Genie Code e revisar o resultado antes de publicar.',
      ],
    },
    {
      ...coverage,
      target: 'aibi-embedded',
      name: 'AI/BI publicado ou incorporado',
      fit: spec.source.hasReadableModel ? 'conditional' : 'limited',
      readiness: 'integration-plan',
      pros: [
        'Entrega o dashboard nativo por link ou dentro de uma experiência web existente.',
        'Reutiliza métricas e permissões do AI/BI em vez de duplicar consultas no front-end.',
        'Pode combinar o visual governado com navegação e identidade de um portal corporativo.',
      ],
      cons: [
        'Esta etapa não cria nem publica o dashboard AI/BI.',
        'Embedding externo exige configuração de tokens, domínio, identidade e contexto de RLS.',
        'Licenciamento e recursos disponíveis precisam ser confirmados no workspace.',
      ],
      requirements: [
        'Concluir e revisar primeiro a rota AI/BI nativa.',
        'Escolher compartilhamento autenticado ou external embedding com BFF.',
        'Validar acesso permitido e negado com identidades reais.',
      ],
      steps: [
        'Criar e reconciliar o dashboard AI/BI.',
        'Publicar com acesso restrito ou configurar o embedding externo.',
        'Integrar o link/iframe à experiência desejada sem expor segredos no navegador.',
        'Testar filtros, RLS, renovação de sessão e revogação.',
      ],
    },
    {
      ...coverage,
      target: 'react',
      name: 'React interativo + BFF',
      fit: nativeReady ? 'conditional' : spec.source.hasReadableModel ? 'recommended' : 'limited',
      readiness: 'structural-preview',
      pros: [
        'Maior controle sobre layout, marca, navegação e componentes.',
        'Pode consultar Databricks com OAuth/OBO sem expor tokens no navegador.',
        'A especificação canônica preserva páginas, posições, campos e modelo recuperados.',
      ],
      cons: [
        'Nesta versão, a saída é uma prévia estrutural, não um relatório com dados convertidos.',
        'DAX, Power Query, drill-through, bookmarks e interações precisam de adaptadores e testes.',
        'Exige operação do BFF, warehouse e controles de autorização.',
      ],
      requirements: [
        'Mapear cada visual suportado para um componente e uma consulta governada.',
        'Traduzir e reconciliar medidas DAX em SQL/metric views antes de exibir valores.',
        'Implementar identidade e regras de linha/coluna equivalentes no destino.',
      ],
      steps: [
        'Revisar a prévia por página e os visuais marcados para tratamento manual.',
        'Baixar o PowerBIReportSpec como contrato da reconstrução.',
        'Conectar os campos a datasets validados; não preencher com valores inventados.',
        'Comparar números e interações com o Power BI original.',
      ],
    },
    {
      ...coverage,
      target: 'html',
      name: 'HTML interativo autocontido',
      fit: 'conditional',
      readiness: 'structural-download',
      pros: [
        'Arquivo único para revisar a estrutura sem instalar dependências.',
        'Navegação por páginas e funcionamento offline, sem chamadas externas.',
        'Útil para aceite visual e para anexar a especificação da migração.',
      ],
      cons: [
        'Nesta versão, exporta somente o blueprint, sem dados nem medidas calculadas.',
        'Um HTML com dados seria um snapshot copiável, sem revogação ou atualização automática.',
        'Não substitui AI/BI ou React+BFF quando governança contínua é obrigatória.',
      ],
      requirements: [
        'Tratar o arquivo como documento potencialmente sensível.',
        'Para uma versão com dados, gerar somente após validação das consultas e permissões.',
        'Informar claramente data, recorte e ausência de atualização em qualquer snapshot futuro.',
      ],
      steps: [
        'Baixar e abrir o blueprint HTML no navegador.',
        'Navegar pelas páginas e comparar posições e componentes com o original.',
        'Registrar diferenças antes de autorizar a implementação dos dados.',
      ],
    },
    {
      ...coverage,
      target: 'genie',
      name: 'Genie + ontologia do Power BI',
      fit: spec.source.hasReadableModel ? 'conditional' : 'limited',
      readiness: 'semantic-plan',
      pros: [
        'Reutiliza definições do modelo e do relatório como conhecimento para perguntas em linguagem natural.',
        'Ajuda a manter terminologia, medidas e linhagem próximas do contexto original.',
        'Pode coexistir com Power BI, AI/BI ou React como camada de conversa.',
      ],
      cons: [
        'Não reconstrói páginas, visuais nem interações do relatório.',
        'Conhecimento externo não equivale a migrar RLS, membros de papéis ou dados.',
        'Disponibilidade e permissões do recurso precisam ser confirmadas no workspace.',
      ],
      requirements: [
        'Acesso autorizado ao modelo/relatório Power BI ou às definições exportadas.',
        'Revisão da ontologia, sinônimos, instruções e fontes físicas no Genie.',
        'Testes de respostas e números com usuários e permissões reais.',
      ],
      steps: [
        'Configurar Power BI como fonte externa de conhecimento quando disponível.',
        'Revisar a ontologia e os mapeamentos recuperados.',
        'Testar perguntas de referência e comparar com as medidas originais.',
        'Escolher AI/BI, React ou Power BI para a apresentação final.',
      ],
    },
    {
      ...coverage,
      target: 'hybrid',
      name: 'Transição híbrida por etapas',
      fit: 'conditional',
      readiness: 'transition-plan',
      pros: [
        'Mantém o Power BI disponível enquanto semântica e páginas são migradas incrementalmente.',
        'Permite comparar rotas com usuários reais antes de desativar o original.',
        'Reduz o risco de uma migração única com muitos DAX e interações.',
      ],
      cons: [
        'Mantém temporariamente duas plataformas, custos e pontos de divergência.',
        'Exige dono, critérios de saída e reconciliação por página e medida.',
        'Não é um artefato gerado: é um plano de transição a ser aprovado.',
      ],
      requirements: [
        'Definir escopo, prioridade, prazo e critérios objetivos de desativação.',
        'Congelar uma linha de base de números, RLS e interações no original.',
        'Registrar evidências e decisões de cada etapa para auditoria.',
      ],
      steps: [
        'Manter ou otimizar o Power BI sobre Databricks como caminho de continuidade.',
        'Migrar primeiro o modelo e as medidas de maior reutilização.',
        'Pilotar AI/BI, AI/BI incorporado ou React com um grupo restrito.',
        'Desativar páginas somente após aceite numérico, visual e de permissões.',
      ],
    },
  ]
}
