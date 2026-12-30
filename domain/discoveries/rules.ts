import type { Activity } from '../activities/types'
import { ACTIVITY_TYPE_LABELS, isRunningType } from '../activities/labels'
import { isPositiveFinite } from '../activities/validation'
import {
  DISTANCE_BUCKETS, aggregatePace, biggestDay, biggestWeek, busiestMonth, compareYearOverYear, filterActivities, summarize,
  EVEREST_METERS, MARATHON_METERS, daysAndHours, elevationSummary, equivalences, fastestAveragePace, firstLongRun, longestActivity, longestDayStreak,
  longestGap, longestWeekStreak, milestoneCrossings, monthlySeries, paceEvolution,
  sessionKey,
} from '../statistics'
import { addDays, dayKey, daysBetween, formatDayMonth, formatDayMonthShort, hourOf, monthName, parseLocalIso, weekdayIndex, weekdayName, weekStartKey } from '../../utils/dates'
import { formatHours, formatInteger, formatKm, formatKmValue, formatPace, formatPercentChange } from '../../utils/formatters'
import { COL, baseLimitations, confidenceFor, type Ctx, type Rule, type RuleResult } from './context'
import type { ChartData, Complement, Discovery } from './types'

const MONTH_LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const WEEKDAY_LABELS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']

/** Uma flag por unidade (dia ou semana) entre `from` e `to`; `active` diz quais unidades têm atividade. */
function unitFlags(from: string, to: string, step: number, active: Set<string>, startKey: (d: string) => string) {
  const flags: boolean[] = []
  const keys: string[] = []
  for (let k = startKey(from); k <= to; k = addDays(k, step)!) { keys.push(k); flags.push(active.has(k)) }
  return { flags, keys }
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const pct = (share: number) => `${formatInteger(Math.round(share * 100))}%`
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n))

/** Casas decimais conforme a grandeza: 5,21 km · 87,4 km · 1.891 km. */
function km(meters: number): string {
  return formatKmValue(meters, meters < 10_000 ? 2 : meters < 100_000 ? 1 : 0)
}

/**
 * Métricas que nunca usam esteira (ritmo mais rápido, subida): o rodapé do card não pode dizer "com esteira" só porque
 * o filtro do usuário a inclui nos outros números. Se há esteira no recorte, o rodapé diz "sem esteira".
 */
function withoutIndoor(ctx: Ctx, r: RuleResult): RuleResult {
  if (typeof r === 'string' || !ctx.includeIndoor || ctx.summary.indoorCount === 0) return r
  return { ...r, evidence: { ...r.evidence, indoor: 'excluida' } }
}

/** "corridas" quando o recorte é só corrida; senão "atividades". */
const countNoun = (ctx: Ctx, n: number) => (ctx.scopeName === 'Corrida' ? (n === 1 ? 'corrida' : 'corridas') : n === 1 ? 'atividade' : 'atividades')

/**
 * Contagem em corridas (as do mesmo dia valem uma). Quando isso difere das linhas do arquivo, a frase diz,
 * para ninguém achar que o relógio "perdeu" treinos: nada é descartado, só a contagem agrupa.
 */
function totalExplanation(ctx: Ctx, records: number): string {
  const s = ctx.summary.distanceSessionCount
  const base = `Soma da distância de ${formatInteger(s)} ${countNoun(ctx, s)}`
  return s === records
    ? `${base} em ${formatInteger(ctx.summary.activeDays)} dias.`
    : `${base} (${formatInteger(records)} registros do relógio; os do mesmo dia contam como uma ${ctx.scopeName === 'Corrida' ? 'corrida' : 'atividade'}).`
}

/** "44,8" (uma casa) ou "132" (inteiro quando o valor já é grande): nunca falsa precisão. */
function approx(value: number): string {
  return value >= 100 ? formatInteger(Math.round(value)) : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
}

/** Distância total em maratonas (42,195 km). Só a partir de 1 maratona: abaixo disso a frase não impressiona nem informa. */
export function marathonComplement(totalMeters: number | undefined): Complement | undefined {
  if (totalMeters === undefined || totalMeters < MARATHON_METERS) return undefined
  return { key: 'distance-eq', text: `\u2248 ${approx(totalMeters / MARATHON_METERS)} maratonas`, tag: 'ILUSTRATIVO' }
}

/** Tempo cronometrado em dias e horas seguidos. Só a partir de 1 dia: abaixo disso o número em horas já basta. */
export function clockComplement(seconds: number | undefined): Complement | undefined {
  if (seconds === undefined || seconds < 86_400) return undefined
  const dh = daysAndHours(seconds)!
  const days = `${formatInteger(dh.days)} ${dh.days === 1 ? 'dia' : 'dias'}`
  const seguidos = dh.hours === 0 && dh.days === 1 ? 'seguido' : 'seguidos'
  return { key: 'time-days', text: dh.hours === 0 ? `${days} ${seguidos} de relógio` : `${days} e ${formatInteger(dh.hours)} h seguidos de relógio`, tag: 'CONVERSÃO' }
}

/** Subida acumulada comparada com a altura do Everest. Só a partir de 25% dele. */
export function everestComplement(meters: number | undefined): Complement | undefined {
  if (meters === undefined || meters < EVEREST_METERS * 0.25) return undefined
  const ratio = meters / EVEREST_METERS
  const text = ratio < 1 ? `\u2248 ${formatInteger(Math.round(ratio * 100))}% da altura do Everest` : `\u2248 ${approx(ratio)} vezes a altura do Everest`
  return { key: 'elevation-eq', text, tag: 'ILUSTRATIVO' }
}

type Draft = Omit<Discovery, 'evidence' | 'limitations' | 'confidence'> & {
  metric: string; used: number; excluded: number; cols: string[]; timeBasis?: Discovery['evidence']['timeBasis']
  limits?: string[]; period?: { from: string; to: string }
}
/** "na segunda-feira" / "no sábado". */
const onWeekday = (i: number) => `${i >= 5 ? 'no' : 'na'} ${weekdayName(i)}`

function make(ctx: Ctx, d: Draft): RuleResult {
  const confidence = confidenceFor(d.used, d.excluded)
  if (!confidence) return `dados insuficientes: ${d.excluded} de ${d.used + d.excluded} atividades sem o dado necessário`
  const { metric, used, excluded, cols, timeBasis, limits, period, ...rest } = d
  return {
    ...rest, confidence,
    evidence: {
      metric, timeBasis, period: period ?? ctx.period, scope: ctx.scopeName,
      indoor: !ctx.includeIndoor ? 'excluida' : ctx.summary.indoorCount > 0 ? 'incluida' : 'nenhuma',
      activitiesUsed: used, activitiesExcluded: excluded, sourceColumns: cols,
    },
    limitations: [...(limits ?? []), ...baseLimitations(ctx)],
  }
}

const total = (ctx: Ctx) => ctx.summary.distanceMeters

/**
 * Mês parcial = o arquivo cobre só parte dele. Texto curto ("até 16/12", "a partir de 02/01") ou undefined.
 * Definição única, usada pelo ritmo mensal e pelos dias ativos por mês.
 */
function partialOfMonth(ctx: Ctx, month: number): string | undefined {
  const start = `${ctx.year}-${String(month).padStart(2, '0')}-01`
  const end = addDays(month === 12 ? `${ctx.year + 1}-01-01` : `${ctx.year}-${String(month + 1).padStart(2, '0')}-01`, -1)!
  if (ctx.period.to >= start && ctx.period.to < end) return `até ${formatDayMonthShort(ctx.period.to)}`
  if (ctx.period.from > start && ctx.period.from <= end) return `a partir de ${formatDayMonthShort(ctx.period.from)}`
  return undefined
}

const opening: Rule = {
  id: 'opening',
  run: (ctx) => make(ctx, {
    id: 'opening', role: 'abertura', family: 'opening', title: 'Meu ano em movimento',
    headline: { value: String(ctx.year) }, rawValue: ctx.year, visual: 'big-number', score: 100,
    explanation: `Atividades registradas entre ${formatDayMonth(ctx.period.from)} e ${formatDayMonth(ctx.period.to)}.`,
    metric: 'Ano e período com atividades no arquivo', used: ctx.acts.length, excluded: 0, cols: [COL.date, COL.type],
  }),
}

const totalDistance: Rule = {
  id: 'total-distance',
  run: (ctx) => {
    const t = total(ctx)
    if (t.value === undefined) return 'nenhuma atividade com distância válida'
    return make(ctx, {
      id: 'total-distance', role: 'escala', family: 'distance', title: 'O tamanho do seu ano',
      headline: { value: km(t.value), unit: 'km' }, rawValue: t.value, visual: 'big-number', score: 80,
      explanation: totalExplanation(ctx, t.counted),
      metric: 'Soma das distâncias das atividades elegíveis', used: t.counted, excluded: t.missing, cols: [COL.distance, COL.type, COL.date],
      limits: [`Escopo: ${ctx.scopeName}.`, ...(marathonComplement(t.value) ? ['Equivalência ilustrativa: maratona = 42,195 km.'] : [])],
      complement: marathonComplement(t.value),
    })
  },
}

const timeTotal: Rule = {
  id: 'time-total',
  run: (ctx) => {
    const t = ctx.summary.timerTimeSeconds
    if (t.value === undefined) return 'nenhuma atividade com tempo cronometrado'
    if (t.counted < 5) return 'menos de 5 atividades com tempo: o total diz pouco'
    return make(ctx, {
      id: 'time-total', role: 'escala', family: 'distance', title: 'Horas em movimento',
      headline: { value: formatHours(t.value).replace(' h', ''), unit: 'h' }, rawValue: t.value, visual: 'big-number', score: 45,
      explanation: `Tempo cronometrado somado de ${formatInteger(t.counted)} atividades.`,
      metric: 'Soma do tempo cronometrado ("Tempo" do Garmin)', timeBasis: 'timer', used: t.counted, excluded: t.missing, cols: [COL.timer],
      limits: ['Tempo cronometrado: não é o tempo decorrido nem o tempo em movimento.'],
      complement: clockComplement(t.value),
    })
  },
}

const elevation: Rule = {
  id: 'elevation-total',
  run: (ctx) => {
    const e = elevationSummary(ctx.acts)
    if (e.meters === undefined) return 'sem dado de subida'
    if (e.coverage < 0.5) return `só ${pct(e.coverage)} das atividades ao ar livre têm subida (mínimo 50%)`
    return withoutIndoor(ctx, make(ctx, {
      id: 'elevation-total', role: 'escala', family: 'distance', title: 'Para cima',
      headline: { value: formatInteger(e.meters), unit: 'm de subida' }, rawValue: e.meters, visual: 'big-number', score: 45,
      explanation: `Soma da subida total de ${formatInteger(e.counted)} atividades ao ar livre.`,
      metric: 'Soma de "Subida total" (esteira excluída)', used: e.counted, excluded: e.eligible - e.counted, cols: [COL.elevation],
      limits: ['Altitude vem do relógio e pode variar de aparelho para aparelho.', ...(everestComplement(e.meters) ? [`Equivalência ilustrativa: Monte Everest = ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(EVEREST_METERS)} m (medição de 2020). A subida acumulada de várias corridas não é uma escalada contínua.`] : [])],
      complement: everestComplement(e.meters),
    }))
  },
}

