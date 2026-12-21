import type { PowerBIDatabricksLineage, PowerBIRecommendation, PowerBIReportSpec } from '../shared/powerbi'

type RecommendationSource = Pick<PowerBIReportSpec, 'source' | 'report' | 'model'>

const references = {
  performance: { label: 'Performance Analyzer e otimização', url: 'https://learn.microsoft.com/en-us/power-bi/create-reports/performance-analyzer' },
  optimization: { label: 'Otimizações no Databricks', url: 'https://docs.databricks.com/aws/en/optimizations/' },
  lineage: { label: 'Linhagem entre Power BI e Databricks', url: 'https://docs.databricks.com/aws/en/genie/genie-ontology/external-knowledge-sources/power-bi' },
  ontology: { label: 'Genie Ontology e conhecimento modelado', url: 'https://docs.databricks.com/aws/en/genie/genie-ontology/' },
  governance: { label: 'Boas práticas do Unity Catalog', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/best-practices' },
  security: { label: 'Controles de dados e segurança', url: 'https://docs.databricks.com/aws/en/security/network/data-exfiltration-protection/architecture' },
} as const

export function buildPowerBIRecommendations(spec: RecommendationSource, lineage: PowerBIDatabricksLineage[]): PowerBIRecommendation[] {
  const recommendations: PowerBIRecommendation[] = []
  const tables = spec.model.tables
  const measures = tables.reduce((total, table) => total + table.measures.length, 0)
  const roles = spec.model.roles.length
  const directQuery = tables.reduce((total, table) => total + table.partitions.filter((partition) => partition.mode.toLocaleLowerCase().includes('directquery')).length, 0)
  const visuals = spec.report.pages.reduce((total, page) => total + page.visuals.length, 0)
  const complete = lineage.filter((item) => item.mappingStatus === 'complete')
  const incomplete = lineage.filter((item) => item.mappingStatus === 'incomplete')

  if (complete.length) {
    recommendations.push({
      id: 'lineage-unity-catalog', category: 'governance', priority: 'high',
      title: 'Confirmar os objetos Databricks e conectar a linhagem oficial',
      rationale: `${complete.length} caminho(s) Databricks completo(s) foram recuperados do Power BI. Isso cria um mapa candidato, mas ainda não prova existência, permissões ou atualidade no Unity Catalog.`,
      action: 'Validar catalogo.schema.tabela e privilégios com a identidade de teste, revisar owners e certificação e, se aplicável, configurar a integração oficial de metadados Power BI para exibir os relatórios como downstream das tabelas. O conector oficial de metadados não substitui OAuth/OBO nas consultas.',
      evidence: complete.slice(0, 8).map((item) => `${item.powerBITable} → ${item.fullyQualifiedName}`),
      reference: references.lineage,
    })
    recommendations.push({
      id: 'databricks-query-performance', category: 'performance', priority: directQuery ? 'high' : 'medium',
      title: 'Medir e otimizar o caminho Power BI → Databricks SQL',
      rationale: `${directQuery} partição(ões) DirectQuery e ${complete.length} fonte(s) Databricks mapeada(s) indicam que a latência pode depender de consulta, warehouse, modelo e renderização.`,
      action: 'Capturar baseline e destino no mesmo contexto, separar DAX/DirectQuery/exibição, revisar Query Profile e pushdown de filtros/agregações e somente então avaliar layout físico, liquid clustering ou predictive optimization conforme o tipo da tabela e o workload.',
      evidence: [`${directQuery} partições DirectQuery`, `${visuals} visuais no relatório`, ...complete.slice(0, 4).map((item) => item.fullyQualifiedName!)],
      reference: references.optimization,
    })
  }

  if (incomplete.length || !spec.source.hasReadableModel) {
    recommendations.push({
      id: 'lineage-coverage', category: 'governance', priority: 'high',
      title: 'Ampliar a extração antes de fechar o plano de migração',
      rationale: `${incomplete.length} fonte(s) Databricks sem nome triplo completo; modelo legível: ${spec.source.hasReadableModel ? 'sim' : 'não'}. Lacunas de modelo podem esconder medidas, joins e regras.`,
      action: 'Exportar PBIT/PBIP ou usar um adaptador autorizado para recuperar o modelo. Não inferir tabelas, DAX ou RLS ausentes e repetir a baseline depois da nova extração.',
      evidence: [...incomplete.slice(0, 6).map((item) => `${item.powerBITable}: ${[item.catalog, item.schema, item.table].filter(Boolean).join('.') || 'caminho não identificado'}`), ...(!spec.source.hasReadableModel ? ['DataModel binário ou modelo semântico não legível'] : [])],
      reference: references.lineage,
    })
  }

  recommendations.push({
    id: 'semantic-ontology', category: 'ontology', priority: measures ? 'high' : 'medium',
    title: 'Transformar indicadores críticos em semântica governada',
    rationale: `${measures} medida(s) DAX foram recuperadas como expressões, sem avaliação. Reutilizar terminologia sem reconciliar a regra pode perpetuar divergências.`,
    action: 'Priorizar KPIs por uso e risco, revisar DAX e contexto de filtro, criar metric views somente após reconciliação e documentar conceitos, sinônimos, owners e fontes certificadas na ontologia. Avaliar Power BI como fonte externa de conhecimento sem tratar snippets como permissão de dados.',
    evidence: [`${measures} medidas DAX`, `${tables.reduce((total, table) => total + table.columns.filter((column) => column.expression).length, 0)} colunas calculadas`, `${spec.model.relationships.length} relacionamentos`],
    reference: references.ontology,
  })

  recommendations.push({
    id: 'security-identity', category: 'security', priority: roles ? 'high' : 'medium',
    title: roles ? 'Reprojetar RLS/OLS por identidade e testar acesso negado' : 'Confirmar segurança fora do arquivo e testar o destino',
    rationale: roles ? `${roles} papel(is) e suas regras foram recuperados, mas membros e equivalência de identidade não são migrados pelo assessment.` : 'Nenhum papel RLS explícito foi recuperado; isso não comprova ausência de RLS/OLS, permissões no serviço ou políticas na fonte.',
    action: 'Mapear usuários a grupos, aplicar menor privilégio no Unity Catalog e avaliar row filters/column masks quando couber. Executar aceite com duas identidades, incluindo um acesso negado, e manter tokens somente no BFF.',
    evidence: [`${roles} papéis RLS legíveis`, `${spec.model.roles.reduce((total, role) => total + role.permissions.length, 0)} regras RLS`, `${complete.length} objetos Databricks para revisão de privilégios`],
    reference: references.security,
  })

  recommendations.push({
    id: 'governance-acceptance', category: 'governance', priority: 'medium',
    title: 'Versionar a baseline e formalizar o aceite da transformação',
    rationale: 'A impressão digital identifica a estrutura analisada, mas não registra owners, aprovação empresarial, qualidade dos dados ou comportamento em produção.',
    action: 'Associar baseline, evidências e tempos à versão do relatório, nomear responsáveis pelos dados e pela semântica, registrar critérios de valores/performance/segurança e preservar o histórico fora da memória da tela antes do piloto ampliado.',
    evidence: [`${tables.length} tabelas`, `${spec.model.relationships.length} joins`, `${visuals} visuais sob controle de baseline`],
    reference: references.governance,
  })

  if (visuals > 10) {
    recommendations.push({
      id: 'visual-performance', category: 'performance', priority: 'medium',
      title: 'Separar gargalos de consulta e de apresentação',
      rationale: `${visuals} visuais podem gerar consultas, espera e trabalho de renderização concorrentes; uma melhoria de SQL não garante abertura mais rápida do relatório.`,
      action: 'Comparar abertura do relatório e duração por visual, investigar primeiro os maiores tempos e revisar quantidade de visuais por página, campos, imagens e interações antes de atribuir o gargalo ao Databricks.',
      evidence: [`${visuals} visuais`, `${spec.report.pages.length} páginas`, 'Tempos de origem e destino ainda não coletados'],
      reference: references.performance,
    })
  }

  return recommendations
}
