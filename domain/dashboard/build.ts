/**
 * Modelos do painel "Meu ano" e "Evolução" (Fase 8). Puro: só compõe as estatísticas já testadas e
 * adiciona o texto de definição, cobertura e limitação de cada número. A interface apenas exibe.
 */
import type { Activity, NormalizedActivityType } from '../activities/types'
import { ACTIVITY_TYPE_LABELS, RUNNING_TYPES } from '../activities/labels'
import {
  DISTANCE_BUCKETS, aggregatePace, busiestMonth, compareYearOverYear, fastestAveragePace, filterActivities, longestActivity,
  monthlySeries, paceEvolution, periodInYear, scopeLabel, summarize, yearCoverage,
  type DataRange, type MonthBucket, type Scope, type YearCoverage,
} from '../statistics'
import { dayKey, formatDateBR, formatDayMonth, monthName } from '../../utils/dates'
import { UNAVAILABLE, formatHours, formatInteger, formatKm, formatPace, formatPercentChange } from '../../utils/formatters'

export type DashboardInput = {
  activities: readonly Activity[]
  year: number
  range: DataRange
  scope: Scope
  includeIndoor: boolean
}

export type Kpi = {
  id: string
  label: string
  value: string
  unit?: string
  /** Definição acessível: o que o número mede, em linguagem simples. */
  definition: string
  /** Cobertura ou ressalva específica deste número, quando relevante. */
  coverage?: string
  /** true quando o indicador não existe com estes filtros (exibido como "—", nunca como zero). */
  unavailable?: boolean
}

export type TypeRow = { type: NormalizedActivityType; label: string; count: number; distanceMeters?: number }
export type BestResult = { activityId: string; date: string; distanceMeters: number; pace: string; definition: string; /** Faixa de distância deste resultado, para mostrar mais de um. */ range: string }

export type MyYear = {
  year: number
  scopeText: string
  empty: boolean
  period?: { from: string; to: string }
  coverageKind: YearCoverage
  coverageText: string
  kpis: Kpi[]
  months: MonthBucket[]
  highlightMonth?: number
  types: TypeRow[]
  best?: BestResult
  /** Melhor ritmo entre atividades de 2 a 5 km (faixa à parte, para não misturar curtas com longas). */
  bestShort?: BestResult
  limitations: string[]
}

const ON_FOOT: readonly NormalizedActivityType[] = [...RUNNING_TYPES, 'walk', 'hike']

/** Distâncias e ritmos só fazem sentido somados quando todas as atividades são do mesmo tipo de deslocamento a pé. */
const allOnFoot = (list: readonly Activity[]) => list.length > 0 && list.every((a) => ON_FOOT.includes(a.normalizedType))

export function coverageText(year: number, range: DataRange): { kind: YearCoverage; text: string } {
  const kind = yearCoverage(year, range)
  const a = range.firstDate ? formatDateBR(range.firstDate) : ''
  const b = range.lastDate ? formatDateBR(range.lastDate) : ''
  switch (kind) {
    case 'range-spans-year':
      return { kind, text: `O arquivo abrange o ano inteiro (${a} a ${b}). Isso não prova que todas as atividades foram exportadas.` }
    case 'no-data':
      return { kind, text: `Não há dados de ${year} no arquivo (ele cobre ${a} a ${b}).` }
    default:
      return { kind, text: `Período parcial: o arquivo cobre de ${a} a ${b}, então os totais de ${year} não representam o ano inteiro.` }
  }
}

