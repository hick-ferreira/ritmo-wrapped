import { describe, it, expect } from 'vitest'
import { SYNTHETIC_ACTIVITIES } from '../fixtures/synthetic-activities'
import { ACTIVITY_TYPE_LABELS, isRunningType } from '../../domain/activities/labels'
import { derivePaceSecondsPerKm, isPositiveFinite } from '../../domain/activities/validation'
import type { NormalizedActivityType } from '../../domain/activities/types'
import { formatPace } from '../../utils/formatters'

describe('modelo de atividade', () => {
  it('todo tipo normalizado possui rótulo em português', () => {
    const types: NormalizedActivityType[] = [
      'run', 'trail_run', 'walk', 'hike', 'ride', 'strength', 'swim', 'other', 'unknown',
    ]
    for (const t of types) expect(ACTIVITY_TYPE_LABELS[t]).toBeTruthy()
  })
  it('apenas corrida e corrida de trilha contam como corrida', () => {
    expect(isRunningType('run')).toBe(true)
    expect(isRunningType('trail_run')).toBe(true)
    for (const t of ['walk', 'hike', 'ride', 'strength', 'swim', 'other', 'unknown'] as const) {
      expect(isRunningType(t)).toBe(false)
    }
  })
  it('fixture: atividade sem distância não tem distância (ausente ≠ 0)', () => {
    const strength = SYNTHETIC_ACTIVITIES.find((a) => a.normalizedType === 'strength')!
    expect(strength.distanceMeters).toBeUndefined()
    expect(strength.availableMetrics).not.toContain('distance')
  })
})

describe('validação e ritmo derivado', () => {
  it('isPositiveFinite', () => {
    expect(isPositiveFinite(1)).toBe(true)
    for (const v of [0, -1, NaN, Infinity, '5', undefined, null]) expect(isPositiveFinite(v)).toBe(false)
  })
  it('deriva ritmo: 3000 s em 10 km = 300 s/km', () => {
    expect(derivePaceSecondsPerKm(3000, 10000)).toBe(300)
    expect(formatPace(derivePaceSecondsPerKm(3000, 10000))).toBe('5:00/km')
  })
  it('usa o tempo informado: decorrido vs. em movimento dão ritmos diferentes', () => {
    const run = SYNTHETIC_ACTIVITIES[0]!
    expect(derivePaceSecondsPerKm(run.movingTimeSeconds, run.distanceMeters)).toBe(300)
    expect(derivePaceSecondsPerKm(run.elapsedTimeSeconds, run.distanceMeters)).toBe(310)
  })
  it('sem distância ou tempo válidos, não há ritmo', () => {
    expect(derivePaceSecondsPerKm(3000, 0)).toBeUndefined()
    expect(derivePaceSecondsPerKm(3000, undefined)).toBeUndefined()
    expect(derivePaceSecondsPerKm(0, 10000)).toBeUndefined()
    expect(derivePaceSecondsPerKm(undefined, 10000)).toBeUndefined()
  })
})
