/**
 * Dados salvos no navegador (somente com consentimento do usuário). Puro: sem IndexedDB aqui.
 *
 * MINIMIZAÇÃO: guarda só o que as contas e as cenas usam. Ficam de fora: título da atividade (pode
 * revelar lugares), frequência cardíaca, cadência, calorias, velocidade e o CSV bruto.
 */
import type { Activity, NormalizedActivityType } from '../../domain/activities/types'
import { parseLocalIso } from '../../utils/dates'

export const STORAGE_VERSION = 1

export type StoredActivity = {
  id: string
  normalizedType: NormalizedActivityType
  indoor?: true
  startDate: string
  distanceMeters?: number
  elapsedTimeSeconds?: number
  timerTimeSeconds?: number
  movingTimeSeconds?: number
  averagePaceSecondsPerKm?: number
  elevationGainMeters?: number
}

export type StoredMeta = { version: number; savedAt: string; count: number }
export type StoredDataset = { meta: StoredMeta; activities: StoredActivity[] }

/** Campos numéricos opcionais e se aceitam zero. */
const NUM_FIELDS = ['distanceMeters', 'elapsedTimeSeconds', 'timerTimeSeconds', 'movingTimeSeconds', 'averagePaceSecondsPerKm', 'elevationGainMeters'] as const
const TYPES: readonly string[] = ['run', 'trail_run', 'walk', 'hike', 'ride', 'strength', 'swim', 'other', 'unknown']

export function toStored(a: Activity): StoredActivity {
  const s: StoredActivity = { id: a.id, normalizedType: a.normalizedType, startDate: a.startDate }
  if (a.indoor) s.indoor = true
  for (const k of NUM_FIELDS) if (typeof a[k] === 'number') s[k] = a[k]
  return s
}

export function fromStored(s: StoredActivity): Activity {
  return { ...s, source: 'garmin-csv', availableMetrics: [], warnings: [], rawRowIndex: 0 }
}

/** Valida o que veio do armazenamento (pode estar corrompido ou ter sido alterado fora do app). */
export function isStoredActivity(x: unknown): x is StoredActivity {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  if (typeof o.id !== 'string' || o.id.length === 0 || o.id.length > 300) return false
  if (typeof o.normalizedType !== 'string' || !TYPES.includes(o.normalizedType)) return false
  if (typeof o.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(o.startDate) || !parseLocalIso(o.startDate)) return false
  if (o.indoor !== undefined && o.indoor !== true) return false
  for (const k of NUM_FIELDS) {
    const v = o[k]
    if (v !== undefined && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) return false
  }
  return true
}

export function readDataset(raw: { meta?: unknown; activities?: unknown } | undefined): { activities: Activity[]; dropped: number; meta?: StoredMeta } | undefined {
  if (!raw || !Array.isArray(raw.activities)) return undefined
  const m = raw.meta as Partial<StoredMeta> | undefined
  if (!m || m.version !== STORAGE_VERSION || typeof m.savedAt !== 'string') return undefined
  const good = raw.activities.filter(isStoredActivity)
  return { activities: good.map(fromStored), dropped: raw.activities.length - good.length, meta: { version: m.version, savedAt: m.savedAt, count: good.length } }
}

export function buildDataset(activities: readonly Activity[], now: Date = new Date()): StoredDataset {
  return { meta: { version: STORAGE_VERSION, savedAt: now.toISOString(), count: activities.length }, activities: activities.map(toStored) }
}

export type Merged = { merged: Activity[]; added: number; repeated: number }

/** União por id, sem repetir. O id é determinado pelo conteúdo (início, modalidade, distância, tempo): a mesma atividade em dois exports tem o mesmo id. */
export function mergeActivities(existing: readonly Activity[], incoming: readonly Activity[]): Merged {
  const map = new Map(existing.map((a) => [a.id, a]))
  let added = 0, repeated = 0
  for (const a of incoming) {
    if (map.has(a.id)) repeated++
    else added++
    map.set(a.id, a) // a versão recém-importada prevalece
  }
  const merged = [...map.values()].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))
  return { merged, added, repeated }
}

/** Quantas atividades do arquivo novo já estão no conjunto salvo (mesmos ids). */
export const countRepeated = (savedIds: ReadonlySet<string>, incoming: readonly Pick<Activity, 'id'>[]) => incoming.filter((a) => savedIds.has(a.id)).length

/** Interface mínima de armazenamento, para testar a lógica sem navegador. */
export interface DatasetStore {
  load(): Promise<{ meta?: unknown; activities?: unknown } | undefined>
  save(d: StoredDataset): Promise<void>
  /** Remove TUDO que o app guardou. */
  clear(): Promise<void>
  /** true se não resta nenhum dado (lê de volta depois de apagar). */
  isEmpty(): Promise<boolean>
}

export function memoryStore(): DatasetStore & { snapshot(): StoredDataset | undefined } {
  let data: StoredDataset | undefined
  return {
    async load() { return data ? structuredClone(data) : undefined },
    async save(d) { data = structuredClone(d) },
    async clear() { data = undefined },
    async isEmpty() { return data === undefined },
    snapshot: () => data,
  }
}