const equivalence: Rule = {
  id: 'equivalence',
  run: (ctx) => {
    const t = total(ctx)
    const list = equivalences(t.value)
    if (!list.length || t.value === undefined) return 'distância total abaixo de meia maratona'
    const earth = list.find((e) => e.id === 'earth')
    const e = earth ?? list[0]!
    // Inteiro quando praticamente exato; senão, uma casa decimal.
    const value = Math.abs(e.value - Math.round(e.value)) < 0.05
      ? formatInteger(Math.round(e.value))
      : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(e.value)
    const isEarth = e.id === 'earth'
    return make(ctx, {
      id: 'equivalence', role: 'escala', family: 'curiosity',
      title: isEarth ? 'Ao redor do mundo' : 'Em maratonas',
      headline: { value, unit: isEarth ? 'da volta ao mundo' : 'maratonas' }, rawValue: e.value, visual: 'progress-ring',
      score: isEarth ? 85 : clamp(50 + e.value / 2, 50, 75),
      explanation: `${formatKm(t.value, 0)} equivalem a ${value} ${isEarth ? 'da circunferência da Terra' : 'vezes a distância de uma maratona'}. Comparação ilustrativa.`,
      metric: 'Distância total ÷ constante de referência', used: t.counted, excluded: t.missing, cols: [COL.distance],
      limits: [`Equivalência ilustrativa: ${e.constantLabel}.`],
      chart: { kind: 'ring', value: e.value, label: isEarth ? 'da volta ao mundo' : 'maratonas' },
    })
  },
}

/**
 * Dias com atividade em cada mês do ano (um ponto por dia no card). Mês fora do arquivo = "sem dados", nunca zero;
 * mês coberto sem atividade = 0 verdadeiro; mês parcial é marcado e fica de fora do destaque.
 */
function activeDaysByMonth(ctx: Ctx, totalDays: number): { chart: ChartData; cardText: string; partialNotes: string[] } {
  const series = monthlySeries(ctx.acts, ctx.year, ctx.range.firstDate ? ctx.range : { firstDate: ctx.acts[0]!.startDate, lastDate: ctx.acts.at(-1)!.startDate })
  const byMonth = new Map<number, Set<number>>()
  for (const a of ctx.acts) {
    const k = dayKey(a.startDate)!
    const m = +k.slice(5, 7)
    byMonth.set(m, (byMonth.get(m) ?? new Set()).add(+k.slice(8, 10)))
  }
  const months = series.map((m) => {
    const partial = partialOfMonth(ctx, m.month)
    return {
      month: m.month, label: MONTH_LABELS[m.month - 1]!, daysInMonth: new Date(Date.UTC(ctx.year, m.month, 0)).getUTCDate(),
      activeDays: [...(byMonth.get(m.month) ?? [])].sort((a, b) => a - b),
      status: m.status === 'outside-coverage' ? ('outside-coverage' as const) : ('ok' as const),
      ...(partial ? { partial } : {}),
    }
  })
  // Destaque: meses COMPLETOS com mais dias ativos. Só com pelo menos 2 completos, superando o menor deles.
  // Empate de 2 meses: os dois são destacados e a frase diz que empataram; de 3 ou mais, não há líder claro (sem destaque).
  const complete = months.filter((m) => m.status === 'ok' && !m.partial)
  const most = complete.length ? Math.max(...complete.map((m) => m.activeDays.length)) : 0
  const lowest = complete.length ? Math.min(...complete.map((m) => m.activeDays.length)) : 0
  const leaders = complete.length >= 2 && most > 0 && most > lowest ? complete.filter((m) => m.activeDays.length === most) : []
  const clear = leaders.length >= 1 && leaders.length <= 2 ? leaders : []
  const head = `${formatInteger(totalDays)} dias com atividade no período.`
  const names = clear.map((m) => monthName(m.month)!).join(' e ')
  return {
    chart: { kind: 'month-dots', months, ...(clear.length ? { highlight: clear.map((m) => m.month) } : {}) },
    cardText: clear.length ? `${head} Mais dias ativos: ${names}, com ${formatInteger(most)}${clear.length > 1 ? ' cada' : ''}.` : head,
    partialNotes: months.filter((m) => m.partial).map((m) => `${cap(monthName(m.month)!)} tem dados só ${m.partial}: mês parcial, fora do destaque.`),
  }
}

const consistency: Rule = {
  id: 'consistency',
  run: (ctx) => {
    const days = ctx.summary.activeDays
    if (days < 5) return 'menos de 5 dias com atividade'
    if (ctx.periodDays < 14) return 'período com menos de 14 dias'
    const share = days / ctx.periodDays
    const monthDots = activeDaysByMonth(ctx, days)
    return make(ctx, {
      id: 'consistency', role: 'consistencia', family: 'frequency', title: 'Dias ativos, mês a mês',
      headline: { value: formatInteger(days), unit: 'dias com corrida' }, rawValue: days, visual: 'month-dots',
      score: clamp(55 + share * 40, 0, 90),
      explanation: `Você tem atividade registrada em ${formatInteger(days)} dos ${formatInteger(ctx.periodDays)} dias do período (${pct(share)})${ctx.summary.sessionCount !== days ? `, somando ${formatInteger(ctx.summary.sessionCount)} ${countNoun(ctx, ctx.summary.sessionCount)}` : ''}.`,
      cardText: monthDots.cardText,
      metric: 'Dias locais distintos com atividade ÷ dias do período coberto', used: ctx.acts.length, excluded: 0, cols: [COL.date],
      limits: [
        'Dias sem registro podem incluir treinos não exportados.',
        'Meses fora do período do arquivo aparecem como "sem dados", não como zero.',
        ...monthDots.partialNotes,
      ],
      chart: monthDots.chart,
    })
  },
}

const monthlyRhythm: Rule = {
  id: 'monthly-rhythm',
  run: (ctx) => {
    const series = monthlySeries(ctx.acts, ctx.year, ctx.range.firstDate ? ctx.range : { firstDate: ctx.acts[0]!.startDate, lastDate: ctx.acts.at(-1)!.startDate })
    const withData = series.filter((m) => isPositiveFinite(m.distanceMeters))
    if (withData.length < 3) return `só ${withData.length} mês(es) com distância (mínimo 3)`
    const best = busiestMonth(series)!
    // Mês parcial = o arquivo cobre só parte dele. Ele aparece marcado e NÃO entra na média (compararia 16 dias com 30).
    const partials = new Map(series.map((m) => [m.month, partialOfMonth(ctx, m.month)] as const).filter(([, p]) => p !== undefined))
    const complete = withData.filter((m) => !partials.has(m.month))
    const base = complete.length >= 2 ? complete : withData
    const avg = base.reduce((s, m) => s + m.distanceMeters!, 0) / base.length
    const contrast = best.distanceMeters! / avg
    const name = monthName(best.month)!
    return make(ctx, {
      id: 'monthly-rhythm', role: 'ritmo', family: 'calendar', title: `${cap(name)} foi o seu mês`,
      headline: { value: km(best.distanceMeters!), unit: 'km' }, rawValue: best.distanceMeters!, visual: 'monthly-bars',
      score: contrast < 1.1 ? 50 : clamp(65 + (contrast - 1) * 40, 0, 90),
      explanation: `${cap(name)} teve o maior volume do período: ${formatKm(best.distanceMeters!, 1)}. A média dos ${base.length} meses ${base === complete ? 'completos' : 'com dados'} foi ${formatKm(avg, 1)}.`,
      metric: 'Distância somada por mês local', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: [
        'Meses fora do período do arquivo aparecem como "sem dados", não como zero.',
        ...[...partials].map(([m, p]) => `${cap(monthName(m)!)} tem dados só ${p}: mês parcial, fora da média.`),
      ],
      chart: { kind: 'months', highlight: best.month, averageMeters: avg, months: series.map((m) => ({ month: m.month, label: MONTH_LABELS[m.month - 1]!, meters: m.distanceMeters, status: m.status, ...(partials.get(m.month) ? { partial: partials.get(m.month) } : {}) })) },
    })
  },
}

const longestRun: Rule = {
  id: 'longest-run',
  run: (ctx) => {
    if (ctx.withDistance.length < 2) return 'com uma única atividade, coincide com a distância total'
    const a = longestActivity(ctx.acts)!
    const avg = ctx.summary.averageDistanceMeters!
    const ratio = a.distanceMeters! / avg
    if (ratio < 1.15) return 'a maior atividade não se destaca da média (menos de 15% acima)'
    const ties = ctx.withDistance.filter((x) => x.id !== a.id && Math.abs(x.distanceMeters! - a.distanceMeters!) < 1)
    return make(ctx, {
      id: 'longest-run', role: 'destaque', family: 'peak-distance', title: 'O longão do ano',
      // Valor de uma única atividade: sempre 2 casas, igual ao da explicação (22,01 e não 22,0).
      headline: { value: formatKmValue(a.distanceMeters!, 2), unit: 'km' }, rawValue: a.distanceMeters!, visual: 'big-number',
      score: clamp(70 + (ratio - 1) * 10, 0, 90),
      explanation: `Em ${formatDayMonth(dayKey(a.startDate)!)}, ${formatKm(a.distanceMeters!, 2)} em uma única atividade registrada. A média das suas atividades foi ${formatKm(avg, 1)}.`,
      metric: 'Maior distância em uma atividade', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      subjectActivityIds: [a.id],
      limits: ties.length ? [`Outra(s) ${ties.length} atividade(s) têm a mesma distância (${ties.map((t) => formatDayMonth(dayKey(t.startDate)!)).join(', ')}); mostramos a mais antiga.`] : [],
    })
  },
}

const biggestDayRule: Rule = {
  id: 'biggest-day',
  run: (ctx) => {
    const d = biggestDay(ctx.acts)
    const longest = longestActivity(ctx.acts)
    if (!d || !longest) return 'nenhum dia com 2 ou mais atividades com distância'
    if (d.distanceMeters! <= longest.distanceMeters! * 1.15) return 'redundante com a maior atividade'
    return make(ctx, {
      id: 'biggest-day', role: 'destaque', family: 'peak-distance', title: 'O dia mais cheio',
      headline: { value: km(d.distanceMeters!), unit: 'km no dia' }, rawValue: d.distanceMeters!, visual: 'big-number', score: 70,
      explanation: `Em ${formatDayMonth(d.day)}, ${formatInteger(d.distanceCount)} atividades somaram ${formatKm(d.distanceMeters!, 2)}.`,
      metric: 'Soma de distância das atividades de um mesmo dia local', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: ['É a soma de várias atividades no dia (por exemplo aquecimento, parte principal e desaquecimento), não uma corrida única.'],
    })
  },
}

const biggestWeekRule: Rule = {
  id: 'biggest-week',
  run: (ctx) => {
    const w = biggestWeek(ctx.acts)
    if (!w || w.sessionCount < 2) return 'sem semana com 2 ou mais corridas (dias diferentes) com distância'
    return make(ctx, {
      id: 'biggest-week', role: 'destaque', family: 'peak-distance', title: 'A semana mais forte',
      headline: { value: km(w.distanceMeters), unit: 'km na semana' }, rawValue: w.distanceMeters, visual: 'big-number', score: 55,
      explanation: `Na semana que começou em ${formatDayMonth(w.weekStart)}, ${formatKm(w.distanceMeters, 1)} em ${formatInteger(w.sessionCount)} ${countNoun(ctx, w.sessionCount)}.`,
      metric: 'Soma de distância por semana (segunda a domingo, dias locais)', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: ['Semanas nas pontas do período podem estar incompletas.'],
    })
  },
}

