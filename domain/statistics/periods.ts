import type { Activity } from '../activities/types'
import { dayKey, monthKey } from '../../utils/dates'
import { isPositiveFinite } from '../activities/validation'
import { filterActivities, type ActivityFilter } from './filter'
import { countSessions } from './sessions'
import { summarize, type Summary } from './summary'

/** Período coberto pelo arquivo (datas locais ISO da primeira e da última atividade). */
export type DataRange = { firstDate?: string; lastDate?: string }

export type MonthStatus = 'outside-coverage' | 'no-activities' | 'ok'
export type MonthBucket = {
  month: number // 1–12
  key: string // YYYY-MM
  status: MonthStatus
  activityCount: number
  /** Corridas por dia no mês (ver `sessions.ts`). */
  sessionCount: number
  /** Indefinido se não houver distância válida no mês (≠ zero). */
  distanceMeters?: number
}

/** 12 meses do ano. Meses fora do intervalo do arquivo ficam "outside-coverage" (sem dado, não zero). */
export function monthlySeries(list: readonly Activity[], year: number, range: DataRange): MonthBucket[] {
  const firstM = range.firstDate ? monthKey(range.firstDate) : undefined
  const lastM = range.lastDate ? monthKey(range.lastDate) : undefined
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1
    const key = `${year}-${String(month).padStart(2, '0')}`
    const inRange = !!firstM && !!lastM && key >= firstM && key <= lastM
    const acts = list.filter((a) => monthKey(a.startDate) === key)
    const dist = acts.filter((a) => isPositiveFinite(a.distanceMeters))
    return {
      month, key,
      status: acts.length ? 'ok' : inRange ? 'no-activities' : 'outside-coverage',
      activityCount: acts.length,
      sessionCount: countSessions(acts),
      distanceMeters: dist.length ? dist.reduce((s, a) => s + a.distanceMeters!, 0) : undefined,
    } satisfies MonthBucket
  })
}

/** Mês de maior volume (distância). Empate: o mais antigo. */
export function busiestMonth(series: readonly MonthBucket[]): MonthBucket | undefined {
  return series
    .filter((m) => isPositiveFinite(m.distanceMeters))
    .sort((a, b) => b.distanceMeters! - a.distanceMeters! || a.month - b.month)[0]
}

/**
 * Período de análise de um ano: a parte do ano coberta pelo arquivo. É a ÚNICA definição usada por
 * retrospectiva e painel, para que as mesmas métricas nunca divirjam entre telas.
 * Sem intervalo do arquivo, recorre aos dias das próprias atividades (`fallback`).
 */
export function periodInYear(year: number, range: DataRange, fallback?: { first: string; last: string }): { from: string; to: string } {
  const firstData = range.firstDate ? dayKey(range.firstDate) : undefined
  const lastData = range.lastDate ? dayKey(range.lastDate) : undefined
  const [y0, y1] = [`${year}-01-01`, `${year}-12-31`]
  const a = firstData ?? fallback?.first ?? y0
  const b = lastData ?? fallback?.last ?? y1
  return { from: a > y0 ? a : y0, to: b < y1 ? b : y1 }
}

export type YearCoverage = 'range-spans-year' | 'partial-start' | 'partial-end' | 'partial-both' | 'no-data'

/**
 * Relação entre o ano e o intervalo do arquivo. "range-spans-year" significa que o arquivo
 * ABRANGE o ano, não que o ano esteja comprovadamente completo (pode haver atividades não exportadas).
 */
export function yearCoverage(year: number, range: DataRange): YearCoverage {
  const first = range.firstDate && dayKey(range.firstDate)
  const last = range.lastDate && dayKey(range.lastDate)
  if (!first || !last) return 'no-data'
  const [y0, y1] = [`${year}-01-01`, `${year}-12-31`]
  if (last < y0 || first > y1) return 'no-data'
  const startsLate = first > y0
  const endsEarly = last < y1
  return startsLate && endsEarly ? 'partial-both' : startsLate ? 'partial-start' : endsEarly ? 'partial-end' : 'range-spans-year'
}

/** (novo − anterior) / anterior × 100. Indefinido se anterior ausente ou zero. */
export function percentChange(current: number | undefined, previous: number | undefined): number | undefined {
  if (!isPositiveFinite(previous) || typeof current !== 'number' || !Number.isFinite(current)) return undefined
  return ((current - previous) / previous) * 100
}

export type YearComparison = {
  year: number
  previousYear: number
  comparable: boolean
  /** Motivo quando não comparável (pt-BR). */
  reason?: string
  /** Janela usada nos dois anos, "MM-DD". */
  window?: { from: string; to: string }
  current?: Summary
  previous?: Summary
  distancePercent?: number
}

/**
 * Compara o ano com o anterior em janelas de mesma duração (mesmo intervalo mês/dia).
 * Só é "comparável" se o arquivo cobre a janela inteira nos dois anos.
 */
export function compareYearOverYear(
  list: readonly Activity[], year: number, range: DataRange, filter: Omit<ActivityFilter, 'year' | 'fromDay' | 'toDay'> = {},
): YearComparison {
  const previousYear = year - 1
  const first = range.firstDate && dayKey(range.firstDate)
  const last = range.lastDate && dayKey(range.lastDate)
  const fail = (reason: string): YearComparison => ({ year, previousYear, comparable: false, reason })
  if (!first || !last) return fail('Sem intervalo de datas conhecido.')

  const from = '01-01'
  const to = last >= `${year}-12-31` ? '12-31' : last.startsWith(`${year}-`) ? last.slice(5) : undefined
  if (!to) return fail(`Não há dados de ${year} no arquivo.`)

  const window = { from, to }
  const wCur = [`${year}-${from}`, `${year}-${to}`] as const
  const wPrev = [`${previousYear}-${from}`, `${previousYear}-${to}`] as const
  if (first > wPrev[0]) {
    return { ...fail(`O arquivo começa em ${first.split('-').reverse().join('/')}: a janela de ${previousYear} não está totalmente coberta.`), window }
  }
  const current = summarize(filterActivities(list, { ...filter, fromDay: wCur[0], toDay: wCur[1] }))
  const previous = summarize(filterActivities(list, { ...filter, fromDay: wPrev[0], toDay: wPrev[1] }))
  const pct = percentChange(current.distanceMeters.value, previous.distanceMeters.value)
  return {
    year, previousYear, window, current, previous, comparable: true, distancePercent: pct,
    reason: pct === undefined ? `Sem distância em ${previousYear} para calcular a variação.` : undefined,
  }
}
