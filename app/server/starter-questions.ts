export const DEFAULT_STARTER_QUESTIONS = [
  'Resuma os principais indicadores disponíveis nesta base.',
  'Mostre a evolução dos resultados ao longo do tempo.',
  'Quais dimensões concentram os maiores resultados?',
  'Quais valores estão fora do padrão e merecem atenção?',
]

export function parseStarterQuestions(value: string | undefined) {
  if (!value?.trim()) return DEFAULT_STARTER_QUESTIONS
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return DEFAULT_STARTER_QUESTIONS
    const questions = [...new Set(parsed
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length >= 3 && item.length <= 500))]
    return questions.length >= 3 ? questions.slice(0, 5) : DEFAULT_STARTER_QUESTIONS
  } catch {
    return DEFAULT_STARTER_QUESTIONS
  }
}
