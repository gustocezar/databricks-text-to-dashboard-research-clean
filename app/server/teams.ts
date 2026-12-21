import express, { type Application } from 'express'
import { App, ExpressAdapter } from '@microsoft/teams.apps'
import { AdaptiveCard, OpenUrlAction, TextBlock } from '@microsoft/teams.cards'
import { config } from './config'

export function normalizeTeamsQuestion(value: string | undefined) {
  return (value || '').replace(/<at>.*?<\/at>/gi, ' ').replace(/\s+/g, ' ').trim()
}

export function buildDashboardRequestUrl(baseUrl: string, question: string) {
  const normalized = normalizeTeamsQuestion(question)
  if (normalized.length < 3 || normalized.length > 4_000) {
    throw new Error('A pergunta deve ter entre 3 e 4.000 caracteres.')
  }
  const url = new URL(baseUrl)
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password) {
    throw new Error('TEAMS_DASHBOARD_URL deve usar HTTPS; HTTP é permitido somente em loopback.')
  }
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw new Error('TEAMS_DASHBOARD_URL deve conter somente a origem do aplicativo.')
  }
  url.searchParams.set('question', normalized)
  url.searchParams.set('source', 'teams')
  return url.href
}

export function buildDashboardRequestCard(baseUrl: string, question: string) {
  const url = buildDashboardRequestUrl(baseUrl, question)
  return new AdaptiveCard(
    new TextBlock('Solicitação de dashboard recebida', { size: 'Large', weight: 'Bolder', wrap: true }),
    new TextBlock(normalizeTeamsQuestion(question), { wrap: true }),
    new TextBlock('Abra o link autenticado para revisar três modelos visuais, escolher um layout e gerar o dashboard. Depois você poderá baixar o HTML interativo.', { wrap: true, isSubtle: true }),
  )
    .withVersion('1.5')
    .with$schema('http://adaptivecards.io/schemas/adaptive-card.json')
    .withSpeak('Solicitação recebida. Abra o link autenticado para revisar e gerar o dashboard.')
    .withActions(new OpenUrlAction(url, { title: 'Revisar e gerar dashboard', style: 'positive' }))
}

export async function createTeamsRouter(): Promise<Application> {
  if (!config.teamsEnabled) throw new Error('A integração Teams não está configurada.')
  const router = express()
  const teams = new App({
    httpServerAdapter: new ExpressAdapter(router),
    clientId: config.teamsClientId,
    clientSecret: config.teamsClientSecret,
    tenantId: config.teamsTenantId,
  })

  teams.on('message', async ({ send, activity }) => {
    const question = normalizeTeamsQuestion(activity.text)
    if (question.length < 3 || question.length > 4_000) {
      await send('Descreva o dashboard em uma mensagem de 3 a 4.000 caracteres. Exemplo: Compare vendas com a meta por região neste ano.')
      return
    }
    await send(buildDashboardRequestCard(config.teamsDashboardUrl, question))
  })

  await teams.initialize()
  return router
}
