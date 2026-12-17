import type { Activity } from '../activities/types'
import type { DataRange, Scope } from '../statistics'

export type NarrativeRole = 'abertura' | 'escala' | 'ritmo' | 'destaque' | 'descoberta' | 'consistencia' | 'encerramento'
export const ROLE_ORDER: readonly NarrativeRole[] = ['abertura', 'escala', 'ritmo', 'destaque', 'descoberta', 'consistencia', 'encerramento']

export type VisualHint =
  | 'big-number' | 'monthly-bars' | 'calendar-grid' | 'streak-strip' | 'week-profile'
  | 'hour-profile' | 'milestone-line' | 'comparison-bars' | 'progress-ring'

/** Dados do gráfico de uma cena; o desenho nunca recalcula estatísticas. */
export type ChartData =
  | { kind: 'months'; months: { month: number; label: string; meters?: number; status: 'ok' | 'no-activities' | 'outside-coverage' }[]; highlight?: number }
  | { kind: 'calendar'; from: string; to: string; activeDays: string[] }
  /** Sequência de unidades (dias ou semanas) no período; `start`/`length` marcam a série destacada. */
  | { kind: 'streak'; unit: 'dia' | 'semana'; flags: boolean[]; start: number; length: number }
  | { kind: 'week'; labels: string[]; counts: number[]; highlight: number }
  | { kind: 'daypart'; labels: string[]; counts: number[]; highlight: number }
  | { kind: 'milestone'; points: { day: string; cumulativeMeters: number }[]; marks: { thresholdMeters: number; day: string }[] }
  | { kind: 'compare'; a: { label: string; value: number; text: string }; b: { label: string; value: number; text: string } }
  | { kind: 'ring'; value: number; label: string }

/** Contrato documentado em docs/DATA_CONTRACT.md §13. */
export type Discovery = {
  id: string
  role: NarrativeRole
  /** Diversidade: no máximo uma descoberta por família no núcleo da sequência. */
  family: string
  title: string
  headline: { value: string; unit?: string }
  /** Valor verificável sem formatação (metros, segundos, contagem, ano…). */
  rawValue: number | string
  explanation: string
  visual: VisualHint
  evidence: {
    metric: string
    timeBasis?: 'timer' | 'moving' | 'elapsed'
    period: { from: string; to: string }
    activitiesUsed: number
    activitiesExcluded: number
    sourceColumns: string[]
  }
  limitations: string[]
  chart?: ChartData
  /** Atividades (ids) que a cena destaca; duas cenas do núcleo não destacam a mesma atividade. */
  subjectActivityIds?: string[]
  /** 0–100: relevância para este corredor. */
  score: number
  confidence: 'alta' | 'media'
}

export type DiscardedDiscovery = { id: string; reason: string }

export type DiscoveryInput = {
  /** Todas as atividades importadas (a comparação anual precisa do ano anterior). */
  activities: readonly Activity[]
  year: number
  /** Intervalo de datas coberto pelo arquivo (ImportReport.coverage). */
  range: DataRange
  scope?: Scope
  includeIndoor?: boolean
  /** Máximo de cenas no núcleo, sem contar abertura e encerramento. Padrão: cresce com o histórico (1 a 7). */
  maxCore?: number
}

/** Descoberta válida que o motor NÃO selecionou por concisão; o usuário pode adicioná-la à retrospectiva. */
export type ExtraDiscovery = { discovery: Discovery; reason: string }

export type DiscoveryResult = {
  sequence: Discovery[]
  /** Cenas válidas fora da seleção (pontuação baixa, limite por papel ou de tamanho). Redundantes não entram. */
  extras: ExtraDiscovery[]
  discarded: DiscardedDiscovery[]
  /** Avisos para a interface (ano parcial, retrospectiva enxuta…). */
  notes: string[]
  /** true quando há menos de 6 cenas (histórico pequeno ou dados escassos). */
  lean: boolean
  period?: { from: string; to: string }
}
