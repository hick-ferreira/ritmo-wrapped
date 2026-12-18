/**
 * Contagem de "corridas" (treinos). O relógio costuma gravar o mesmo treino em partes (aquecimento,
 * parte principal, desaquecimento), e cada parte vira uma linha no CSV. Para CONTAR, todas as corridas
 * de um mesmo dia local valem uma só. Atividades de outras modalidades contam uma a uma.
 *
 * Isto vale só para contagens. Distância, tempo, subida e ritmo continuam somados linha a linha
 * (nada é descartado), e a "maior atividade" continua sendo uma linha do arquivo.
 */
import type { Activity } from '../activities/types'
import { isRunningType } from '../activities/labels'
import { isPositiveFinite } from '../activities/validation'
import { dayKey } from '../../utils/dates'

/** Corridas do mesmo dia local compartilham a chave; qualquer outra atividade tem chave própria. */
export function sessionKey(a: Activity): string {
  const day = dayKey(a.startDate)
  return isRunningType(a.normalizedType) && day ? `corrida:${day}` : `atividade:${a.id}`
}

/** Número de corridas (por dia) e demais atividades. `withDistance` conta só as que têm distância válida. */
export function countSessions(list: readonly Activity[], withDistance = false): number {
  const keys = new Set<string>()
  for (const a of list) if (!withDistance || isPositiveFinite(a.distanceMeters)) keys.add(sessionKey(a))
  return keys.size
}
