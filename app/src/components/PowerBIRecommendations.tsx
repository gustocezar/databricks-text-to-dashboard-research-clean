import { BookOpenCheck, ExternalLink, Gauge, GitBranch, ShieldCheck } from 'lucide-react'
import type { PowerBIRecommendationCategory, PowerBIReportSpec } from '../../shared/powerbi'

const categoryLabels: Record<PowerBIRecommendationCategory, string> = {
  performance: 'Performance', governance: 'Governança', ontology: 'Ontologia', security: 'Segurança',
}
const priorityLabels = { high: 'Prioridade alta', medium: 'Prioridade média', low: 'Prioridade baixa' } as const

function CategoryIcon({ category }: { category: PowerBIRecommendationCategory }) {
  if (category === 'performance') return <Gauge size={19} />
  if (category === 'ontology') return <BookOpenCheck size={19} />
  if (category === 'security') return <ShieldCheck size={19} />
  return <GitBranch size={19} />
}

export function PowerBIRecommendations({ spec }: { spec: PowerBIReportSpec }) {
  return <section className="powerbi-recommendations" aria-labelledby={`recommendations-${spec.assessment.baselineId}`}>
    <div className="section-heading"><div><p className="overline">RECOMENDAÇÕES AGÊNTICAS</p><h3 id={`recommendations-${spec.assessment.baselineId}`}>Próximas melhorias por evidência</h3></div><p>{spec.assessment.recommendations.length} ações priorizadas · recomendações não são alterações executadas.</p></div>
    <div className="powerbi-recommendation-grid">{spec.assessment.recommendations.map((recommendation) => <article key={recommendation.id} className={`priority-${recommendation.priority}`}>
      <div className="powerbi-recommendation-heading"><span><CategoryIcon category={recommendation.category} />{categoryLabels[recommendation.category]}</span><small>{priorityLabels[recommendation.priority]}</small></div>
      <h4>{recommendation.title}</h4>
      <p>{recommendation.rationale}</p>
      <details><summary>Ação recomendada e evidências</summary><p>{recommendation.action}</p><ul>{recommendation.evidence.map((item) => <li key={item}>{item}</li>)}</ul></details>
      {recommendation.reference && <a href={recommendation.reference.url} target="_blank" rel="noreferrer">{recommendation.reference.label}<ExternalLink size={14} /></a>}
    </article>)}</div>
  </section>
}
