import type { Activity } from '../../domain/activities/types'

export type FieldKey =
  | 'type' | 'date' | 'title' | 'distance' | 'calories'
  | 'time' | 'elapsedTime' | 'movingTime'
  | 'avgHr' | 'maxHr' | 'avgCadence' | 'avgSpeed' | 'elevationGain'

/** 'us' = 1,234.56 · 'br' = 1.234,56 */
export type NumberStyle = 'us' | 'br'
export type DistanceUnit = 'km' | 'mi' | 'm'
export type DateOrder = 'ymd' | 'dmy' | 'mdy'

export type ImportOptions = {
  /** Sobrescreve o mapeamento detectado: campo → índice da coluna. */
  columnOverrides?: Partial<Record<FieldKey, number>>
  numberStyles?: Partial<Record<FieldKey, NumberStyle>>
  distanceUnit?: DistanceUnit
  dateOrder?: DateOrder
}

export type Issue = {
  severity: 'blocking' | 'warning' | 'info'
  code: string
  message: string
  rowIndex?: number
}

export type SkippedRow = { rowIndex: number; reason: string }

export type DuplicateGroup = {
  kind: 'identical' | 'similar'
  activityIds: string[]
  reason: string
}

export type Coverage = {
  firstDate?: string
  lastDate?: string
  years: number[]
  months: string[]
  activeDays: number
  types: Record<string, number>
}

export type ImportReport = {
  encoding: string
  delimiter: string
  headers: string[]
  mapping: Partial<Record<FieldKey, number>>
  unusedColumns: string[]
  settings: {
    distanceUnit?: DistanceUnit
    distanceUnitSource: 'inferred' | 'override' | 'undetermined'
    dateOrder?: DateOrder
    numberStyles: Partial<Record<FieldKey, NumberStyle>>
  }
  rowsRead: number
  previewRows: string[][]
  activities: Activity[]
  skippedRows: SkippedRow[]
  issues: Issue[]
  duplicates: DuplicateGroup[]
  unknownTypes: string[]
  coverage: Coverage
  /** true quando há problema bloqueante: a importação não deve ser confirmada. */
  canConfirm: boolean
}
