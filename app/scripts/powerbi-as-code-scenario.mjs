const supportedScenarios = new Set(['ENV-01', 'ENV-03', 'ENV-09'])

export function resolvePowerBIAsCodeScenario(value = process.env.POWERBI_AS_CODE_SCENARIO) {
  const scenarioId = value?.trim() || 'ENV-03'
  if (!supportedScenarios.has(scenarioId)) {
    throw new Error(`Cenário Power BI as Code não suportado: ${scenarioId}. Use ENV-01, ENV-03 ou ENV-09.`)
  }
  return scenarioId
}
