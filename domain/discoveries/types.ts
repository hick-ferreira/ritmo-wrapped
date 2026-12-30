import type { Activity } from '../activities/types'
import type { DataRange, Scope } from '../statistics'

export type NarrativeRole = 'abertura' | 'escala' | 'ritmo' | 'destaque' | 'descoberta' | 'consistencia' | 'encerramento'
export const ROLE_ORDER: readonly NarrativeRole[] = ['abertura', 'escala', 'ritmo', 'destaque', 'descoberta', 'consistencia', 'encerramento']

export type VisualHint =
  | 'big-number' | 'monthly-bars' | 'calendar-grid' | 'streak-strip' | 'week-profile'
  | 'hour-profile' | 'milestone-line' | 'comparison-bars' | 'progress-ring'
  /** Direção de arte v2 (docs/VISUAL_SYSTEM.md §18). */
  | 'mosaic' | 'month-dots'
  /** Histórias humanas (docs/VISUAL_SYSTEM.md §20). */
  | 'parts' | 'bookends' | 'holidays' | 'splitdays'
  /** Marco de 2.000 km ou mais: uma casa por quilômetro (docs/VISUAL_SYSTEM.md §21). */
  | 'km-grid'
  /** Histórias de relações (docs/VISUAL_SYSTEM.md §18.4). */
  | 'twins' | 'ruler' | 'clock-line' | 'scatter'

/** Dados do gráfico de uma cena; o desenho nunca recalcula estatísticas. */
export type ChartData =
  /** `partial`: texto curto quando o arquivo cobre só parte do mês (ex.: "até 16/12"). `averageMeters`: média dos meses completos. */
  | { kind: 'months'; months: { month: number; label: string; meters?: number; status: 'ok' | 'no-activities' | 'outside-coverage'; partial?: string }[]; highlight?: number; averageMeters?: number }
  | { kind: 'calendar'; from: string; to: string; activeDays: string[] }
  /** Sequência de unidades (dias ou semanas) no período; `start`/`length` marcam a série destacada. */
  | { kind: 'streak'; unit: 'dia' | 'semana'; flags: boolean[]; start: number; length: number }
  | { kind: 'week'; labels: string[]; counts: number[]; highlight: number }
  | { kind: 'daypart'; labels: string[]; counts: number[]; highlight: number }
  | { kind: 'milestone'; points: { day: string; cumulativeMeters: number }[]; marks: { thresholdMeters: number; day: string }[] }
  /** `reference`: terceira barra só de referência (ex.: ano anterior inteiro), desenhada sem destaque. */
  | { kind: 'compare'; a: { label: string; value: number; text: string }; b: { label: string; value: number; text: string }; reference?: { label: string; value: number; text: string } }
  | { kind: 'ring'; value: number; label: string }
  /** Duas ou mais linhas lado a lado (ex.: melhor ritmo por faixa de distância): rótulo, número grande, unidade e detalhe. */
  | { kind: 'duo'; rows: { label: string; value: string; unit: string; detail: string }[] }
  /** Placar de encerramento: números já calculados em outras cenas, lado a lado (2 a 4 células). */
  | { kind: 'scoreboard'; cells: { value: string; unit?: string; label: string }[] }
  /** Mosaico de fichas: a primeira ficha é a principal (maior); 3 a 5 fichas no total. Textos já calculados. */
  | { kind: 'mosaic'; cells: { label: string; value: string; unit?: string }[] }
  /**
   * Dias ativos por mês, um ponto por dia do mês. `activeDays` são os dias do mês (1 a 31) com atividade.
   * `status` 'outside-coverage' = o arquivo não cobre o mês (desenhado como "sem dados", nunca como zero).
   * `partial`: texto curto quando o arquivo cobre só parte do mês (ex.: "até 16/12"); o mês fica fora do destaque.
   * `highlight`: meses COMPLETOS com mais dias ativos (1 ou 2, quando empatam); vazio quando não há líder claro.
   */
  | { kind: 'month-dots'; months: { month: number; label: string; daysInMonth: number; activeDays: number[]; status: 'ok' | 'outside-coverage'; partial?: string }[]; highlight?: number[] }
  /** Duas corridas quase iguais, lado a lado. Textos prontos (data longa, distância em km, ritmo). */
  | { kind: 'twins'; a: { date: string; distance: string; pace: string }; b: { date: string; distance: string; pace: string }; gapText: string }
  /** Régua do período com marcos de contagem (ex.: 100ª, 200ª, 300ª corrida); `day` é a chave "AAAA-MM-DD". */
  | { kind: 'ruler'; from: string; to: string; marks: { label: string; day: string }[] }
  /** Linha de 24 h com horários extremos. `minutes` = minutos desde 00:00 (0 a 1439). */
  | { kind: 'clock'; markers: { label: string; time: string; minutes: number; detail: string }[] }
  /** Um ponto por corrida: distância (km) por ritmo médio (s/km). `highlights` apontam pontos e dizem o que são. */
  | { kind: 'parts'; rows: { time: string; km: string; meters: number }[]; total: string }
  | { kind: 'bookends'; markers: { label: string; big: string; detail: string; pos: number }[]; ticks: { pos: number; label: string }[]; gapText: string }
  | { kind: 'holidays'; rows: { name: string; date: string; km: string }[]; note?: string }
  /** Uma casa por km acumulado, em ordem cronológica. `months` soma exatamente `cells`; `last` descreve a gravação que fechou a última casa. */
  | { kind: 'kmgrid'; cells: number; months: { label: string; km: number }[]; last: string }
  | { kind: 'splitdays'; rows: { label: string; days: number; multi: boolean }[]; total: number }
  | { kind: 'scatter'; points: { km: number; pace: number }[]; highlights: { index: number; label: string }[] }

/**
 * Linha de complemento do número principal do card (uma conversão, uma equivalência ilustrativa ou uma diferença observada).
 * `key` evita a mesma curiosidade em dois cards da mesma retrospectiva.
 */
export type Complement = {
  key: string
  text: string
  /** Natureza do complemento, sempre visível no card. */
  tag: 'ILUSTRATIVO' | 'CONVERSÃO' | 'OBSERVADO'
}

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
  /** Texto curto do card, quando a explicação completa repetiria números que o próprio gráfico já mostra. A explicação completa segue no painel e no texto alternativo. */
  cardText?: string
  visual: VisualHint
  evidence: {
    metric: string
    timeBasis?: 'timer' | 'moving' | 'elapsed'
    period: { from: string; to: string }
    /** Recorte de modalidades (ex.: "Corrida"). Aparece no rodapé do card. */
    scope: string
    /** Esteira: 'incluida' (há atividades em esteira no recorte), 'excluida' (filtrada pelo usuário) ou 'nenhuma'. */
    indoor: 'incluida' | 'excluida' | 'nenhuma'
    activitiesUsed: number
    activitiesExcluded: number
    sourceColumns: string[]
  }
  limitations: string[]
  chart?: ChartData
  complement?: Complement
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
