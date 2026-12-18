import type { Activity } from '../activities/types'
import { isPositiveFinite } from '../activities/validation'
import { addDays, dayKey, dayNumber, daysBetween, hourOf, weekdayIndex, weekStartKey } from '../../utils/dates'

const byStart = (a: Activity, b: Activity) => a.startDate.localeCompare(b.startDate)

// ---------- dia ----------
export type DayTotal = { day: string; distanceMeters?: number; activityCount: number; distanceCount: number }

export function dayTotals(list: readonly Activity[]): DayTotal[] {
  const map = new Map<string, DayTotal>()
  for (const a of list) {
    const day = dayKey(a.startDate)
    if (!day) continue
    const t = map.get(day) ?? { day, activityCount: 0, distanceCount: 0 }
    t.activityCount++
    if (isPositiveFinite(a.distanceMeters)) {
      t.distanceMeters = (t.distanceMeters ?? 0) + a.distanceMeters
      t.distanceCount++
    }
    map.set(day, t)
  }
  return [...map.values()].sort((a, b) => a.day.localeCompare(b.day))
}

/** Maior dia por soma de distância. Exige ≥ 2 atividades com distância no dia (é soma de sessões). */
export function biggestDay(list: readonly Activity[]): DayTotal | undefined {
  return dayTotals(list)
    .filter((d) => d.distanceCount >= 2 && isPositiveFinite(d.distanceMeters))
    .sort((a, b) => b.distanceMeters! - a.distanceMeters! || a.day.localeCompare(b.day))[0]
}

// ---------- sequências ----------
export type Streak = { length: number; from: string; to: string }

function longestRun(keys: readonly string[], next: (k: string) => string | undefined): Streak | undefined {
  let best: Streak | undefined
  let cur: Streak | undefined
  for (const k of keys) {
    cur = cur && next(cur.to) === k ? { ...cur, length: cur.length + 1, to: k } : { length: 1, from: k, to: k }
    if (!best || cur.length > best.length) best = cur // empate: mantém a mais antiga
  }
  return best
}

/** Maior série de dias locais consecutivos com ao menos uma atividade. */
export function longestDayStreak(list: readonly Activity[]): Streak | undefined {
  const days = [...new Set(list.map((a) => dayKey(a.startDate)).filter((d): d is string => !!d))].sort()
  return longestRun(days, (k) => addDays(k, 1))
}

/** Maior série de semanas (segunda a domingo) consecutivas com ao menos uma atividade. `from`/`to` são segundas-feiras. */
export function longestWeekStreak(list: readonly Activity[]): Streak | undefined {
  const weeks = [...new Set(list.map((a) => weekStartKey(a.startDate)).filter((d): d is string => !!d))].sort()
  return longestRun(weeks, (k) => addDays(k, 7))
}

// ---------- hábitos ----------
export type WeekdayProfile = { counts: number[]; total: number; leader: number; leaderShare: number; ratioToUniform: number }

export function weekdayProfile(list: readonly Activity[]): WeekdayProfile | undefined {
  const counts = new Array(7).fill(0) as number[]
  for (const a of list) {
    const day = dayKey(a.startDate)
    const i = day ? weekdayIndex(day) : undefined
    if (i !== undefined) counts[i]!++
  }
  const total = counts.reduce((s, c) => s + c, 0)
  if (!total) return undefined
  const leader = counts.indexOf(Math.max(...counts)) // empate: o primeiro da semana
  return { counts, total, leader, leaderShare: counts[leader]! / total, ratioToUniform: counts[leader]! / (total / 7) }
}

export type DayPart = 'madrugada' | 'manha' | 'tarde' | 'noite'
export const DAY_PART_LABEL: Record<DayPart, string> = {
  madrugada: 'de madrugada (antes das 6h)', manha: 'de manhã (6h às 12h)',
  tarde: 'à tarde (12h às 18h)', noite: 'à noite (a partir das 18h)',
}
export type StartTimeProfile = { counts: Record<DayPart, number>; total: number; leader: DayPart; leaderShare: number }

