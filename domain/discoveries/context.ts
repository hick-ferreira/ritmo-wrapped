import type { Activity } from '../activities/types'
import { isPositiveFinite } from '../activities/validation'
import { dayKey } from '../../utils/dates'
import {
  filterActivities, scopeLabel, summarize, yearCoverage,
  type DataRange, type Summary, type YearCoverage,
 periodInYear } from '../statistics'
import type { Discovery, DiscoveryInput } from './types'

export type Ctx = {
  input: DiscoveryInput
  year: number
  /** Atividades elegíveis do ano (escopo e esteira aplicados). */
  acts: Activity[]
  withDistance: Activity[]
  summary: Summary
  range: DataRange
  period: { from: string; to: string }
  periodDays: number
  yearCov: YearCoverage
  partialYear: boolean
  includeIndoor: boolean
  scopeName: string
}

export function buildContext(input: DiscoveryInput): Ctx | undefined {
  const includeIndoor = input.includeIndoor ?? true
  const acts = filterActivities(input.activities, { year: input.year, scope: input.scope, includeIndoor })
  if (acts.length === 0) return undefined
  const days = acts.map((a) => dayKey(a.startDate)!).sort()
  // Período com cobertura do arquivo dentro do ano (definição compartilhada com o painel).
  const { from, to } = periodInYear(input.year, input.range, { first: days[0]!, last: days.at(-1)! })
  const yearCov = yearCoverage(input.year, input.range.firstDate ? input.range : { firstDate: acts[0]!.startDate, lastDate: acts.at(-1)!.startDate })
  const periodDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
  return {
    input, year: input.year, acts, withDistance: acts.filter((a) => isPositiveFinite(a.distanceMeters)),
    summary: summarize(acts), range: input.range, period: { from, to }, periodDays: Math.max(periodDays, 1),
    yearCov, partialYear: yearCov !== 'range-spans-year', includeIndoor, scopeName: scopeLabel(input.scope),
  }
}

export const COL = {
  type: 'Tipo de atividade', date: 'Data', distance: 'Distância', timer: 'Tempo', moving: 'Tempo em movimento',
  elapsed: 'Tempo transcorrido', elevation: 'Subida total', pace: 'Velocidade média (ritmo)',
} as const

/** Ressalvas que valem para qualquer descoberta do recorte. */
export function baseLimitations(ctx: Ctx): string[] {
  const out: string[] = []
  if (ctx.partialYear) out.push('Período parcial: o arquivo não cobre o ano inteiro; o que aparece vale só para o período com dados.')
  if (ctx.includeIndoor && ctx.summary.indoorCount > 0) out.push(`Inclui ${ctx.summary.indoorCount} atividade(s) em esteira, cuja distância costuma ser estimada.`)
  return out
}

/** Confiança conforme a parcela de atividades sem o dado; > 50% sem dado = não exibir. */
export function confidenceFor(used: number, excluded: number): 'alta' | 'media' | undefined {
  const total = used + excluded
  if (total === 0 || used === 0) return undefined
  const share = excluded / total
  return share > 0.5 ? undefined : share > 0.1 ? 'media' : 'alta'
}

export type RuleResult = Discovery | string // string = motivo do descarte
export type Rule = { id: string; run: (ctx: Ctx) => RuleResult }