const dayStreak: Rule = {
  id: 'day-streak',
  run: (ctx) => {
    const s = longestDayStreak(ctx.acts)
    if (!s || s.length < 3) return 'nenhuma sequência de 3 dias ou mais'
    return make(ctx, {
      id: 'day-streak', role: 'consistencia', family: 'streak', title: 'Dias seguidos',
      headline: { value: formatInteger(s.length), unit: 'dias seguidos' }, rawValue: s.length, visual: 'streak-strip',
      score: clamp(50 + s.length * 3, 0, 90),
      explanation: `De ${formatDayMonth(s.from)} a ${formatDayMonth(s.to)}, há atividade registrada em todos os dias.`,
      metric: 'Maior série de dias locais consecutivos com atividade', used: ctx.acts.length, excluded: 0, cols: [COL.date],
      limits: ['Considera apenas o que está no arquivo.'],
      chart: (() => {
        const { flags, keys } = unitFlags(ctx.period.from, ctx.period.to, 1, new Set(ctx.acts.map((a) => dayKey(a.startDate)!)), (d) => d)
        return { kind: 'streak', unit: 'dia', flags, start: Math.max(0, keys.indexOf(s.from)), length: s.length } as const
      })(),
    })
  },
}

const weekStreak: Rule = {
  id: 'week-streak',
  run: (ctx) => {
    const s = longestWeekStreak(ctx.acts)
    if (!s || s.length < 4) return 'nenhuma sequência de 4 semanas ou mais'
    return make(ctx, {
      id: 'week-streak', role: 'consistencia', family: 'streak', title: 'Semanas sem falhar',
      headline: { value: formatInteger(s.length), unit: 'semanas seguidas' }, rawValue: s.length, visual: 'streak-strip',
      score: clamp(48 + s.length * 2, 0, 88),
      explanation: `${formatInteger(s.length)} semanas seguidas, ${s.from < ctx.period.from ? `desde ${formatDayMonth(ctx.period.from)}` : `a partir da semana de ${formatDayMonth(s.from)}`}, com ao menos uma atividade em cada uma (semanas de segunda a domingo).`,
      metric: 'Maior série de semanas (segunda a domingo) consecutivas com atividade', used: ctx.acts.length, excluded: 0, cols: [COL.date],
      chart: (() => {
        const { flags, keys } = unitFlags(ctx.period.from, ctx.period.to, 7, new Set(ctx.acts.map((a) => weekStartKey(a.startDate)!)), (d) => weekStartKey(d)!)
        const start = Math.max(0, keys.indexOf(s.from))
        return { kind: 'streak', unit: 'semana', flags, start, length: Math.min(s.length, flags.length - start) } as const
      })(),
    })
  },
}

const comeback: Rule = {
  id: 'comeback',
  run: (ctx) => {
    const g = longestGap(ctx.acts, 21)
    if (!g) return 'nenhum intervalo de 21 dias ou mais sem atividades'
    if (ctx.acts.length < 10) return 'menos de 10 atividades: não dá para saber o que é intervalo atípico'
    // Limiar relativo ao próprio histórico: o intervalo precisa ser bem maior que o habitual.
    const days = [...new Set(ctx.acts.map((a) => dayKey(a.startDate)!))].sort()
    const gaps = days.slice(1).map((d, i) => daysBetween(days[i]!, d)!).sort((a, b) => a - b)
    const typical = gaps[Math.floor(gaps.length / 2)]!
    if (g.daysWithout + 1 < typical * 4) return `intervalo de ${g.daysWithout} dias é comum no seu histórico (intervalo típico: ${typical} dias)`
    return make(ctx, {
      id: 'comeback', role: 'descoberta', family: 'return', title: 'A volta',
      headline: { value: formatInteger(g.daysWithout), unit: 'dias sem corridas registradas' }, rawValue: g.daysWithout, visual: 'calendar-grid',
      score: clamp(60 + g.daysWithout / 3, 0, 88),
      explanation: `Entre ${formatDayMonth(g.lastDayBefore)} e ${formatDayMonth(g.returnDay)} não há atividades registradas no arquivo. A retomada foi em ${formatDayMonth(g.returnDay)}.`,
      metric: 'Maior intervalo de dias sem atividade entre duas atividades do arquivo', used: ctx.acts.length, excluded: 0, cols: [COL.date],
      limits: ['Não é possível saber o motivo do intervalo; pode haver treinos não exportados.'],
    })
  },
}

const milestone: Rule = {
  id: 'milestone',
  run: (ctx) => {
    const c = milestoneCrossings(ctx.acts)
    if (!c.length) return 'distância acumulada abaixo de 500 km'
    const top = c.at(-1)!
    return make(ctx, {
      id: 'milestone', role: 'destaque', family: 'milestone', title: 'Marco do ano',
      headline: { value: formatInteger(top.thresholdMeters / 1000), unit: 'km acumulados' }, rawValue: top.thresholdMeters, visual: 'milestone-line',
      score: clamp(60 + (top.thresholdMeters / 500_000) * 4, 0, 90),
      explanation: `Você passou de ${formatInteger(top.thresholdMeters / 1000)} km acumulados no ano no dia ${formatDayMonth(top.day)}.`,
      metric: 'Distância acumulada no período, em ordem cronológica', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      subjectActivityIds: [top.activityId],
      chart: (() => {
        const byWeek = new Map<string, number>()
        let acc = 0
        for (const a of [...ctx.withDistance].sort((x, y) => x.startDate.localeCompare(y.startDate))) {
          acc += a.distanceMeters!
          byWeek.set(weekStartKey(a.startDate)!, acc)
        }
        return { kind: 'milestone', points: [...byWeek].map(([day, cumulativeMeters]) => ({ day, cumulativeMeters })), marks: c.map((x) => ({ thresholdMeters: x.thresholdMeters, day: x.day })) } as const
      })(),
    })
  },
}

const longRun: Rule = {
  id: 'first-long-run',
  run: (ctx) => {
    const r = firstLongRun(ctx.acts)
    if (!r) return 'nenhuma atividade de 10 km ou mais'
    const [title, base] = r.label === 'maratona' ? ['Sua primeira maratona do ano', 90] : r.label === 'meia maratona' ? ['Sua primeira meia do ano', 75] : ['Seus primeiros 10 km do ano', 40]
    // Feito raro no período (poucas atividades acima do marco) vale mais do que um marco rotineiro.
    const reached = ctx.withDistance.filter((a) => a.distanceMeters! >= r.meters).length
    const score = clamp((base as number) + (reached <= 3 && ctx.acts.length >= 5 ? 25 : 0), 0, 85)
    return make(ctx, {
      id: 'first-long-run', role: 'destaque', family: 'firsts', title: title as string,
      headline: { value: km(r.activity.distanceMeters!), unit: 'km' }, rawValue: r.activity.distanceMeters!, visual: 'big-number', score,
      explanation: `Em ${formatDayMonth(dayKey(r.activity.startDate)!)}, ${formatKm(r.activity.distanceMeters!, 2)} em uma atividade: a primeira do ano, nos dados, a alcançar ${r.label}.`,
      metric: `Primeira atividade do período com distância ≥ ${r.label}`, used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: ['"Primeira do ano" nos dados importados; não afirma que seja a primeira da sua vida.'],
      subjectActivityIds: [r.activity.id],
    })
  },
}

const bestPace: Rule = {
  id: 'best-pace',
  run: (ctx) => {
    const pool = ctx.acts.filter((a) => !a.indoor)
    // Duas faixas, para não comparar um trecho curto com uma corrida longa: 5 km ou mais, e de 2 a 5 km.
    const long = fastestAveragePace(pool, 5000)
    const short = fastestAveragePace(pool, 2000, 5000)
    const found = [long, short].filter((a): a is Activity => !!a)
    if (!found.length) return 'nenhuma atividade ao ar livre de 2 km ou mais com ritmo médio válido'
    const rowOf = (a: Activity, label: string) => ({
      label, value: formatPace(a.averagePaceSecondsPerKm).replace('/km', ''), unit: '/km',
      detail: `${formatKmValue(a.distanceMeters!, 2)} km \u00B7 ${formatDayMonthShort(dayKey(a.startDate)!)}`,
    })
    const sentence = (a: Activity, range: string) => `${range}: ${formatPace(a.averagePaceSecondsPerKm)} em ${formatKm(a.distanceMeters!, 2)}, em ${formatDayMonth(dayKey(a.startDate)!)}`
    const main = long ?? short!
    return withoutIndoor(ctx, make(ctx, {
      id: 'best-pace', role: 'destaque', family: 'peak-pace', title: 'Seu ritmo mais rápido',
      headline: { value: formatPace(main.averagePaceSecondsPerKm).replace('/km', ''), unit: '/km' }, rawValue: main.averagePaceSecondsPerKm!, visual: 'big-number', score: 68,
      explanation: `${[long && sentence(long, 'Em atividades de 5 km ou mais'), short && sentence(short, 'Em atividades de 2 a 5 km')].filter(Boolean).join('. ')}. São os melhores resultados encontrados nos dados importados, em cada faixa de distância.`,
      // Com as duas faixas, os números (ritmo, distância e data) já estão nas linhas do card; o texto curto só diz o que são.
      cardText: long && short ? 'Melhor ritmo médio de uma só atividade em cada faixa de distância, nos dados importados. Não é recorde pessoal.' : undefined,
      metric: 'Menor ritmo médio informado por faixa de distância (2 a 5 km e 5 km ou mais), sem esteira', used: pool.length, excluded: 0, cols: [COL.pace, COL.distance],
      limits: [
        'Não é um recorde pessoal: o arquivo é um resumo e não tem parciais por quilômetro.',
        'Cada faixa é comparada à parte, porque o ritmo médio de uma atividade curta costuma ser mais rápido que o de uma longa.',
        'Partes do mesmo treino gravadas em linhas separadas (aquecimento, parte principal) valem individualmente.',
      ],
      subjectActivityIds: found.map((a) => a.id),
      chart: long && short ? { kind: 'duo', rows: [rowOf(long, '5 km ou mais'), rowOf(short, 'de 2 a 5 km')] } : undefined,
    }))
  },
}

const avgPace: Rule = {
  id: 'avg-pace',
  run: (ctx) => {
    const p = aggregatePace(ctx.acts, 'timer')
    if (p.secondsPerKm === undefined) return 'sem atividades com distância e tempo cronometrado'
    if (p.activitiesUsed < 10) return 'menos de 10 atividades: o ritmo agregado seria só o de poucas corridas'
    return make(ctx, {
      id: 'avg-pace', role: 'ritmo', family: 'pace', title: 'O ritmo do ano',
      headline: { value: formatPace(p.secondsPerKm).replace('/km', ''), unit: '/km' }, rawValue: p.secondsPerKm, visual: 'big-number', score: 50,
      explanation: `Tempo cronometrado total dividido pela distância total de ${formatInteger(p.activitiesUsed)} atividades.`,
      metric: 'Tempo cronometrado total ÷ distância total (não é a média dos ritmos)', timeBasis: 'timer', used: p.activitiesUsed, excluded: p.activitiesExcluded, cols: [COL.timer, COL.distance],
      limits: ['Mistura treinos leves, intervalados e provas; por isso descreve o conjunto, não o seu ritmo de corrida.'],
    })
  },
}

