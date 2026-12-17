/**
 * DADOS SINTÉTICOS — usados somente em testes. Não representam nenhuma pessoa real
 * e nunca devem ser importados pela aplicação.
 */
import type { Activity } from '../../domain/activities/types'

const base = { source: 'garmin-csv' as const, warnings: [] as string[] }

export const SYNTHETIC_ACTIVITIES: Activity[] = [
  {
    ...base,
    id: 'synthetic-1',
    normalizedType: 'run',
    rawType: 'Corrida',
    startDate: '2025-03-14T06:30:00',
    distanceMeters: 10000,
    elapsedTimeSeconds: 3100,
    movingTimeSeconds: 3000,
    averagePaceSecondsPerKm: 300,
    availableMetrics: ['distance', 'elapsedTime', 'movingTime', 'pace'],
    rawRowIndex: 1,
  },
  {
    ...base,
    id: 'synthetic-2',
    normalizedType: 'walk',
    rawType: 'Caminhada',
    startDate: '2025-03-15T18:00:00',
    distanceMeters: 4200,
    elapsedTimeSeconds: 3000,
    availableMetrics: ['distance', 'elapsedTime'],
    rawRowIndex: 2,
  },
  {
    // Sem distância: dado ausente, não zero.
    ...base,
    id: 'synthetic-3',
    normalizedType: 'strength',
    rawType: 'Musculação',
    startDate: '2025-03-16T07:00:00',
    elapsedTimeSeconds: 2700,
    availableMetrics: ['elapsedTime'],
    rawRowIndex: 3,
  },
]