export function buildMyYear(i: DashboardInput): MyYear {
  const inYear = filterActivities(i.activities, { year: i.year, scope: i.scope, includeIndoor: i.includeIndoor })
  const cov = coverageText(i.year, i.range)
  const base = { year: i.year, scopeText: scopeLabel(i.scope), coverageKind: cov.kind, coverageText: cov.text }
  const allTypes = summarize(filterActivities(i.activities, { year: i.year, scope: 'all', includeIndoor: i.includeIndoor }))
  const types: TypeRow[] = Object.entries(allTypes.byType)
    .map(([type, v]) => ({ type: type as NormalizedActivityType, label: ACTIVITY_TYPE_LABELS[type as NormalizedActivityType], count: v!.count, distanceMeters: v!.distanceMeters }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))

  if (inYear.length === 0) {
    return { ...base, empty: true, kpis: [], months: monthlySeries([], i.year, i.range), types, limitations: [] }
  }

  const s = summarize(inYear)
  const months = monthlySeries(inYear, i.year, i.range)
  const top = busiestMonth(months)
  const longest = longestActivity(inYear)
  const onFoot = allOnFoot(inYear)
  const pace = aggregatePace(inYear, 'timer')
  const days = [...inYear.map((a) => dayKey(a.startDate)!)].sort()
  const period = { from: days[0]!, to: days.at(-1)! }

  const missingDist = s.distanceMeters.missing
  const noun = i.scope === undefined || i.scope === 'running' ? 'corridas' : 'atividades'
  const kpis: Kpi[] = [
    {
      id: 'distance', label: 'Distância total', value: s.distanceMeters.value === undefined ? UNAVAILABLE : formatKm(s.distanceMeters.value, 1).replace(/\s?km$/, ''), unit: s.distanceMeters.value === undefined ? undefined : 'km',
      definition: 'Soma da distância das atividades do filtro que têm distância registrada.',
      coverage: missingDist ? `${formatInteger(missingDist)} atividade(s) sem distância não entram na soma (não são contadas como zero).` : undefined,
      unavailable: s.distanceMeters.value === undefined,
    },
    {
      id: 'count', label: noun === 'corridas' ? 'Corridas' : 'Atividades', value: formatInteger(s.sessionCount),
      definition: 'Corridas do mesmo dia contam como uma (o relógio costuma gravar aquecimento, parte principal e desaquecimento em linhas separadas). Outras modalidades contam uma a uma. Distância e tempo somam todas as linhas.',
      coverage: s.activityCount !== s.sessionCount ? `${formatInteger(s.activityCount)} registros no arquivo.` : undefined,
    },
    {
      id: 'time', label: 'Tempo cronometrado', value: s.timerTimeSeconds.value === undefined ? UNAVAILABLE : formatHours(s.timerTimeSeconds.value, 1).replace(/\s?h$/, ''), unit: s.timerTimeSeconds.value === undefined ? undefined : 'h',
      definition: 'Soma da coluna “Tempo” do Garmin (tempo cronometrado). Não é o tempo em movimento nem o tempo decorrido.',
      coverage: s.timerTimeSeconds.missing ? `${formatInteger(s.timerTimeSeconds.missing)} atividade(s) sem esse tempo não entram.` : undefined,
      unavailable: s.timerTimeSeconds.value === undefined,
    },
    {
      id: 'days', label: 'Dias com atividade', value: formatInteger(s.activeDays), unit: 'dias',
      definition: 'Dias locais distintos com pelo menos uma atividade do filtro.',
    },
    {
      id: 'average', label: noun === 'corridas' ? 'Distância média por corrida' : 'Distância média por atividade', value: s.averageSessionDistanceMeters === undefined ? UNAVAILABLE : formatKm(s.averageSessionDistanceMeters, 1).replace(/\s?km$/, ''), unit: s.averageSessionDistanceMeters === undefined ? undefined : 'km',
      definition: 'Distância total dividida pelo número de corridas (as do mesmo dia valem uma) que têm distância.',
      unavailable: s.averageSessionDistanceMeters === undefined,
    },
    {
      id: 'longest', label: 'Maior atividade', value: longest ? formatKm(longest.distanceMeters!, 2).replace(/\s?km$/, '') : UNAVAILABLE, unit: longest ? 'km' : undefined,
      definition: 'A atividade de maior distância do filtro. Sessões do mesmo dia não são somadas.',
      coverage: longest ? `Em ${formatDateBR(longest.startDate)}.` : undefined, unavailable: !longest,
    },
    {
      id: 'month', label: 'Mês de maior volume', value: top ? monthName(top.month)! : UNAVAILABLE, unit: top?.distanceMeters ? formatKm(top.distanceMeters, 1) : undefined,
      definition: 'Mês local com a maior soma de distância. Em empate, vale o mais antigo.',
      unavailable: !top,
    },
    {
      id: 'pace', label: 'Ritmo médio do período',
      value: onFoot && pace.secondsPerKm !== undefined ? formatPace(pace.secondsPerKm).replace('/km', '') : UNAVAILABLE, unit: onFoot && pace.secondsPerKm !== undefined ? 'min/km' : undefined,
      definition: 'Tempo cronometrado total dividido pela distância total (não é a média dos ritmos de cada atividade). Só considera atividades com os dois dados.',
      coverage: !onFoot ? 'Não calculado para este filtro: misturar modalidades ou usar modalidades sem ritmo por km tornaria o número enganoso.' : pace.activitiesExcluded ? `${formatInteger(pace.activitiesUsed)} atividades usadas; ${formatInteger(pace.activitiesExcluded)} sem distância ou tempo ficaram de fora.` : undefined,
      unavailable: !onFoot || pace.secondsPerKm === undefined,
    },
  ]

  let best: BestResult | undefined
  let bestShort: BestResult | undefined
  if (onFoot) {
    const s = fastestAveragePace(inYear, 2000, 5000)
    if (s) bestShort = {
      activityId: s.id, date: s.startDate, distanceMeters: s.distanceMeters!, pace: formatPace(s.averagePaceSecondsPerKm!), range: 'de 2 a 5 km',
      definition: 'Menor ritmo médio de uma atividade de 2 a 5 km (faixa à parte, porque o ritmo médio de atividades curtas costuma ser mais rápido). Melhor resultado encontrado nos dados importados; não é recorde pessoal. Partes do mesmo treino gravadas em linhas separadas valem individualmente.',
    }
    const f = fastestAveragePace(inYear, 5000)
    if (f) best = {
      range: '5 km ou mais',
      activityId: f.id, date: f.startDate, distanceMeters: f.distanceMeters!, pace: formatPace(f.averagePaceSecondsPerKm!),
      definition: 'Menor ritmo médio de uma atividade de pelo menos 5 km, entre as atividades do filtro: o melhor resultado encontrado nos dados importados. Não é recorde pessoal nem recorde de 5 ou 10 km, porque o CSV de resumo não traz parciais.',
    }
  }

  const limitations = [
    'O arquivo é um resumo por atividade: não há trajeto, mapa nem parciais por quilômetro.',
    i.includeIndoor && s.indoorCount ? `${formatInteger(s.indoorCount)} atividade(s) em esteira estão incluídas; a distância de esteira costuma ser estimada pelo relógio. É possível excluí-las no filtro.` : '',
    s.distanceMeters.counted < s.activityCount ? 'Atividades sem distância não entram nas somas e médias de distância.' : '',
    cov.kind === 'no-data' ? '' : cov.kind === 'range-spans-year' ? '' : cov.text,
  ].filter(Boolean)

  return { ...base, empty: false, period, kpis, months, highlightMonth: top?.month, types, best, bestShort, limitations }
}