const paceEvolutionRule: Rule = {
  id: 'pace-evolution',
  run: (ctx) => {
    let best: ReturnType<typeof paceEvolution> | undefined
    for (const b of DISTANCE_BUCKETS) {
      const e = paceEvolution(ctx.acts, b, ctx.period.from, ctx.period.to, 8)
      if (e && (!best || e.first.runs + e.second.runs > best.first.runs + best.second.runs)) best = e
    }
    if (!best) return 'menos de 8 corridas ao ar livre em cada metade do período em uma mesma faixa de distância'
    if (Math.abs(best.deltaPercent) < 2) return `diferença de ${Math.abs(best.deltaPercent).toFixed(1).replace('.', ',')}% pequena demais para destacar (mínimo 2%)`
    // Robustez: o ritmo agregado e a mediana das corridas precisam apontar para o mesmo lado.
    if (Math.sign(best.second.medianSecondsPerKm - best.first.medianSecondsPerKm) !== Math.sign(best.deltaSecondsPerKm)) return 'a mediana das corridas contradiz o ritmo agregado: diferença não é consistente'
    const faster = best.deltaSecondsPerKm < 0
    return make(ctx, {
      id: 'pace-evolution', role: 'ritmo', family: 'progress', title: `Seus ${best.bucket.label}, de uma metade à outra`,
      headline: { value: formatInteger(Math.round(Math.abs(best.deltaSecondsPerKm))), unit: `s/km ${faster ? 'a menos' : 'a mais'}` }, rawValue: best.deltaSecondsPerKm, visual: 'comparison-bars',
      // Teto baixo: o tipo de treino (leve, tempo, prova) não é controlado, então a evidência é fraca.
      score: clamp(55 + Math.abs(best.deltaPercent), 0, 68),
      explanation: `Nas corridas de ${best.bucket.label} (${best.first.runs} na primeira metade do período, ${best.second.runs} na segunda), o ritmo agregado passou de ${formatPace(best.first.secondsPerKm)} para ${formatPace(best.second.secondsPerKm)}. É uma diferença observada entre as duas metades; não indica a causa.`,
      metric: `Ritmo agregado (tempo cronometrado ÷ distância) em corridas de ${best.bucket.label}, primeira vs. segunda metade`, timeBasis: 'timer',
      used: best.first.runs + best.second.runs, excluded: 0, cols: [COL.timer, COL.distance, COL.date],
      limits: ['Terreno, clima, esforço e tipo de treino não são controlados.', 'Esteira fora; faixa de distância: ' + `${formatKm(best.bucket.minMeters, 1)} a ${formatKm(best.bucket.maxMeters, 1)}.`],
      chart: { kind: 'compare', a: { label: '1ª metade', value: best.first.secondsPerKm, text: formatPace(best.first.secondsPerKm) }, b: { label: '2ª metade', value: best.second.secondsPerKm, text: formatPace(best.second.secondsPerKm) } },
    })
  },
}

const yearOverYear: Rule = {
  id: 'year-over-year',
  run: (ctx) => {
    const c = compareYearOverYear(ctx.input.activities, ctx.year, ctx.range, { scope: ctx.input.scope, includeIndoor: ctx.includeIndoor })
    if (!c.comparable) return `não comparável: ${c.reason}`
    if (c.distancePercent === undefined) return c.reason ?? 'sem distância no ano anterior'
    const cur = c.current!.distanceMeters, prev = c.previous!.distanceMeters
    const w = c.window!
    const [wf, wt] = [`${ctx.year}-${w.from}`, `${ctx.year}-${w.to}`]
    const abs = Math.abs(c.distancePercent)
    // Ano anterior inteiro (a janela comparável pode ser só parte dele): evita ler o total do mesmo período como o do ano.
    const prevFull = summarize(filterActivities(ctx.input.activities, { year: c.previousYear, scope: ctx.input.scope, includeIndoor: ctx.includeIndoor })).distanceMeters.value
    const windowIsWholeYear = w.to === '12-31'
    // A diferença sai dos valores JÁ ARREDONDADOS que aparecem no card (1.952 − 1.891 = 61), para quem subtrai na tela chegar no mesmo número.
    const diffKm = Math.abs(Math.round(prev.value! / 1000) - Math.round(cur.value! / 1000))
    const pctText = formatPercentChange(cur.value, prev.value)
    const diffText = diffKm === 0 ? `${pctText}, diferença menor que 1 km` : `${pctText}, cerca de ${formatInteger(diffKm)} km ${cur.value! < prev.value! ? 'a menos' : 'a mais'}`
    const short = windowIsWholeYear ? '' : ` até ${formatDayMonthShort(wt)}`
    // Diferença observada de frequência x tamanho médio: só quando algum dos dois mudou ao menos 10% e há amostra nos dois lados.
    const [nC, nP] = [c.current!.distanceSessionCount, c.previous!.distanceSessionCount]
    const [aC, aP] = [c.current!.averageSessionDistanceMeters, c.previous!.averageSessionDistanceMeters]
    const moved = (x: number, y: number) => Math.abs(x - y) / y >= 0.1
    const noun = countNoun(ctx, 2)
    const kmAvg = (m: number) => formatKmValue(m, 1)
    const complement: Complement | undefined = nC >= 5 && nP >= 5 && aC !== undefined && aP !== undefined && (moved(nC, nP) || moved(aC, aP))
      ? { key: 'yoy-mix', text: `${formatInteger(nC)} ${noun} de ${kmAvg(aC)} km em média contra ${formatInteger(nP)} de ${kmAvg(aP)} km`, tag: 'OBSERVADO' }
      : undefined
    return make(ctx, {
      id: 'year-over-year', role: 'ritmo', family: 'compare', title: `${ctx.year} contra ${c.previousYear}`,
      headline: { value: formatPercentChange(cur.value, prev.value), unit: 'em distância' }, rawValue: c.distancePercent, visual: 'comparison-bars',
      score: abs < 2 ? 55 : abs >= 10 ? 85 : 78,
      explanation: windowIsWholeYear
        ? `${formatKm(cur.value!, 0)} em ${ctx.year} contra ${formatKm(prev.value!, 0)} em ${c.previousYear} (${diffText}).`
        : `De ${formatDayMonth(wf)} a ${formatDayMonth(wt)}, ${formatKm(cur.value!, 0)} em ${ctx.year} contra ${formatKm(prev.value!, 0)} em ${c.previousYear} no mesmo intervalo (${diffText}).${prevFull !== undefined ? ` O ano inteiro de ${c.previousYear} somou ${formatKm(prevFull, 0)}.` : ''}`,
      metric: 'Distância total em janelas de mesma duração (mesmo mês/dia nos dois anos)', used: cur.counted, excluded: cur.missing, cols: [COL.distance, COL.date],
      limits: [`Janela comparada: ${formatDayMonth(wf)} a ${formatDayMonth(wt)} nos dois anos.`, 'Compara volume; não diz nada sobre esforço, desempenho ou saúde.', ...(complement ? ['Contagem em corridas (as do mesmo dia valem uma) e média de distância por corrida, entre as que têm distância válida; é uma diferença observada, sem causa atribuída.'] : [])],
      complement,
      chart: {
        kind: 'compare',
        a: { label: `${c.previousYear}${short}`, value: prev.value!, text: formatKm(prev.value!, 0) },
        b: { label: `${ctx.year}${short}`, value: cur.value!, text: formatKm(cur.value!, 0) },
        ...(!windowIsWholeYear && prevFull !== undefined ? { reference: { label: `${c.previousYear} ano todo`, value: prevFull, text: formatKm(prevFull, 0) } } : {}),
      },
    })
  },
}

/** Placar do ano: só números que as outras cenas já calculam (nada novo, nada estimado). */
function scoreboardCells(ctx: Ctx) {
  const t = total(ctx)
  // Maior numa só gravação (uma linha do arquivo) e maior dia somado (corridas do mesmo dia, partes somadas): dois números distintos.
  const single = ctx.acts.reduce((m, a) => (isPositiveFinite(a.distanceMeters) && a.distanceMeters > m ? a.distanceMeters : m), 0)
  const perSession = new Map<string, { meters: number; parts: number }>()
  for (const a of ctx.acts) {
    if (!isPositiveFinite(a.distanceMeters)) continue
    const k = sessionKey(a)
    const e = perSession.get(k) ?? { meters: 0, parts: 0 }
    e.meters += a.distanceMeters; e.parts++
    perSession.set(k, e)
  }
  const biggest = [...perSession.values()].sort((a, b) => b.meters - a.meters)[0]
  const cells: { value: string; unit?: string; label: string }[] = []
  const sessions = ctx.summary.sessionCount, days = ctx.summary.activeDays
  if (t.value !== undefined) cells.push({ value: km(t.value), unit: 'km', label: 'percorridos' })
  cells.push({ value: formatInteger(sessions), label: countNoun(ctx, sessions) })
  // Se o melhor dia foi feito em partes e somou mais que qualquer gravação, esse total entra no placar.
  // Senão, só corrida: uma corrida por dia ⇒ "dias" repetiria o número acima; a média por corrida diz algo novo.
  const avg = ctx.summary.averageSessionDistanceMeters
  if (biggest && biggest.parts > 1 && biggest.meters > single) {
    cells.push({ value: formatKmValue(biggest.meters, 2), unit: 'km', label: 'maior dia somado' })
  } else if (sessions === days && avg !== undefined && ctx.summary.distanceSessionCount >= 2) {
    cells.push({ value: km(avg), unit: 'km', label: `média por ${countNoun(ctx, 1)}` })
  } else {
    cells.push({ value: formatInteger(days), label: days === 1 ? 'dia com atividade' : 'dias com atividade' })
  }
  if (single > 0 && sessions >= 2) cells.push({ value: formatKmValue(single, 2), unit: 'km', label: ctx.scopeName === 'Corrida' ? 'maior numa só gravação' : 'maior atividade' })
  return cells
}

/**
 * Uma curiosidade para fechar o placar, escolhida entre as que ainda NÃO apareceram em outro card
 * (`shown`): a mesma equivalência nunca se repete na sequência.
 */
export function closingComplement(ctx: Ctx, shown: ReadonlySet<string>): Complement | undefined {
  const options = [
    clockComplement(ctx.summary.timerTimeSeconds.counted >= 5 ? ctx.summary.timerTimeSeconds.value : undefined),
    marathonComplement(total(ctx).value),
    everestComplement(elevationSummary(ctx.acts).coverage >= 0.5 ? elevationSummary(ctx.acts).meters : undefined),
  ]
  return options.find((o): o is Complement => !!o && !shown.has(o.key))
}

const closing: Rule = {
  id: 'closing',
  run: (ctx) => {
    const t = total(ctx)
    return make(ctx, {
      id: 'closing', role: 'encerramento', family: 'closing', title: 'Esse foi o meu ano correndo',
      headline: { value: String(ctx.year) }, rawValue: ctx.year, visual: 'big-number', score: 100,
      chart: { kind: 'scoreboard', cells: scoreboardCells(ctx) },
      limits: ['"Maior numa só gravação" é uma única linha do arquivo (não soma partes). "Maior dia somado" só aparece quando o dia foi feito em partes (aquecimento, parte principal, desaquecimento) e a soma supera qualquer gravação.'],
      explanation: t.value !== undefined
        ? `${formatInteger(ctx.summary.sessionCount)} ${countNoun(ctx, ctx.summary.sessionCount)}, ${formatKm(t.value, 0)}${ctx.summary.sessionCount !== ctx.summary.activeDays ? ` e ${formatInteger(ctx.summary.activeDays)} dias com atividade` : ''}.`
        : `${formatInteger(ctx.summary.sessionCount)} ${countNoun(ctx, ctx.summary.sessionCount)} em ${formatInteger(ctx.summary.activeDays)} dias.`,
      metric: 'Síntese do período (reaproveita totais já mostrados)', used: ctx.acts.length, excluded: 0, cols: [COL.date, COL.distance],
    })
  },
}

/**
 * Mosaico "O ano em fichas": distância, dias ativos, tempo e subida numa cena só. Reaproveita exatamente os mesmos
 * números e os mesmos mínimos das cenas de distância, tempo e subida (que passam a ser opcionais, para não repetir).
 */
