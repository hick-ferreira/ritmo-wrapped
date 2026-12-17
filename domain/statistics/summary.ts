import type { Activity, NormalizedActivityType } from '../activities/types'
import { isPositiveFinite } from '../activities/validation'
import { dayKey } from '../../utils/dates'

/** Soma de uma métrica; `seconds`/`meters` ficam indefinidos se NENHUMA atividade a possui (não zero). */
export type Total = { value?: number; counted: number; missing: number }

export type Summary = {
  /** Atividades registradas (sessões encadeadas contam separadamente). */
  activityCount: number
  activeDays: number
  distanceMeters: Total
  /** Tempo cronometrado ("Tempo" do Garmin), em movimento e decorrido: nunca misturados. */
  timerTimeSeconds: Total
  movingTimeSeconds: Total
  elapsedTimeSeconds: Total
  /** Média simples de distância entre atividades COM distância válida. */
  averageDistanceMeters?: number
  indoorCount: number
  byType: Partial<Record<NormalizedActivityType, { count: number; distanceMeters?: number }>>
}

function total(list: readonly Activity[], pick: (a: Activity) => number | undefined): Total {
  let sum = 0, counted = 0
  for (const a of list) {
    const v = pick(a)
    if (isPositiveFinite(v)) { sum += v; counted++ }
  }
  return { value: counted ? sum : undefined, counted, missing: list.length - counted }
}

export function summarize(list: readonly Activity[]): Summary {
  const distanceMeters = total(list, (a) => a.distanceMeters)
  const byType: Summary['byType'] = {}
  for (const a of list) {
    const e = (byType[a.normalizedType] ??= { count: 0 })
    e.count++
    if (isPositiveFinite(a.distanceMeters)) e.distanceMeters = (e.distanceMeters ?? 0) + a.distanceMeters
  }
  return {
    activityCount: list.length,
    activeDays: new Set(list.map((a) => dayKey(a.startDate)).filter(Boolean)).size,
    distanceMeters,
    timerTimeSeconds: total(list, (a) => a.timerTimeSeconds),
    movingTimeSeconds: total(list, (a) => a.movingTimeSeconds),
    elapsedTimeSeconds: total(list, (a) => a.elapsedTimeSeconds),
    averageDistanceMeters: distanceMeters.counted ? distanceMeters.value! / distanceMeters.counted : undefined,
    indoorCount: list.filter((a) => a.indoor).length,
    byType,
  }
}