const partOf = (h: number): DayPart => (h < 6 ? 'madrugada' : h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite')

/** Faixa do horário de início (relógio local do dispositivo). */
export function startTimeProfile(list: readonly Activity[]): StartTimeProfile | undefined {
  const counts: Record<DayPart, number> = { madrugada: 0, manha: 0, tarde: 0, noite: 0 }
  for (const a of list) {
    const h = hourOf(a.startDate)
    if (h !== undefined) counts[partOf(h)]++
  }
  const total = Object.values(counts).reduce((s, c) => s + c, 0)
  if (!total) return undefined
  const order: DayPart[] = ['madrugada', 'manha', 'tarde', 'noite']
  const leader = order.reduce((best, p) => (counts[p] > counts[best] ? p : best), order[0]!)
  return { counts, total, leader, leaderShare: counts[leader] / total }
}

// ---------- intervalos e marcos ----------
export type Gap = { lastDayBefore: string; returnDay: string; daysWithout: number }

/** Maior intervalo de dias sem atividade entre duas atividades do arquivo, com no mínimo `minDays` dias vazios. */
export function longestGap(list: readonly Activity[], minDays = 21): Gap | undefined {
  const days = [...new Set(list.map((a) => dayKey(a.startDate)).filter((d): d is string => !!d))].sort()
  let best: Gap | undefined
  for (let i = 1; i < days.length; i++) {
    const without = (daysBetween(days[i - 1]!, days[i]!) ?? 0) - 1
    if (without >= minDays && (!best || without > best.daysWithout)) {
      best = { lastDayBefore: days[i - 1]!, returnDay: days[i]!, daysWithout: without }
    }
  }
  return best
}

export type Crossing = { thresholdMeters: number; day: string; activityId: string }

/** Dia em que a distância acumulada da lista cruza cada múltiplo de `stepMeters` (padrão 500 km). */
export function milestoneCrossings(list: readonly Activity[], stepMeters = 500_000): Crossing[] {
  const out: Crossing[] = []
  let acc = 0
  let next = stepMeters
  for (const a of [...list].filter((x) => isPositiveFinite(x.distanceMeters)).sort(byStart)) {
    acc += a.distanceMeters!
    while (acc >= next) {
      out.push({ thresholdMeters: next, day: dayKey(a.startDate)!, activityId: a.id })
      next += stepMeters
    }
  }
  return out
}

export const LONG_RUN_THRESHOLDS = [
  { id: 'marathon', label: 'maratona', meters: 42_195 },
  { id: 'half', label: 'meia maratona', meters: 21_097.5 },
  { id: 'ten', label: '10 km', meters: 10_000 },
] as const

/** Maior marco de distância atingido na lista e a primeira atividade que o alcançou. */
export function firstLongRun(list: readonly Activity[]): { label: string; meters: number; activity: Activity } | undefined {
  const sorted = [...list].filter((a) => isPositiveFinite(a.distanceMeters)).sort(byStart)
  for (const t of LONG_RUN_THRESHOLDS) {
    const activity = sorted.find((a) => a.distanceMeters! >= t.meters)
    if (activity) return { label: t.label, meters: t.meters, activity }
  }
  return undefined
}

// ---------- elevação ----------
export type ElevationSummary = { meters?: number; counted: number; eligible: number; coverage: number }

/** Soma de "Subida total". Esteira não entra. Sem dado ≠ zero; `coverage` = parcela com o dado. */
export function elevationSummary(list: readonly Activity[]): ElevationSummary {
  const outdoor = list.filter((a) => !a.indoor)
  const withData = outdoor.filter((a) => typeof a.elevationGainMeters === 'number' && Number.isFinite(a.elevationGainMeters) && a.elevationGainMeters >= 0)
  return {
    meters: withData.length ? withData.reduce((s, a) => s + a.elevationGainMeters!, 0) : undefined,
    counted: withData.length, eligible: outdoor.length,
    coverage: outdoor.length ? withData.length / outdoor.length : 0,
  }
}

// ---------- evolução de ritmo ----------
export type DistanceBucket = { id: string; label: string; minMeters: number; maxMeters: number }
export const DISTANCE_BUCKETS: readonly DistanceBucket[] = [
  { id: '5k', label: '5 km', minMeters: 4500, maxMeters: 5500 },
  { id: '10k', label: '10 km', minMeters: 9500, maxMeters: 10500 },
  { id: '21k', label: '21 km', minMeters: 20000, maxMeters: 22500 },
]

export type PaceEvolution = {
  bucket: DistanceBucket
  midpointDay: string
  first: { secondsPerKm: number; medianSecondsPerKm: number; runs: number }
  second: { secondsPerKm: number; medianSecondsPerKm: number; runs: number }
  /** segundo − primeiro, em s/km (negativo = ritmo menor/mais rápido). */
  deltaSecondsPerKm: number
  deltaPercent: number
}

function halfPace(runs: readonly Activity[]) {
  const t = runs.reduce((s, a) => s + a.timerTimeSeconds!, 0)
  const d = runs.reduce((s, a) => s + a.distanceMeters!, 0)
  const each = runs.map((a) => a.timerTimeSeconds! / (a.distanceMeters! / 1000)).sort((x, y) => x - y)
  const mid = Math.floor(each.length / 2)
  const median = each.length % 2 ? each[mid]! : (each[mid - 1]! + each[mid]!) / 2
  return { secondsPerKm: t / (d / 1000), medianSecondsPerKm: median, runs: runs.length }
}

/**
 * Compara o ritmo agregado (tempo cronometrado ÷ distância) da 1ª e da 2ª metade do período
 * [fromDay, toDay], só em corridas ao ar livre de uma faixa de distância. Exige `minPerHalf`
 * corridas em cada metade. É uma diferença observada: terreno, clima e esforço não são controlados.
 */
export function paceEvolution(
  list: readonly Activity[], bucket: DistanceBucket, fromDay: string, toDay: string, minPerHalf = 8,
): PaceEvolution | undefined {
  const [a, b] = [dayNumber(fromDay), dayNumber(toDay)]
  if (a === undefined || b === undefined || b <= a) return undefined
  const mid = Math.floor((a + b) / 2)
  const midpointDay = addDays(fromDay, mid - a)!
  const runs = list.filter((x) =>
    !x.indoor && isPositiveFinite(x.timerTimeSeconds) && isPositiveFinite(x.distanceMeters) &&
    x.distanceMeters >= bucket.minMeters && x.distanceMeters <= bucket.maxMeters)
  const first = runs.filter((x) => dayKey(x.startDate)! <= midpointDay)
  const second = runs.filter((x) => dayKey(x.startDate)! > midpointDay)
  if (first.length < minPerHalf || second.length < minPerHalf) return undefined
  const [p1, p2] = [halfPace(first), halfPace(second)]
  return {
    bucket, midpointDay, first: p1, second: p2,
    deltaSecondsPerKm: p2.secondsPerKm - p1.secondsPerKm,
    deltaPercent: ((p2.secondsPerKm - p1.secondsPerKm) / p1.secondsPerKm) * 100,
  }
}

// ---------- equivalências ilustrativas ----------
export const MARATHON_METERS = 42_195
export const EARTH_EQUATOR_METERS = 40_075_000
/** Altura oficial do Monte Everest (medição conjunta China–Nepal, 2020): 8.848,86 m. */
export const EVEREST_METERS = 8848.86

/** Quebra uma duração em dias inteiros e horas arredondadas (23h30 ou mais vira o dia seguinte). */
export function daysAndHours(seconds: number): { days: number; hours: number } | undefined {
  if (!isPositiveFinite(seconds)) return undefined
  let days = Math.floor(seconds / 86_400)
  let hours = Math.round((seconds - days * 86_400) / 3_600)
  if (hours === 24) { days += 1; hours = 0 }
  return { days, hours }
}

export type Equivalence = { id: 'marathons' | 'earth'; value: number; constantMeters: number; constantLabel: string }

/** Equivalências só quando o total é ≥ 0,5 da constante (evita "0,1 volta ao mundo"). Ilustrativas. */
export function equivalences(totalMeters: number | undefined): Equivalence[] {
  if (!isPositiveFinite(totalMeters)) return []
  const list: Equivalence[] = [
    { id: 'marathons', value: totalMeters / MARATHON_METERS, constantMeters: MARATHON_METERS, constantLabel: 'maratona = 42,195 km' },
    { id: 'earth', value: totalMeters / EARTH_EQUATOR_METERS, constantMeters: EARTH_EQUATOR_METERS, constantLabel: 'circunferência da Terra no equador ≈ 40.075 km' },
  ]
  return list.filter((e) => e.value >= 0.5)
}