const yearInNumbers: Rule = {
  id: 'year-in-numbers',
  run: (ctx) => {
    const t = total(ctx)
    if (t.value === undefined) return 'nenhuma atividade com distância válida'
    const time = ctx.summary.timerTimeSeconds
    const up = elevationSummary(ctx.acts)
    const hasTime = time.value !== undefined && time.counted >= 5
    const hasUp = up.meters !== undefined && up.coverage >= 0.5
    const cells = [
      { label: 'DISTÂNCIA TOTAL', value: km(t.value), unit: 'km' },
      { label: 'DIAS ATIVOS', value: formatInteger(ctx.summary.activeDays) },
      ...(hasTime ? [{ label: 'TEMPO TOTAL', value: formatHours(time.value).replace(' h', ''), unit: 'h' }] : []),
      ...(hasUp ? [{ label: 'SUBIDA TOTAL', value: formatInteger(up.meters), unit: 'm' }] : []),
    ]
    if (cells.length < 3) return 'menos de 3 totais com dados (distância, dias ativos, tempo e subida)'
    const parts = ['distância', 'dias ativos', ...(hasTime ? ['tempo'] : []), ...(hasUp ? ['subida'] : [])]
    return make(ctx, {
      id: 'year-in-numbers', role: 'escala', family: 'distance', title: 'O ano em fichas',
      headline: { value: km(t.value), unit: 'km' }, rawValue: t.value, visual: 'mosaic', score: 86,
      explanation: `${cap(parts.slice(0, -1).join(', '))} e ${parts.at(-1)} do período, cada um na sua ficha. ${totalExplanation(ctx, t.counted)}`,
      cardText: `${cap(parts.slice(0, -1).join(', '))} e ${parts.at(-1)} do período.`,
      metric: 'Totais do período: distância, dias locais distintos com atividade, tempo cronometrado e subida (esteira fora da subida)',
      timeBasis: hasTime ? 'timer' : undefined, used: t.counted, excluded: t.missing,
      cols: [COL.distance, COL.date, ...(hasTime ? [COL.timer] : []), ...(hasUp ? [COL.elevation] : []), COL.type],
      limits: [
        `Escopo: ${ctx.scopeName}.`,
        ...(hasTime ? ['Tempo cronometrado: não é o tempo decorrido nem o tempo em movimento.'] : []),
        ...(hasUp ? ['Subida: atividades em esteira ficam de fora; a altitude vem do relógio e varia de aparelho para aparelho.'] : []),
        ...(marathonComplement(t.value) ? ['Equivalência ilustrativa: maratona = 42,195 km.'] : []),
      ],
      chart: { kind: 'mosaic', cells },
      complement: marathonComplement(t.value),
    })
  },
}

// ---------- histórias de relações (docs/DATA_CONTRACT.md §13) ----------
/** Distância e ritmo só se comparam dentro de uma modalidade: 35 km de bicicleta e 10 km de corrida não são comparáveis. */
const MIXED_SPORTS = 'o recorte mistura modalidades: distâncias e ritmos de esportes diferentes não se comparam'
const mixedSports = (ctx: Ctx) => ctx.acts.some((a) => !isRunningType(a.normalizedType))
const paceOf = (a: Activity) => (isPositiveFinite(a.averagePaceSecondsPerKm) ? a.averagePaceSecondsPerKm : undefined)
const noun = (ctx: Ctx, n = 2) => countNoun(ctx, n)
/** Contagem de gravações (cada atividade do arquivo), diferente de "corridas" do app, que contam um dia como uma só. */
const rec = (ctx: Ctx, n = 2) => (ctx.scopeName === 'Corrida' ? (n === 1 ? 'gravação' : 'gravações') : countNoun(ctx, n))
const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const minutesOfDay = (iso: string) => { const p = parseLocalIso(iso); return p ? p.hour * 60 + p.minute : undefined }

/** Par de corridas de 3 km ou mais, em dias diferentes, com distância (até 1%) e ritmo (até 3 s/km) quase iguais. */
const twinRuns: Rule = {
  id: 'twin-runs',
  run: (ctx) => {
    if (mixedSports(ctx)) return MIXED_SPORTS
    const list = ctx.withDistance
      .filter((a) => a.distanceMeters! >= 3000 && paceOf(a) !== undefined && dayKey(a.startDate))
      .sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.id < b.id ? -1 : 1))
    if (list.length < 20) return `só ${list.length} ${rec(ctx, list.length)} de 3 km ou mais com ritmo (mínimo 20)`
    let best: { a: Activity; b: Activity; score: number } | undefined
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!, b = list[j]!
        if (dayKey(a.startDate) === dayKey(b.startDate)) continue
        const dist = Math.abs(a.distanceMeters! - b.distanceMeters!) / a.distanceMeters!
        const pace = Math.abs(paceOf(a)! - paceOf(b)!)
        if (dist > 0.01 || pace > 3) continue
        const score = dist * 100 + pace
        if (!best || score < best.score) best = { a, b, score }
      }
    }
    if (!best) return 'nenhum par de corridas com distância (até 1% de diferença) e ritmo (até 3 s/km) quase iguais'
    const { a, b } = best
    const [da, db] = [formatKmValue(a.distanceMeters!), formatKmValue(b.distanceMeters!)]
    const [pa, pb] = [formatPace(Math.round(paceOf(a)!)), formatPace(Math.round(paceOf(b)!))]
    const same = da === db && pa === pb
    const gap = daysBetween(dayKey(a.startDate)!, dayKey(b.startDate)!)!
    const [dateA, dateB] = [formatDayMonth(dayKey(a.startDate)!), formatDayMonth(dayKey(b.startDate)!)]
    const gapText = `${formatInteger(gap)} ${gap === 1 ? 'dia' : 'dias'} entre as duas`
    return make(ctx, {
      id: 'twin-runs', role: 'descoberta', family: 'twins', title: same ? 'Duas corridas iguais' : 'Duas corridas quase iguais',
      headline: { value: formatInteger(gap), unit: gap === 1 ? 'dia entre as duas' : 'dias entre as duas' }, rawValue: gap, visual: 'twins',
      score: same ? 74 : 60,
      explanation: same
        ? `Em ${dateA} e em ${dateB}: ${da} km a ${pa} nas duas. Foram ${gapText.replace(' entre as duas', '')} de diferença.`
        : `Em ${dateA}: ${da} km a ${pa}. Em ${dateB}: ${db} km a ${pb}. Foram ${gapText.replace(' entre as duas', '')} de diferença.`,
      cardText: same ? 'A mesma distância e o mesmo ritmo, em dias diferentes.' : 'Distância e ritmo quase iguais, em dias diferentes.',
      metric: 'Par de atividades de 3 km ou mais com distância e ritmo médio (informado pelo Garmin) mais próximos',
      used: list.length, excluded: ctx.acts.length - ctx.withDistance.filter((x) => paceOf(x) !== undefined).length, cols: [COL.distance, COL.date, COL.pace],
      limits: [
        'O par é o mais próximo entre todas as corridas de 3 km ou mais do período, com diferença de até 1% na distância e de até 3 s/km no ritmo; em empate, vale o par mais antigo.',
        'Distância e ritmo iguais não significam o mesmo percurso nem o mesmo esforço: o arquivo não tem trajeto.',
      ],
      subjectActivityIds: [a.id, b.id],
      chart: { kind: 'twins', a: { date: dateA, distance: da, pace: pa }, b: { date: dateB, distance: db, pace: pb }, gapText },
    })
  },
}

/** Marcos de contagem (100ª, 200ª, 300ª corrida…) numa régua do período. */
const RULER_STEPS = [10, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000]
const countRuler: Rule = {
  id: 'count-ruler',
  run: (ctx) => {
    const first = new Map<string, string>()
    for (const a of ctx.acts) {
      const k = sessionKey(a), d = dayKey(a.startDate)
      if (!d) continue
      if (!first.has(k) || d < first.get(k)!) first.set(k, d)
    }
    const days = [...first.values()].sort()
    const total = days.length
    if (total < 30) return `só ${total} ${noun(ctx, total)} (mínimo 30)`
    const step = [...RULER_STEPS].reverse().find((s) => Math.floor(total / s) >= 3)
    if (!step) return 'menos de 3 marcos de contagem no período'
    const marks = Array.from({ length: Math.floor(total / step) }, (_, i) => ({ n: (i + 1) * step, day: days[(i + 1) * step - 1]! }))
    const gaps = marks.slice(1).map((m, i) => daysBetween(marks[i]!.day, m.day)!)
    const [lo, hi] = [Math.min(...gaps), Math.max(...gaps)]
    const gapText = lo === hi ? `${formatInteger(lo)} dias` : `${formatInteger(lo)} a ${formatInteger(hi)} dias`
    const list = marks.map((m) => `a ${m.n}ª em ${formatDayMonth(m.day)}`)
    return make(ctx, {
      id: 'count-ruler', role: 'consistencia', family: 'cadence-year', title: `De ${formatInteger(step)} em ${formatInteger(step)} ${noun(ctx)}`,
      headline: { value: formatInteger(total), unit: `${noun(ctx)} no período` }, rawValue: total, visual: 'ruler', score: 52,
      explanation: `${cap(list.slice(0, -1).join(', '))} e ${list.at(-1)}. Entre um marco e outro passaram ${gapText}.`,
      cardText: `Entre um marco e outro passaram ${gapText}.`,
      metric: 'Posição de cada marco na contagem de atividades do período, em ordem de data (as do mesmo dia valem uma)',
      used: ctx.acts.length, excluded: 0, cols: [COL.date, COL.type],
      limits: [
        `Marcos de ${formatInteger(step)} em ${formatInteger(step)}, escolhidos para dar pelo menos 3 no período; o total é ${formatInteger(total)}.`,
        ...(ctx.scopeName === 'Corrida' ? ['Corridas feitas em partes no mesmo dia contam como uma.'] : []),
        'A régua mostra datas, não regularidade: o intervalo entre marcos é a média de dias, não um ritmo de treino.',
      ],
      chart: { kind: 'ruler', from: ctx.period.from, to: ctx.period.to, marks: marks.map((m) => ({ label: `${m.n}ª`, day: m.day })) },
    })
  },
}

