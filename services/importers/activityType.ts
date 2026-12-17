import type { NormalizedActivityType } from '../../domain/activities/types'
import { normalizeHeader } from './headers'

const TYPE_MAP: Record<string, NormalizedActivityType> = {
  'corrida': 'run', 'running': 'run', 'corrida em esteira': 'run', 'treadmill running': 'run',
  'corrida de trilha': 'trail_run', 'trail running': 'trail_run',
  'caminhada': 'walk', 'walking': 'walk',
  'trilha': 'hike', 'hiking': 'hike', 'caminhada em trilha': 'hike',
  'ciclismo': 'ride', 'cycling': 'ride', 'pedalada': 'ride', 'ciclismo indoor': 'ride', 'indoor cycling': 'ride',
  'treino de forca': 'strength', 'strength training': 'strength', 'musculacao': 'strength',
  'cardiovascular': 'other', 'cardio': 'other',
  'natacao': 'swim', 'swimming': 'swim', 'natacao em piscina': 'swim', 'pool swim': 'swim',
}

export type TypeResult = { type: NormalizedActivityType; recognized: boolean }

/** Tipo ausente → 'unknown'; texto não reconhecido → 'other' (e listado no relatório). */
export function normalizeActivityType(raw: string | undefined): TypeResult {
  if (!raw || !raw.trim()) return { type: 'unknown', recognized: false }
  const t = TYPE_MAP[normalizeHeader(raw)]
  return t ? { type: t, recognized: true } : { type: 'other', recognized: false }
}

/** Modalidades em que distância é esperada (zero/ausente merece aviso). */
export const DISTANCE_EXPECTED: readonly NormalizedActivityType[] =
  ['run', 'trail_run', 'walk', 'hike', 'ride', 'swim']

/** Cadência do CSV é passos/min só para modalidades a pé. */
export const STEP_CADENCE_TYPES: readonly NormalizedActivityType[] =
  ['run', 'trail_run', 'walk', 'hike']
