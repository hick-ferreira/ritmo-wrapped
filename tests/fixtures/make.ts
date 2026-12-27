/** Fábrica de atividades SINTÉTICAS para testes. */
import type { Activity, NormalizedActivityType } from '../../domain/activities/types'

let seq = 0
export function act(o: {
  date: string; type?: NormalizedActivityType; km?: number; m?: number; timer?: number; moving?: number
  elapsed?: number; pace?: number; indoor?: boolean; up?: number; cad?: number
}): Activity {
  seq++
  const meters = o.m ?? (o.km === undefined ? undefined : o.km * 1000)
  return {
    id: `t${seq}`, source: 'garmin-csv', normalizedType: o.type ?? 'run', startDate: o.date,
    distanceMeters: meters, timerTimeSeconds: o.timer, movingTimeSeconds: o.moving,
    elapsedTimeSeconds: o.elapsed, averagePaceSecondsPerKm: o.pace, indoor: o.indoor,
    elevationGainMeters: o.up, averageCadenceSpm: o.cad, availableMetrics: [], warnings: [], rawRowIndex: seq,
  }
}