/** Dia da semana em que concentram as corridas longas (10 km ou mais; limite fixo). */
const LONG_RUN_KM = 10
const longRunWeekday: Rule = {
  id: 'long-run-weekday',
  run: (ctx) => {
    if (mixedSports(ctx)) return MIXED_SPORTS
    // Cada gravação conta sozinha: 6 km de manhã e 4 km à noite não são um longão (mesmo critério de "maior numa só gravação").
    const long = ctx.withDistance
      .filter((a) => a.distanceMeters! >= LONG_RUN_KM * 1000)
      .map((a) => ({ day: dayKey(a.startDate) }))
      .filter((s): s is { day: string } => !!s.day)
    if (long.length < 10) return `só ${long.length} ${rec(ctx, long.length)} de ${LONG_RUN_KM} km ou mais (mínimo 10)`
    const counts = new Array(7).fill(0) as number[]
    for (const s of long) counts[weekdayIndex(s.day)!]!++
    const leader = counts.indexOf(Math.max(...counts))
    const second = [...counts].sort((x, y) => y - x)[1]!
    const share = counts[leader]! / long.length
    if (share < 0.4) return `nenhum dia da semana reúne 40% das ${rec(ctx)} de ${LONG_RUN_KM} km ou mais (líder com ${pct(share)})`
    if (counts[leader]! < second * 1.15) return 'empate entre dias da semana: o líder não passa o segundo colocado em 15%'
    // Ritmo médio por dia da semana (tempo ÷ distância), só entre dias com pelo menos 15 atividades.
    const byDay: Activity[][] = Array.from({ length: 7 }, () => [])
    for (const a of ctx.withDistance) { const d = dayKey(a.startDate); if (d) byDay[weekdayIndex(d)!]!.push(a) }
    const paces = byDay.map((l) => (l.length >= 15 ? aggregatePace(l).secondsPerKm : undefined))
    const known = paces.filter((p): p is number => p !== undefined)
    const fastest = known.length >= 3 && paces[leader] !== undefined && paces[leader] === Math.min(...known)
    const paceSentence = fastest ? ` Também foi o dia com o ritmo médio mais rápido (${formatPace(paces[leader]!)}), entre os dias com 15 atividades ou mais.` : ''
    const name = weekdayName(leader)!
    const art = leader >= 5 ? 'O' : 'A'
    return make(ctx, {
      id: 'long-run-weekday', role: 'descoberta', family: 'habit-weekday', title: `${art} ${name} é o dia do longão`,
      headline: { value: formatInteger(counts[leader]!), unit: `de ${formatInteger(long.length)} ${rec(ctx)} de ${LONG_RUN_KM} km ou mais` }, rawValue: counts[leader]!, visual: 'week-profile',
      score: clamp(60 + (share - 0.4) * 60, 60, 86),
      explanation: `${formatInteger(counts[leader]!)} das ${formatInteger(long.length)} ${rec(ctx)} de ${LONG_RUN_KM} km ou mais (${pct(share)}) foram ${onWeekday(leader)}.${paceSentence}`,
      cardText: `${pct(share)} das ${rec(ctx)} de ${LONG_RUN_KM} km ou mais foram ${onWeekday(leader)}.${paceSentence}`,
      metric: `Gravações de ${LONG_RUN_KM} km ou mais por dia da semana local (cada atividade do arquivo conta uma vez)`,
      used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: [
        `"Longão" aqui é só uma gravação de ${LONG_RUN_KM} km ou mais numa só atividade (limite fixo); o arquivo não diz qual era o treino planejado.`,
        'Descreve o que aconteceu nos dados; não indica preferência nem explica o motivo.',
      ],
      chart: { kind: 'week', labels: WEEKDAY_LABELS, counts, highlight: leader },
    })
  },
}

/** Ritmo médio nos dois períodos do dia com mais corridas (pelo menos 15 em cada). */
const DAY_PARTS = [
  { id: 'madrugada', label: 'Madrugada', phrase: 'de madrugada', from: 0, to: 6 },
  { id: 'manha', label: 'Manhã', phrase: 'de manhã', from: 6, to: 12 },
  { id: 'tarde', label: 'Tarde', phrase: 'à tarde', from: 12, to: 18 },
  { id: 'noite', label: 'Noite', phrase: 'à noite', from: 18, to: 24 },
] as const
const dayPeriodPace: Rule = {
  id: 'day-period-pace',
  run: (ctx) => {
    if (mixedSports(ctx)) return MIXED_SPORTS
    const groups = DAY_PARTS.map((p) => {
      const list = ctx.withDistance.filter((a) => { const h = hourOf(a.startDate); return h !== undefined && h >= p.from && h < p.to })
      const agg = aggregatePace(list)
      return { ...p, count: agg.activitiesUsed, pace: agg.secondsPerKm }
    }).filter((g) => g.pace !== undefined && g.count >= 15)
    if (groups.length < 2) return 'menos de 2 períodos do dia com 15 atividades ou mais'
    const two = [...groups].sort((x, y) => y.count - x.count).slice(0, 2).sort((x, y) => x.from - y.from)
    const [a, b] = [two[0]!, two[1]!]
    const [pa, pb] = [Math.round(a.pace!), Math.round(b.pace!)]
    const diff = Math.abs(pa - pb)
    const [fast, slow] = pa <= pb ? [a, b] : [b, a]
    const near = diff < 10
    const fmt = (g: typeof a) => `${formatPace(Math.round(g.pace!))} (${formatInteger(g.count)} ${rec(ctx, g.count)})`
    return make(ctx, {
      id: 'day-period-pace', role: 'ritmo', family: 'habit-daytime', title: `${a.label} ou ${b.label.toLowerCase()}?`,
      headline: { value: formatPace(Math.round(fast.pace!)).replace('/km', ''), unit: `/km ${fast.phrase}` }, rawValue: diff, visual: 'comparison-bars',
      score: near ? 56 : clamp(58 + diff / 2, 58, 80),
      explanation: near
        ? `O ritmo médio ficou quase igual: ${a.phrase}, ${fmt(a)}; ${b.phrase}, ${fmt(b)}. Diferença de ${diff} s/km.`
        : `${cap(fast.phrase)} o ritmo médio foi ${fmt(fast)}, ${diff} s/km mais rápido que ${slow.phrase}, ${fmt(slow)}.`,
      cardText: near ? `Quase igual: diferença de ${diff} s/km.` : `${cap(fast.phrase)}: ${diff} s/km mais rápido.`,
      metric: 'Ritmo médio por período do horário de início (tempo cronometrado ÷ distância somada)',
      timeBasis: 'timer', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length,
      cols: [COL.distance, COL.timer, COL.date],
      limits: [
        'Madrugada: antes das 6 h; manhã: 6 h às 12 h; tarde: 12 h às 18 h; noite: a partir das 18 h. Só entram períodos com 15 atividades ou mais, e a comparação usa os dois com mais atividades.',
        'Os períodos têm distâncias e tipos de treino diferentes: a diferença é observada e não mostra que o horário muda o ritmo.',
      ],
      chart: { kind: 'duo', rows: [a, b].map((g) => ({ label: g.label.toUpperCase(), value: formatPace(Math.round(g.pace!)).replace('/km', ''), unit: '/km', detail: `${formatInteger(g.count)} ${rec(ctx, g.count)}` })) },
    })
  },
}

/** Horário de início mais cedo e mais tarde do período. */
const clockEdges: Rule = {
  id: 'clock-edges',
  run: (ctx) => {
    const list = ctx.acts.map((a) => ({ a, m: minutesOfDay(a.startDate) })).filter((x): x is { a: Activity; m: number } => x.m !== undefined)
    if (list.length < 20) return `só ${list.length} ${noun(ctx, list.length)} com horário de início (mínimo 20)`
    const midnight = list.filter((x) => x.a.startDate.slice(11, 19) === '00:00:00').length
    if (midnight / list.length > 0.3) return 'o arquivo não traz o horário de início de boa parte das atividades'
    const byTime = [...list].sort((x, y) => x.m - y.m || (x.a.startDate < y.a.startDate ? -1 : 1))
    const early = byTime[0]!
    const late = [...byTime].reverse().find((x) => x.m === byTime.at(-1)!.m)!
    // Em empate no mais tarde, vale a atividade mais antiga.
    const latest = byTime.filter((x) => x.m === late.m).sort((x, y) => (x.a.startDate < y.a.startDate ? -1 : 1))[0]!
    if (latest.m - early.m < 120) return 'todas as atividades começaram numa janela de menos de 2 horas'
    const detail = (x: { a: Activity }) => `${formatDayMonth(dayKey(x.a.startDate)!)}${isPositiveFinite(x.a.distanceMeters) ? ` · ${formatKm(x.a.distanceMeters)}` : ''}`
    const sentence = (x: { a: Activity; m: number }, word: string) => `${word} começou às ${fmtMin(x.m)}, em ${formatDayMonth(dayKey(x.a.startDate)!)}${isPositiveFinite(x.a.distanceMeters) ? ` (${formatKm(x.a.distanceMeters)})` : ''}`
    const one = noun(ctx, 1)
    const dawn = list.filter((x) => x.m < 360)
    const dawnDays = new Set(dawn.map((x) => dayKey(x.a.startDate))).size
    const human = ctx.scopeName === 'Corrida' && early.m < 360
    const dawnText = dawn.length > 1 ? ` Antes das 6h houve ${dawn.length} ${rec(ctx, dawn.length)}, em ${dawnDays} ${dawnDays === 1 ? 'dia' : 'dias'}.` : ''
    return make(ctx, {
      id: 'clock-edges', role: 'descoberta', family: 'clock-day', title: human ? `Às ${fmtMin(early.m)} você já estava correndo` : 'As pontas do relógio',
      headline: { value: fmtMin(early.m), unit: `${one} mais cedo` }, rawValue: early.m, visual: 'clock-line', score: human ? 72 : 55,
      explanation: `${cap(sentence(early, `A ${one} mais cedo`))}; ${sentence(latest, `a mais tarde`)}.${dawnText}`,
      cardText: `Do ${fmtMin(early.m)} ao ${fmtMin(latest.m)}: a janela de horários em que você começou ${noun(ctx)}.`,
      metric: 'Menor e maior horário de início (relógio local) entre as atividades do período',
      used: list.length, excluded: ctx.acts.length - list.length, cols: [COL.date],
      limits: ['Horário do relógio do aparelho, sem conversão de fuso.', 'Considera todas as atividades do recorte, inclusive as mais curtas.'],
      subjectActivityIds: [early.a.id, latest.a.id],
      chart: { kind: 'clock', markers: [{ label: 'MAIS CEDO', time: fmtMin(early.m), minutes: early.m, detail: detail(early) }, { label: 'MAIS TARDE', time: fmtMin(latest.m), minutes: latest.m, detail: detail(latest) }] },
    })
  },
}


// ---------- histórias humanas (docs/VISUAL_SYSTEM.md §20) ----------
const COUNT_WORD = ['', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis']
const startMinute = (a: Activity) => minutesOfDay(a.startDate)
const hasRealTimes = (list: Activity[]) => list.every((a) => startMinute(a) !== undefined) && list.some((a) => a.startDate.slice(11, 19) !== '00:00:00')

/** O dia com mais gravações: uma linha do tempo da manhã (ou do dia), parte por parte. */
const partsDay: Rule = {
  id: 'busy-day',
  run: (ctx) => {
    const byDay = new Map<string, Activity[]>()
    for (const a of ctx.withDistance) { const k = dayKey(a.startDate); if (k) byDay.set(k, [...(byDay.get(k) ?? []), a]) }
    const days = [...byDay.entries()]
      .map(([day, list]) => ({ day, list: [...list].sort((x, y) => (x.startDate < y.startDate ? -1 : x.startDate > y.startDate ? 1 : x.id < y.id ? -1 : 1)), meters: list.reduce((s, a) => s + a.distanceMeters!, 0) }))
      .filter((x) => x.list.length >= 3 && x.list.length <= 6)
    if (!days.length) return `nenhum dia com 3 a 6 ${rec(ctx)}`
    const best = days.sort((x, y) => y.list.length - x.list.length || y.meters - x.meters || (x.day < y.day ? -1 : 1))[0]!
    if (!hasRealTimes(best.list)) return 'o arquivo não traz o horário de início dessas atividades'
    const wd = weekdayIndex(best.day)!
    const n = best.list.length
    const name = weekdayName(wd)!
    const art = wd >= 5 ? 'Um' : 'Uma'
    const times = best.list.map((a) => fmtMin(startMinute(a)!))
    const kms = best.list.map((a) => formatKmValue(a.distanceMeters!, 1))
    const parts = best.list.map((a, i) => `às ${times[i]} (${kms[i]} km)`)
    const listText = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0]!
    return make(ctx, {
      id: 'busy-day', role: 'descoberta', family: 'busy-day', title: `${art} ${name} em ${COUNT_WORD[n] ?? n} partes`,
      headline: { value: formatKmValue(best.meters, 1), unit: 'km no dia' }, rawValue: best.meters, visual: 'parts', score: 80 + Math.min(n, 4),
      explanation: `Em ${formatDayMonth(best.day)}, o arquivo tem ${n} ${rec(ctx, n)}: ${listText}. Somadas, ${formatKmValue(best.meters, 1)} km no dia.`,
      cardText: `Em ${formatDayMonth(best.day)}: ${n} ${rec(ctx, n)}, ${formatKmValue(best.meters, 1)} km somados.`,
      metric: 'Dia com mais gravações (3 a 6) com distância; empate: maior distância somada, depois a data mais antiga',
      used: best.list.length, excluded: 0, cols: [COL.date, COL.distance],
      limits: ['O relógio pode gravar um mesmo treino em partes (aquecimento, parte principal, desaquecimento): o arquivo não diz se foram saídas separadas.', 'Horário do relógio do aparelho, sem conversão de fuso.'],
      subjectActivityIds: best.list.map((a) => a.id),
      chart: { kind: 'parts', rows: best.list.map((a, i) => ({ time: times[i]!, km: kms[i]!, meters: a.distanceMeters! })), total: `${formatKmValue(best.meters, 1)} km` },
    })
  },
}