// ---------------------------------------------------------------- Evolução

export type YearRow = { year: number; distanceMeters?: number; activityCount: number; activeDays: number; coverage: YearCoverage; coverageText: string }
export type YoY = { comparable: boolean; reason?: string; window?: string; current?: string; previous?: string; percent?: string; previousYear: number }
export type PaceRow = {
  id: string; label: string; available: boolean; reason?: string
  first?: string; second?: string; runsFirst?: number; runsSecond?: number; deltaText?: string; percentText?: string
}
export type Evolution = {
  year: number
  scopeText: string
  years: YearRow[]
  yoy: YoY
  pace: PaceRow[]
  paceNote: string
  limitations: string[]
}

const MIN_PER_HALF = 8

/** Rótulo curto da cobertura de um ano pelo arquivo: o que o total daquele ano realmente representa. */
export function yearCoverageLabel(year: number, kind: YearCoverage, first: string, last: string): string {
  if (kind === 'range-spans-year') return 'Ano inteiro no arquivo'
  if (kind === 'no-data') return 'Sem dados'
  const parts: string[] = []
  if (first > `${year}-01-01`) parts.push(`a partir de ${formatDateBR(first)}`)
  if (last < `${year}-12-31`) parts.push(`até ${formatDateBR(last)}`)
  return `Parcial: ${parts.join(' ')}`
}

