import type { Activity } from '../../domain/activities/types'
import { dayKey, getYear, monthKey } from '../../utils/dates'
import type { Coverage } from './types'

/** Cobertura do conjunto de atividades: período, anos, meses, dias ativos e contagem por modalidade. Única definição (importação e dados salvos). */
export function coverageOf(activities: readonly Pick<Activity, 'startDate' | 'normalizedType'>[]): Coverage {
  const dates = activities.map((a) => a.startDate).sort()
  const types: Record<string, number> = {}
  for (const a of activities) types[a.normalizedType] = (types[a.normalizedType] ?? 0) + 1
  return {
    firstDate: dates[0],
    lastDate: dates[dates.length - 1],
    years: [...new Set(dates.map((d) => getYear(d)!))].sort(),
    months: [...new Set(dates.map((d) => monthKey(d)!))].sort(),
    activeDays: new Set(dates.map((d) => dayKey(d)!)).size,
    types,
  }
}
