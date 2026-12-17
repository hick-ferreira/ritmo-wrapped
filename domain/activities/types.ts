/**
 * Modelo interno de atividade (docs/DATA_CONTRACT.md §3).
 * Proposta inicial: será ajustada após inspecionar um CSV real do Garmin Connect.
 *
 * Unidades internas: distância em metros, tempo em segundos, ritmo em s/km,
 * velocidade em m/s. Campo ausente = dado indisponível (nunca zero).
 */
export type NormalizedActivityType =
  | 'run'
  | 'trail_run'
  | 'walk'
  | 'hike'
  | 'ride'
  | 'strength'
  | 'swim'
  | 'other'
  | 'unknown'

export type Activity = {
  id: string
  source: 'garmin-csv'
  externalId?: string
  name?: string
  rawType?: string
  normalizedType: NormalizedActivityType
  /** true quando a modalidade original indica ambiente interno (esteira, indoor). Distância costuma ser estimada. */
  indoor?: boolean
  /**
   * Data/hora local da atividade, ISO-8601 SEM fuso (ex.: "2025-03-14T06:30:00").
   * Política: o CSV traz horário local do relógio; tratamos como "parede" local
   * e nunca convertemos para UTC (ver utils/dates).
   */
  startDate: string
  distanceMeters?: number
  /** Tempo decorrido total, do início ao fim (coluna "Tempo transcorrido"; inclui pausas). */
  elapsedTimeSeconds?: number
  /**
   * Tempo cronometrado (coluna "Tempo"/"Time" do Garmin): tempo com o cronômetro rodando.
   * É a base do ritmo médio do próprio Garmin. Diferente de decorrido e de em movimento.
   */
  timerTimeSeconds?: number
  /** Tempo em movimento (exclui pausas), quando o CSV informa. */
  movingTimeSeconds?: number
  averagePaceSecondsPerKm?: number
  averageSpeedMetersPerSecond?: number
  averageHeartRateBpm?: number
  maxHeartRateBpm?: number
  averageCadenceSpm?: number
  elevationGainMeters?: number
  caloriesKcal?: number
  /** Nomes das métricas realmente presentes nesta atividade. */
  availableMetrics: string[]
  warnings: string[]
  rawRowIndex: number
}
