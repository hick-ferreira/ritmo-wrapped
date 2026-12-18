import type { Activity } from '../activities/types'
import { isPositiveFinite } from '../activities/validation'
import { dayKey, weekStartKey } from '../../utils/dates'
import { sessionKey } from './sessions'

/** Desempate determinístico: a atividade mais antiga. */
const byStart = (a: Activity, b: Activity) => a.startDate.localeCompare(b.startDate)

/** Maior atividade por distância (exige distância válida). */
export function longestActivity(list: readonly Activity[]): Activity | undefined {
  return [...list]
    .filter((a) => isPositiveFinite(a.distanceMeters))
    .sort((a, b) => b.distanceMeters! - a.distanceMeters! || byStart(a, b))[0]
}

export type PaceBasis = 'timer' | 'moving' | 'elapsed'
const TIME_OF: Record<PaceBasis, (a: Activity) => number | undefined> = {
  timer: (a) => a.timerTimeSeconds,
  moving: (a) => a.movingTimeSeconds,
  elapsed: (a) => a.elapsedTimeSeconds,
}

export type AggregatePace = {
  secondsPerKm?: number
  basis: PaceBasis
  /** Atividades com distância E tempo válidos na base escolhida. */
  activitiesUsed: number
  activitiesExcluded: number
}

/**
 * Ritmo médio do período = tempo total / distância total, apenas das atividades que têm
 * os dois dados na mesma base de tempo. Não é a média simples dos ritmos individuais.
 */
export function aggregatePace(list: readonly Activity[], basis: PaceBasis = 'timer'): AggregatePace {
  let t = 0, d = 0, used = 0
  for (const a of list) {
    const time = TIME_OF[basis](a)
    if (isPositiveFinite(time) && isPositiveFinite(a.distanceMeters)) { t += time; d += a.distanceMeters; used++ }
  }
  return {
    secondsPerKm: used ? t / (d / 1000) : undefined,
    basis, activitiesUsed: used, activitiesExcluded: list.length - used,
  }
}

/**
 * Melhor ritmo médio de uma atividade ("melhor resultado encontrado nos dados importados").
 * Só considera atividades com distância mínima, para não comparar trechos curtos com longos.
 * NÃO é recorde de 1/5/10 km: o CSV de resumo não tem parciais.
 * `maxDistanceMeters` (exclusivo) permite uma faixa, por exemplo de 2 a 5 km.
 */
export function fastestAveragePace(list: readonly Activity[], minDistanceMeters = 5000, maxDistanceMeters = Infinity): Activity | undefined {
  return [...list]
    .filter((a) => isPositiveFinite(a.averagePaceSecondsPerKm) && isPositiveFinite(a.distanceMeters) && a.distanceMeters >= minDistanceMeters && a.distanceMeters < maxDistanceMeters)
    .sort((a, b) => a.averagePaceSecondsPerKm! - b.averagePaceSecondsPerKm! || byStart(a, b))[0]
}

/** `sessionCount`: corridas por dia na semana (só atividades com distância), ver `sessions.ts`. */
export type WeekTotal = { weekStart: string; distanceMeters: number; sessionCount: number }

/** Semana (segunda a domingo, dias locais) com maior distância. */
export function biggestWeek(list: readonly Activity[]): WeekTotal | undefined {
  const weeks = new Map<string, WeekTotal>()
  const keys = new Map<string, Set<string>>()
  for (const a of list) {
    if (!isPositiveFinite(a.distanceMeters)) continue
    const key = weekStartKey(a.startDate)
    if (!key) continue
    const w = weeks.get(key) ?? { weekStart: key, distanceMeters: 0, sessionCount: 0 }
    w.distanceMeters += a.distanceMeters
    const set = keys.get(key) ?? new Set<string>()
    set.add(sessionKey(a))
    w.sessionCount = set.size
    keys.set(key, set)
    weeks.set(key, w)
  }
  return [...weeks.values()].sort((a, b) => b.distanceMeters - a.distanceMeters || a.weekStart.localeCompare(b.weekStart))[0]
}

export { dayKey }