/** Como o ano começou e como está (ou terminou): a primeira e a última corrida do período, numa linha do ano. */
const bookends: Rule = {
  id: 'year-bookends',
  run: (ctx) => {
    if (ctx.withDistance.length < 5) return `só ${ctx.withDistance.length} ${rec(ctx, ctx.withDistance.length)} com distância (mínimo 5)`
    const covFrom = (ctx.range.firstDate ?? ctx.acts[0]!.startDate).slice(0, 10)
    if (covFrom > `${ctx.year}-01-07`) return 'o arquivo começa depois de 7 de janeiro: a primeira corrida do ano pode estar fora dos dados'
    const sorted = [...ctx.withDistance].sort((x, y) => (x.startDate < y.startDate ? -1 : x.startDate > y.startDate ? 1 : x.id < y.id ? -1 : 1))
    if (!hasRealTimes(sorted)) return 'o arquivo não traz o horário de início das atividades'
    const first = sorted[0]!, last = sorted.at(-1)!
    const [d1, d2] = [dayKey(first.startDate)!, dayKey(last.startDate)!]
    if (d1 === d2) return 'a primeira e a última atividade são do mesmo dia'
    const yStart = `${ctx.year}-01-01`
    const frac = (d: string) => (daysBetween(yStart, d) ?? 0) / (ctx.year % 4 === 0 && (ctx.year % 100 !== 0 || ctx.year % 400 === 0) ? 365 : 364)
    const kmText = (a: Activity) => formatKmValue(a.distanceMeters!, a.distanceMeters! < 100_000 ? 1 : 0)
    const gap = daysBetween(d1, d2)!
    const ongoing = ctx.partialYear || d2 < `${ctx.year}-12-24`
    const lastWord = ongoing ? 'A última registrada' : 'A última do ano'
    const hm = (a: Activity) => fmtMin(startMinute(a)!)
    const mk = (word: string, a: Activity, d: string) => `${word} foi em ${formatDayMonth(d)}, às ${hm(a)}, com ${kmText(a)} km`
    return make(ctx, {
      id: 'year-bookends', role: 'descoberta', family: 'bookends', title: `O ano começou com ${kmText(first)} km`,
      headline: { value: kmText(first), unit: 'km na primeira corrida' }, rawValue: first.distanceMeters!, visual: 'bookends', score: 79,
      explanation: `${mk('A primeira corrida do ano', first, d1)}. ${mk(lastWord, last, d2)}. São ${formatInteger(gap)} dias entre as duas.`,
      cardText: `${cap(formatDayMonth(d1))} e ${formatDayMonth(d2)}: a primeira e a última corrida registradas, ${formatInteger(gap)} dias entre elas.`,
      metric: 'Atividade com distância de menor e de maior data/hora de início no recorte',
      used: sorted.length, excluded: ctx.acts.length - sorted.length, cols: [COL.date, COL.distance],
      limits: ['"Primeira" e "última" valem para o que está no arquivo; o arquivo começa em ' + formatDayMonth(covFrom) + '.', ongoing ? 'O período termina na última atividade do arquivo, não necessariamente no fim do ano.' : 'Considera todas as atividades do recorte, inclusive as mais curtas.'],
      subjectActivityIds: [first.id, last.id],
      chart: {
        kind: 'bookends', gapText: `${formatInteger(gap)} dias entre as duas`,
        markers: [
          { label: 'PRIMEIRA', big: `${kmText(first)} km`, detail: `${formatDayMonth(d1)} · ${hm(first)}`, pos: frac(d1) },
          { label: ongoing ? 'ÚLTIMA ATÉ AGORA' : 'ÚLTIMA DO ANO', big: `${kmText(last)} km`, detail: `${formatDayMonth(d2)} · ${hm(last)}`, pos: frac(d2) },
        ],
        ticks: [0, 3, 6, 9].map((m) => ({ pos: frac(`${ctx.year}-${String(m + 1).padStart(2, '0')}-01`), label: monthName(m + 1)!.slice(0, 3).toLowerCase() })),
      },
    })
  },
}

/** Feriados nacionais de data fixa em que houve corrida. Móveis (Carnaval, Sexta-feira Santa, Corpus Christi) e estaduais ficam de fora. */
const NATIONAL_HOLIDAYS: { md: string; name: string; from?: number }[] = [
  { md: '01-01', name: 'Confraternização Universal' }, { md: '04-21', name: 'Tiradentes' }, { md: '05-01', name: 'Dia do Trabalho' },
  { md: '09-07', name: 'Independência' }, { md: '10-12', name: 'Nossa Senhora Aparecida' }, { md: '11-02', name: 'Finados' },
  { md: '11-15', name: 'Proclamação da República' }, { md: '11-20', name: 'Consciência Negra', from: 2024 }, { md: '12-25', name: 'Natal' },
]
const holidaysRule: Rule = {
  id: 'holidays',
  run: (ctx) => {
    const perDay = new Map<string, number>()
    for (const a of ctx.withDistance) { const k = dayKey(a.startDate); if (k) perDay.set(k, (perDay.get(k) ?? 0) + a.distanceMeters!) }
    const hits = NATIONAL_HOLIDAYS.filter((h) => !h.from || ctx.year >= h.from)
      .map((h) => ({ h, day: `${ctx.year}-${h.md}`, meters: perDay.get(`${ctx.year}-${h.md}`) ?? 0 })).filter((x) => x.meters > 0)
    if (hits.length < 2) return `só ${hits.length} feriado nacional de data fixa com atividade (mínimo 2)`
    const shown = [...hits].sort((x, y) => y.meters - x.meters).slice(0, 6).sort((x, y) => (x.day < y.day ? -1 : 1))
    const total = hits.reduce((s, x) => s + x.meters, 0)
    const names = shown.map((x) => x.h.name)
    const nameList = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0]!
    const truncated = hits.length > shown.length
    return make(ctx, {
      id: 'holidays', role: 'consistencia', family: 'holidays', title: 'Feriado também é dia de correr',
      headline: { value: formatInteger(hits.length), unit: 'feriados com corrida' }, rawValue: hits.length, visual: 'holidays', score: 70 + Math.min(hits.length, 4) * 2,
      explanation: `Você correu em ${hits.length} feriados nacionais de data fixa: ${nameList}${truncated ? ' (os 6 de maior distância)' : ''}. Somados, ${formatKmValue(total, 1)} km.`,
      cardText: `${hits.length} feriados nacionais com corrida, ${formatKmValue(total, 1)} km somados.`,
      metric: 'Distância somada no dia de cada feriado nacional de data fixa (Confraternização Universal, Tiradentes, Dia do Trabalho, Independência, Nossa Senhora Aparecida, Finados, Proclamação da República, Consciência Negra desde 2024 e Natal)',
      used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.date, COL.distance],
      limits: ['Só feriados nacionais de data fixa; Carnaval, Sexta-feira Santa, Corpus Christi e feriados estaduais ou municipais não entram.', 'Mostra o que o arquivo registra, sem dizer se o dia foi folga.'],
      chart: { kind: 'holidays', rows: shown.map((x) => ({ name: x.h.name, date: formatDayMonth(x.day), km: `${formatKmValue(x.meters, x.meters < 100_000 ? 1 : 0)} km` })), note: truncated ? `Mostrando os 6 de maior distância, de ${hits.length}.` : undefined },
    })
  },
}

/**
 * Marco de 2.000 km ou mais: uma casa por km acumulado. Cada casa pertence ao mês da gravação que completou aquele quilômetro,
 * então a soma dos meses é exatamente o marco. Abaixo de 2.000 km vale a regra `milestone` (linha de acumulado).
 */
const kmGridRule: Rule = {
  id: 'km-grid',
  run: (ctx) => {
    const top = milestoneCrossings(ctx.acts).at(-1)
    if (!top || top.thresholdMeters < 2_000_000) return 'distância acumulada abaixo de 2.000 km'
    if (top.thresholdMeters > 4_000_000) return 'acima de 4.000 km as casas ficariam pequenas demais'
    const cells = top.thresholdMeters / 1000
    const sorted = [...ctx.withDistance].sort((x, y) => (x.startDate < y.startDate ? -1 : x.startDate > y.startDate ? 1 : x.id < y.id ? -1 : 1))
    const perMonth = new Map<string, number>()
    let acc = 0, done = 0, n = 0
    let closing: Activity | undefined
    for (const a of sorted) {
      n++
      acc += a.distanceMeters!
      const upto = Math.min(Math.floor(acc / 1000), cells)
      if (upto > done) { const k = dayKey(a.startDate)!.slice(0, 7); perMonth.set(k, (perMonth.get(k) ?? 0) + upto - done); done = upto }
      if (done >= cells) { closing = a; break }
    }
    if (!closing) return 'não foi possível localizar a gravação que fechou o marco'
    const months = [...perMonth].map(([k, v]) => ({ label: MONTH_LABELS[Number(k.slice(5, 7)) - 1]!, km: v }))
    const day = dayKey(closing.startDate)!
    const label = `${formatInteger(cells)}º km: ${formatDayMonth(day)}, ${rec(ctx, 1)} de ${km(closing.distanceMeters!)} km`
    return make(ctx, {
      id: 'km-grid', role: 'destaque', family: 'milestone', title: 'Cada quilômetro, uma casa',
      headline: { value: formatInteger(cells), unit: 'km acumulados' }, rawValue: top.thresholdMeters, visual: 'km-grid', score: 92,
      explanation: `A soma das atividades do arquivo passou de ${formatInteger(cells)} km em ${formatDayMonth(day)}, na ${n}ª ${rec(ctx, 1)} do período, que teve ${km(closing.distanceMeters!)} km. Cada casa do desenho é 1 km completado, na ordem em que aconteceu.`,
      cardText: `A ${n}ª ${rec(ctx, 1)} do período levou a soma acima de ${formatInteger(cells)} km.`,
      metric: 'Distância acumulada no período, em ordem cronológica; cada quilômetro completo é atribuído ao mês da gravação que o completou',
      used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      subjectActivityIds: [closing.id],
      limits: ['A data é a da gravação que ultrapassou o marco, não necessariamente a de um treino marcante.', 'O marco soma só as atividades do recorte escolhido (modalidades e esteira, conforme os filtros).'],
      chart: { kind: 'kmgrid', cells, months, last: label },
    })
  },
}

