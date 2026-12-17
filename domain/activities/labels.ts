import type { NormalizedActivityType } from './types'

export const ACTIVITY_TYPE_LABELS: Record<NormalizedActivityType, string> = {
  run: 'Corrida',
  trail_run: 'Corrida de trilha',
  walk: 'Caminhada',
  hike: 'Trilha',
  ride: 'Ciclismo',
  strength: 'Musculação',
  swim: 'Natação',
  other: 'Outra modalidade',
  unknown: 'Modalidade não identificada',
}

/** Tipos que contam como "corrida" para indicadores de quilômetros corridos. */
export const RUNNING_TYPES: readonly NormalizedActivityType[] = ['run', 'trail_run']

export function isRunningType(type: NormalizedActivityType): boolean {
  return RUNNING_TYPES.includes(type)
}
