import type { Activity, NormalizedActivityType } from '../activities/types'
import { RUNNING_TYPES } from '../activities/labels'
import { dayKey, getYear } from '../../utils/dates'

/** 'running' = corrida e corrida de trilha. 'all' = total multiesportivo (deve ser rotulado como tal). */
export type Scope = 'running' | 'all' | readonly NormalizedActivityType[]

export type ActivityFilter = {
  year?: number
  scope?: Scope
  /** Padrão: true. Esteira entra em "corrida", mas pode ser excluída (distância costuma ser estimada). */
  includeIndoor?: boolean
  /** Janela por dia local, inclusiva ("YYYY-MM-DD"). */
  fromDay?: string
  toDay?: string
}

export function scopeTypes(scope: Scope | undefined): readonly NormalizedActivityType[] | 'all' {
  if (scope === undefined || scope === 'running') return RUNNING_TYPES
  return scope === 'all' ? 'all' : scope
}

export function scopeLabel(scope: Scope | undefined): string {
  if (scope === undefined || scope === 'running') return 'Corrida'
  if (scope === 'all') return 'Todas as modalidades (total multiesportivo)'
  return 'Modalidades selecionadas'
}

export function filterActivities(list: readonly Activity[], f: ActivityFilter = {}): Activity[] {
  const types = scopeTypes(f.scope)
  const includeIndoor = f.includeIndoor ?? true
  return list.filter((a) => {
    if (types !== 'all' && !types.includes(a.normalizedType)) return false
    if (!includeIndoor && a.indoor) return false
    const day = dayKey(a.startDate)
    if (!day) return false
    if (f.year !== undefined && getYear(a.startDate) !== f.year) return false
    if (f.fromDay && day < f.fromDay) return false
    if (f.toDay && day > f.toDay) return false
    return true
  })
}