/** Passos estimados: cadência média (passos por minuto) × tempo cronometrado de cada atividade com os dois dados. */
const stepsRule: Rule = {
  id: 'steps-estimate',
  run: (ctx) => {
    if (mixedSports(ctx)) return MIXED_SPORTS
    const have = ctx.acts.filter((a) => isPositiveFinite(a.averageCadenceSpm) && isPositiveFinite(a.timerTimeSeconds))
    if (have.length < 20) return `só ${have.length} ${rec(ctx, have.length)} com cadência e tempo (mínimo 20)`
    const missing = ctx.acts.length - have.length
    const conf = confidenceFor(have.length, missing)
    if (!conf) return 'mais da metade das atividades não traz a cadência'
    const steps = have.reduce((s, a) => s + (a.averageCadenceSpm! * a.timerTimeSeconds!) / 60, 0)
    const headline = steps >= 1_000_000 ? { value: (steps / 1_000_000).toFixed(2).replace('.', ','), unit: 'milhão de passos, estimados' } : { value: formatInteger(Math.round(steps)), unit: 'passos, estimados' }
    const avg = have.reduce((s, a) => s + a.averageCadenceSpm!, 0) / have.length
    return make(ctx, {
      id: 'steps-estimate', role: 'escala', family: 'steps', title: 'Cada passo conta',
      headline, rawValue: Math.round(steps), visual: 'big-number', score: 76,
      explanation: `Estimativa: cadência média de cada ${rec(ctx, 1)} (média geral de ${Math.round(avg)} passos por minuto) vezes o tempo cronometrado, somadas: cerca de ${formatInteger(Math.round(steps))} passos. Não é a contagem do relógio.`,
      cardText: `Estimativa: cadência média × tempo cronometrado de ${formatInteger(have.length)} ${rec(ctx, have.length)}. Não é a contagem do relógio.`,
      metric: 'Soma, por atividade, de cadência média (passos por minuto) × tempo cronometrado (minutos)', timeBasis: 'timer',
      used: have.length, excluded: missing, cols: ['Cadência de corrida média', COL.timer],
      limits: ['É uma estimativa: usa a cadência média de cada atividade, não a contagem real de passos.', 'O tempo cronometrado exclui pausas; a cadência dentro da atividade pode variar.', 'Passos não são tratados como saúde ou desempenho.'],
    })
  },
}

/** Em quantos dias de corrida houve mais de uma gravação. */
const splitDays: Rule = {
  id: 'split-days',
  run: (ctx) => {
    const per = new Map<string, number>()
    for (const a of ctx.withDistance) { const k = dayKey(a.startDate); if (k) per.set(k, (per.get(k) ?? 0) + 1) }
    const days = [...per.values()]
    if (days.length < 30) return `só ${days.length} dias com atividade (mínimo 30)`
    const multi = days.filter((n) => n >= 2).length
    const share = multi / days.length
    if (share < 0.2) return 'menos de 20% dos dias tiveram mais de uma gravação'
    const tenth = Math.round(share * 10)
    const one = days.filter((n) => n === 1).length, two = days.filter((n) => n === 2).length, three = days.filter((n) => n >= 3).length
    const rows = [{ label: '1 gravação', days: one, multi: false }, { label: '2 gravações', days: two, multi: true }, { label: '3 ou mais', days: three, multi: true }].filter((x) => x.days > 0)
    return make(ctx, {
      id: 'split-days', role: 'consistencia', family: 'split-days', title: `Em ${tenth} de cada 10 dias, mais de uma gravação`,
      headline: { value: `${Math.round(share * 100)}%`, unit: 'dos dias com mais de uma gravação' }, rawValue: share, visual: 'splitdays', score: 64 + Math.min(Math.round(share * 20), 12),
      explanation: `Em ${formatInteger(multi)} dos ${formatInteger(days.length)} dias com atividade (${Math.round(share * 100)}%), o arquivo tem mais de uma ${rec(ctx, 1)}: ${formatInteger(one)} dias com 1, ${formatInteger(two)} com 2 e ${formatInteger(three)} com 3 ou mais.`,
      cardText: `${formatInteger(multi)} de ${formatInteger(days.length)} dias com atividade tiveram mais de uma ${rec(ctx, 1)}.`,
      metric: 'Dias locais com atividade com distância, por quantidade de gravações no dia',
      used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.date, COL.distance],
      limits: ['O relógio pode gravar um mesmo treino em partes (aquecimento, parte principal, desaquecimento); mais de uma gravação no dia não significa mais de um treino.'],
      chart: { kind: 'splitdays', rows, total: days.length },
    })
  },
}

/** Um ponto por corrida (distância × ritmo médio) e a relação observada entre as duas medidas. */
const scatterRule: Rule = {
  id: 'distance-pace-scatter',
  run: (ctx) => {
    if (mixedSports(ctx)) return MIXED_SPORTS
    const pts = ctx.withDistance.filter((a) => a.distanceMeters! >= 1000 && paceOf(a) !== undefined)
      .sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.id < b.id ? -1 : 1))
    if (pts.length < 30) return `só ${pts.length} ${rec(ctx, pts.length)} de 1 km ou mais com ritmo (mínimo 30)`
    const xs = pts.map((a) => a.distanceMeters! / 1000), ys = pts.map((a) => paceOf(a)!)
    const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
    const [mx, my] = [mean(xs), mean(ys)]
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), syy = ys.reduce((s, y) => s + (y - my) ** 2, 0)
    if (sxx === 0 || syy === 0) return 'distância ou ritmo sem variação: não há o que relacionar'
    const rr = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / Math.sqrt(sxx * syy)
    const rText = `${rr < 0 ? '−' : ''}${Math.abs(rr).toFixed(2).replace('.', ',')}`
    const fastestIdx = ys.reduce((best, y, i) => (xs[i]! >= 2 && (best < 0 || y < ys[best]!) ? i : best), -1)
    const longestIdx = xs.reduce((best, x, i) => (x > xs[best]! ? i : best), 0)
    const highlights = [
      ...(fastestIdx >= 0 ? [{ index: fastestIdx, label: `mais rápida: ${formatPace(Math.round(ys[fastestIdx]!))} em ${formatKmValue(pts[fastestIdx]!.distanceMeters!)} km` }] : []),
      ...(longestIdx !== fastestIdx ? [{ index: longestIdx, label: `mais longa: ${formatKmValue(pts[longestIdx]!.distanceMeters!)} km a ${formatPace(Math.round(ys[longestIdx]!))}` }] : []),
    ]
    const strong = Math.abs(rr) >= 0.3
    const statement = !strong
      ? `Distância e ritmo não mostraram relação clara neste período (correlação ${rText})`
      : rr < 0 ? `As ${noun(ctx)} mais longas tenderam a ser mais rápidas (correlação ${rText})` : `As ${noun(ctx)} mais longas tenderam a ser mais lentas (correlação ${rText})`
    return make(ctx, {
      id: 'distance-pace-scatter', role: 'ritmo', family: 'pace-shape', title: ctx.scopeName === 'Corrida' ? 'Corrida a corrida' : `${cap(noun(ctx, 1))} a ${noun(ctx, 1)}`,
      headline: { value: formatInteger(pts.length), unit: `${rec(ctx, pts.length)}, um ponto cada` }, rawValue: pts.length, visual: 'scatter',
      score: 44 + clamp(Math.abs(rr) * 30, 0, 18),
      explanation: `${statement}. Cada ponto é uma ${rec(ctx, 1)}: ${formatInteger(pts.length)} no total.`,
      cardText: `${statement}.`,
      metric: 'Distância e ritmo médio (informado pelo Garmin) de cada atividade de 1 km ou mais; correlação linear simples entre as duas medidas',
      used: pts.length, excluded: ctx.acts.length - ctx.withDistance.filter((x) => paceOf(x) !== undefined).length, cols: [COL.distance, COL.pace],
      limits: [
        'Correlação linear simples (de −1 a 1): descreve o que aconteceu neste período e não explica o porquê.',
        'O arquivo não diz o tipo de treino (leve, tiro, longão), então não há como saber o motivo da relação.',
        'Ritmo médio informado pelo Garmin em cada atividade de 1 km ou mais.',
      ],
      // Sem subjectActivityIds de propósito: os realces são só legenda de uma nuvem de pontos, e não devem tirar a cena do roteiro quando a mesma gravação já é destaque de outra.
      chart: { kind: 'scatter', points: pts.map((a, i) => ({ km: xs[i]!, pace: ys[i]! })), highlights },
    })
  },
}

/** Só existe quando o recorte tem 2 ou mais modalidades de verdade (pelo menos 3 dias em cada uma das duas primeiras). */
const mainSport: Rule = {
  id: 'main-sport',
  run: (ctx) => {
    const byType = new Map<string, { days: Set<string>; seconds: number }>()
    for (const a of ctx.acts) {
      if (a.normalizedType === 'unknown') continue
      const e = byType.get(a.normalizedType) ?? { days: new Set<string>(), seconds: 0 }
      e.days.add(dayKey(a.startDate)!)
      if (isPositiveFinite(a.timerTimeSeconds)) e.seconds += a.timerTimeSeconds
      byType.set(a.normalizedType, e)
    }
    const list = [...byType].map(([type, e]) => ({ type: type as keyof typeof ACTIVITY_TYPE_LABELS, days: e.days.size, seconds: e.seconds }))
      .sort((a, b) => b.days - a.days || b.seconds - a.seconds || a.type.localeCompare(b.type))
    if (list.length < 2) return 'o recorte tem uma só modalidade'
    if (list[0]!.days < 3 || list[1]!.days < 3) return 'menos de 3 dias com atividade em uma das duas modalidades principais'
    const main = list[0]!
    const shown = list.slice(0, 4)
    const share = main.days / ctx.summary.activeDays
    return make(ctx, {
      id: 'main-sport', role: 'descoberta', family: 'modality', title: 'Seu esporte principal',
      headline: { value: ACTIVITY_TYPE_LABELS[main.type], unit: 'é a modalidade com mais dias ativos' }, rawValue: main.days, visual: 'hour-profile',
      score: clamp(58 + (1 - share) * 20, 58, 78),
      explanation: `${ACTIVITY_TYPE_LABELS[main.type]} apareceu em ${formatInteger(main.days)} dos ${formatInteger(ctx.summary.activeDays)} dias com atividade (${pct(share)}).`,
      metric: 'Dias locais distintos com atividade, por modalidade do arquivo',
      used: ctx.acts.length, excluded: 0, cols: [COL.type, COL.date],
      limits: [
        'Conta dias com atividade, não distância nem tempo: modalidades diferentes não se comparam por quilômetro.',
        'Um dia com mais de uma modalidade conta em cada uma; as barras não somam o total de dias ativos.',
        ...(list.length > shown.length ? [`Mostradas as 4 modalidades com mais dias; há outras ${list.length - shown.length}.`] : []),
      ],
      chart: { kind: 'daypart', labels: shown.map((x) => ACTIVITY_TYPE_LABELS[x.type]), counts: shown.map((x) => x.days), highlight: 0 },
    })
  },
}

export const OPENING_RULE = opening
export const CLOSING_RULE = closing
export const CORE_RULES: Rule[] = [
  yearInNumbers, totalDistance, timeTotal, elevation, equivalence, consistency, monthlyRhythm, longestRun, biggestDayRule,
  biggestWeekRule, dayStreak, weekStreak, comeback, milestone, longRun,
  bestPace, avgPace, paceEvolutionRule, yearOverYear, mainSport,
  twinRuns, countRuler, longRunWeekday, dayPeriodPace, clockEdges, scatterRule,
  partsDay, bookends, holidaysRule, stepsRule, splitDays, kmGridRule,
]
export type { Activity }