export function buildEvolution(i: DashboardInput): Evolution {
  const first = i.range.firstDate && dayKey(i.range.firstDate)
  const last = i.range.lastDate && dayKey(i.range.lastDate)
  const yearNums = first && last ? Array.from({ length: +last.slice(0, 4) - +first.slice(0, 4) + 1 }, (_, k) => +first.slice(0, 4) + k) : []

  const years: YearRow[] = yearNums.map((y) => {
    const s = summarize(filterActivities(i.activities, { year: y, scope: i.scope, includeIndoor: i.includeIndoor }))
    const c = coverageText(y, i.range)
    return { year: y, distanceMeters: s.distanceMeters.value, activityCount: s.sessionCount, activeDays: s.activeDays, coverage: c.kind, coverageText: yearCoverageLabel(y, c.kind, first!, last!) }
  })

  const c = compareYearOverYear(i.activities, i.year, i.range, { scope: i.scope, includeIndoor: i.includeIndoor })
  const yoy: YoY = { comparable: c.comparable && c.distancePercent !== undefined, previousYear: c.previousYear, reason: c.comparable ? c.reason : c.reason }
  if (c.comparable && c.distancePercent !== undefined && c.window) {
    yoy.window = `${formatDayMonth(`${i.year}-${c.window.from}`)} a ${formatDayMonth(`${i.year}-${c.window.to}`)}`
    yoy.current = formatKm(c.current!.distanceMeters.value, 0)
    yoy.previous = formatKm(c.previous!.distanceMeters.value, 0)
    yoy.percent = formatPercentChange(c.current!.distanceMeters.value, c.previous!.distanceMeters.value)
  }

  // Evolução de ritmo: só corrida do ano, ao ar livre (a esteira é excluída dentro do cálculo), por faixa de distância.
  const run = filterActivities(i.activities, { year: i.year, scope: 'running', includeIndoor: false })
  // Mesmo período da retrospectiva (cobertura do arquivo dentro do ano): os dois lados dão o mesmo número.
  const days = run.map((a) => dayKey(a.startDate)!).sort()
  const { from, to } = periodInYear(i.year, i.range, days.length ? { first: days[0]!, last: days.at(-1)! } : undefined)
  const pace: PaceRow[] = DISTANCE_BUCKETS.map((b) => {
    const e = run.length ? paceEvolution(run, b, from, to, MIN_PER_HALF) : undefined
    if (!e) return { id: b.id, label: b.label, available: false, reason: `Menos de ${MIN_PER_HALF} corridas ao ar livre em cada metade do período nesta faixa (${formatKm(b.minMeters, 1)} a ${formatKm(b.maxMeters, 1)}).` }
    const d = Math.round(e.deltaSecondsPerKm)
    return {
      id: b.id, label: b.label, available: true, first: formatPace(e.first.secondsPerKm), second: formatPace(e.second.secondsPerKm), runsFirst: e.first.runs, runsSecond: e.second.runs,
      deltaText: d === 0 ? 'sem diferença' : `${Math.abs(d)} s/km ${d < 0 ? 'a menos' : 'a mais'}`,
      percentText: formatPercentChange(e.second.secondsPerKm, e.first.secondsPerKm),
    }
  })

  return {
    year: i.year, scopeText: scopeLabel(i.scope), years, yoy, pace,
    paceNote: `Ritmo agregado (tempo cronometrado ÷ distância) da primeira e da segunda metade do período com corridas de ${i.year}, em corridas ao ar livre de uma mesma faixa de distância, com pelo menos ${MIN_PER_HALF} corridas em cada metade. É uma diferença observada: terreno, clima, esforço e tipo de treino não são controlados e nada aqui indica a causa.`,
    limitations: [
      'Anos parciais não são comparáveis com anos inteiros: os totais por ano mostram o que há no arquivo.',
      'A comparação anual só aparece quando o arquivo cobre a janela inteira nos dois anos.',
      'Sem GPS, não é possível comparar o mesmo percurso; a evolução de ritmo usa faixas de distância parecidas.',
    ],
  }
}
