import type { Cell } from './dashboard'

const normalizedName = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')

export function isIdentifierName(columnName: string): boolean {
  const name = normalizedName(columnName)
  return /(^|_)(id|codigo|code|key|sk|pk|fk)($|_)/.test(name) || /(id|codigo|code)$/.test(name)
}

export function isTimePartName(columnName: string): boolean {
  const name = normalizedName(columnName)
  return /(^|_)(data|date|dia|day|mes|month|ano|year|periodo|period|trimestre|quarter|semana|week)($|_)/.test(name)
    || /fiscal(year|quarter|month|week|day)$/.test(name)
}

const standard = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
// Taxas pequenas não podem virar "0" por causa do limite de duas casas.
const small = new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 3 })

/** Formato pt-BR para leitura. IDs, anos e outras partes de data ficam sem separador de milhar. */
export function formatCell(value: Cell, columnName?: string): string {
  if (value === null) return '—'
  if (typeof value !== 'number') return String(value)
  if (columnName !== undefined && (isIdentifierName(columnName) || isTimePartName(columnName))) return String(value)
  return (value !== 0 && Math.abs(value) < 1 ? small : standard).format(value)
}
