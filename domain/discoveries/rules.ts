import type { Activity } from '../activities/types'
import { ACTIVITY_TYPE_LABELS, isRunningType } from '../activities/labels'
import { isPositiveFinite } from '../activities/validation'
import {
  DAY_PART_LABEL, DISTANCE_BUCKETS, aggregatePace, biggestDay, biggestWeek, busiestMonth, compareYearOverYear, filterActivities, summarize,
  EVEREST_METERS, MARATHON_METERS, daysAndHours, elevationSummary, equivalences, fastestAveragePace, firstLongRun, longestActivity, longestDayStreak,
  longestGap, longestWeekStreak, milestoneCrossings, monthlySeries, paceEvolution, startTimeProfile,
  sessionKey, weekdayProfile,
} from '../statistics'
import { addDays, dayKey, daysBetween, formatDayMonth, formatDayMonthShort, monthName, weekdayName, weekStartKey } from '../../utils/dates'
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

const weekdayHabit: Rule = {
  id: 'weekday-habit',
  run: (ctx) => {
    const p = weekdayProfile(ctx.acts)
    if (!p || p.total < 20) return 'menos de 20 atividades'
    if (p.ratioToUniform < 1.3) return `nenhum dia se destaca (líder com ${p.ratioToUniform.toFixed(2).replace('.', ',')}× a média; mínimo 1,3×)`
    const second = [...p.counts].sort((a, b) => b - a)[1]!
    if (p.counts[p.leader]! < second * 1.15) return 'empate entre dias da semana: o líder não passa o segundo colocado em 15%'
    const name = weekdayName(p.leader)!
    return make(ctx, {
      id: 'weekday-habit', role: 'descoberta', family: 'habit-weekday', title: `${cap(name)} é o seu dia`,
      headline: { value: formatInteger(p.counts[p.leader]!), unit: `de ${formatInteger(p.total)} atividades` }, rawValue: p.counts[p.leader]!, visual: 'week-profile',
      score: clamp(55 + (p.ratioToUniform - 1.3) * 40, 0, 85),
      explanation: `${pct(p.leaderShare)} das atividades foram ${onWeekday(p.leader)}.`,
      metric: 'Atividades por dia da semana local', used: p.total, excluded: 0, cols: [COL.date],
      limits: ['Descreve o hábito observado nos dados; não indica preferência.'],
      chart: { kind: 'week', labels: WEEKDAY_LABELS, counts: p.counts, highlight: p.leader },
    })
  },
}

const timeOfDay: Rule = {
  id: 'time-of-day',
  run: (ctx) => {
    const p = startTimeProfile(ctx.acts)
    if (!p || p.total < 20) return 'menos de 20 atividades'
    if (p.leaderShare < 0.5) return `nenhuma faixa de horário reúne metade das atividades (líder com ${pct(p.leaderShare)})`
    return make(ctx, {
      id: 'time-of-day', role: 'descoberta', family: 'habit-daytime', title: 'Seu horário',
      headline: { value: pct(p.leaderShare), unit: 'das atividades' }, rawValue: p.leaderShare, visual: 'hour-profile',
      score: clamp(55 + (p.leaderShare - 0.5) * 60, 0, 85),
      explanation: `${pct(p.leaderShare)} das atividades começaram ${DAY_PART_LABEL[p.leader]}.`,
      metric: 'Faixa do horário de início (relógio local)', used: p.total, excluded: 0, cols: [COL.date],
      limits: ['Horário do relógio do aparelho, sem conversão de fuso.'],
      chart: { kind: 'daypart', labels: ['madrugada', 'manhã', 'tarde', 'noite'], counts: [p.counts.madrugada, p.counts.manha, p.counts.tarde, p.counts.noite], highlight: ['madrugada', 'manha', 'tarde', 'noite'].indexOf(p.leader) },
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

/** Faixas fixas de distância por corrida (km): menos de 5, de 5 a menos de 10, de 10 a menos de 15, de 15 a menos de 21, 21 ou mais. */
const BAND_EDGES = [5, 10, 15, 21]
const BAND_LABELS = ['< 5', '5–10', '10–15', '15–21', '21+']
const BAND_TEXT = ['menos de 5', '5 a 10', '10 a 15', '15 a 21', '21 ou mais']

const distanceBands: Rule = {
  id: 'distance-bands',
  run: (ctx) => {
    // Faixas de quilômetros só fazem sentido numa modalidade: 35 km de bicicleta e 10 km de corrida não se comparam.
    if (ctx.acts.some((a) => !isRunningType(a.normalizedType))) return 'o recorte mistura modalidades: distâncias de esportes diferentes não se comparam'
    // Uma corrida por dia local (as partes do mesmo dia somam), igual à contagem do restante do app.
    const perSession = new Map<string, number>()
    for (const a of ctx.withDistance) perSession.set(sessionKey(a), (perSession.get(sessionKey(a)) ?? 0) + a.distanceMeters!)
    const sessions = [...perSession.values()]
    if (sessions.length < 10) return `só ${sessions.length} ${sessions.length === 1 ? 'corrida' : 'corridas'} com distância (mínimo 10)`
    const counts = BAND_LABELS.map(() => 0)
    for (const m of sessions) {
      const km = m / 1000
      const i = BAND_EDGES.findIndex((e) => km < e)
      counts[i === -1 ? BAND_EDGES.length : i]!++
    }
    if (counts.filter((c) => c > 0).length < 2) return 'todas as corridas caem numa só faixa de distância'
    const max = Math.max(...counts)
    const share = max / sessions.length
    if (share > 0.85) return 'mais de 85% das corridas numa só faixa: não há variedade para contar'
    const top = counts.indexOf(max)
    const noun = countNoun(ctx, 2)
    return make(ctx, {
      id: 'distance-bands', role: 'descoberta', family: 'distance-mix', title: `Suas ${noun} por distância`,
      headline: { value: BAND_LABELS[top]!, unit: 'km é a faixa mais comum' }, rawValue: max, visual: 'unit-stacks',
      score: clamp(45 + 30 * (1 - share), 45, 75),
      explanation: `A faixa de ${BAND_TEXT[top]} km foi a mais comum: ${formatInteger(max)} de ${formatInteger(sessions.length)} ${noun} (${pct(share)}).`,
      cardText: `Faixa mais comum: ${BAND_TEXT[top]} km, com ${formatInteger(max)} ${noun}.`,
      metric: 'Distância somada por corrida (as do mesmo dia valem uma), agrupada em faixas fixas de quilômetros',
      used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: [
        'Faixas: menos de 5 km, de 5 a menos de 10, de 10 a menos de 15, de 15 a menos de 21 e 21 km ou mais.',
        ...(ctx.scopeName === 'Corrida' ? ['Corridas feitas em partes no mesmo dia contam como uma, com a distância somada.'] : []),
      ],
      chart: { kind: 'unit-stacks', bands: BAND_LABELS.map((label, i) => ({ label, count: counts[i]! })), highlight: top, unitName: noun },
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
  biggestWeekRule, dayStreak, weekStreak, weekdayHabit, timeOfDay, comeback, milestone, longRun,
  bestPace, avgPace, paceEvolutionRule, yearOverYear, distanceBands, mainSport,
]
export type { Activity }
