import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { DashboardQuerySpec, GenieSeal } from '../shared/dashboard'
import { labelGenieAnswer, type GenieCertification } from './databricks-genie'

const field = z.object({ id: z.string().min(1) })
const schema = z.object({
  kind: z.literal('GenieCertification'), version: z.literal(1), report: z.string(), generatedAt: z.iso.datetime(),
  target: z.object({ catalog: z.string().min(1), schema: z.string().min(1) }),
  metricViews: z.array(z.object({ base: z.string(), name: z.string().min(1) })),
  dimensions: z.array(z.object({ base: z.string(), id: z.string().min(1) })),
  checks: z.array(z.object({ id: z.string(), title: z.string(), metricView: z.string().min(1), values: z.array(field) })),
  additive: z.array(z.string()).optional(),
})

/** Sem arquivo não há selo. Arquivo ilegível impede a subida: um selo silenciosamente ausente pareceria aprovação. */
export function loadGenieCertification(path: string | undefined): GenieCertification | undefined {
  if (!path?.trim()) return undefined
  try { return schema.parse(JSON.parse(readFileSync(path.trim(), 'utf8'))) } catch {
    throw new Error('GENIE_CERTIFICATION_FILE não aponta para um genie-selo.json válido. Gere o arquivo com npm run powerbi:comparar.')
  }
}

export function sealQuery(certification: GenieCertification, sql: string | undefined): GenieSeal {
  const { trust, label, reason } = labelGenieAnswer(certification, certification.checks, sql)
  return { trust, label, reason, certifiedAt: certification.generatedAt }
}

/** Uma consulta conferida por inteiro não garante a parte que coube na tela. */
export function sealCutResult(seal: GenieSeal): GenieSeal {
  return seal.trust === 'outside' ? seal : { ...seal, trust: 'certified-measures', label: 'Medidas homologadas, resultado cortado', reason: `${seal.reason}, mas o resultado veio cortado e só parte das linhas aparece` }
}

/** A resposta inteira vale o que vale a consulta menos confiável. `complete` é falso quando alguma consulta não foi lida. */
export function sealAnswer(certification: GenieCertification, queries: DashboardQuerySpec[], complete: boolean): GenieSeal {
  if (!queries.length || !complete) return { ...sealQuery(certification, undefined), reason: queries.length ? 'nem todas as consultas da resposta puderam ser conferidas' : 'a resposta veio sem consulta aos dados' }
  const seals = queries.map((item) => item.seal ?? sealQuery(certification, item.query))
  return seals.find((item) => item.trust === 'outside') ?? seals.find((item) => item.trust === 'certified-measures') ?? seals[0]!
}
