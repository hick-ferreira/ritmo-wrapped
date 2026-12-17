import type { Activity } from '../activities/types'
import { isPositiveFinite } from '../activities/validation'
import {
  DAY_PART_LABEL, DISTANCE_BUCKETS, aggregatePace, biggestDay, biggestWeek, busiestMonth, compareYearOverYear,
  elevationSummary, equivalences, fastestAveragePace, firstLongRun, longestActivity, longestDayStreak,
  longestGap, longestWeekStreak, milestoneCrossings, monthlySeries, paceEvolution, startTimeProfile,
  weekdayProfile,
} from '../statistics'
import { addDays, dayKey, daysBetween, formatDayMonth, monthName, weekdayName, weekStartKey } from '../../utils/dates'
import { formatHours, formatInteger, formatKm, formatKmValue, formatPace, formatPercentChange } from '../../utils/formatters'
import { COL, baseLimitations, confidenceFor, type Ctx, type Rule, type RuleResult } from './context'
import type { Discovery } from './types'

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
    evidence: { metric, timeBasis, period: period ?? ctx.period, activitiesUsed: used, activitiesExcluded: excluded, sourceColumns: cols },
    limitations: [...(limits ?? []), ...baseLimitations(ctx)],
  }
}

const total = (ctx: Ctx) => ctx.summary.distanceMeters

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
      explanation: `Soma da distância de ${formatInteger(t.counted)} atividades em ${formatInteger(ctx.summary.activeDays)} dias.`,
      metric: 'Soma das distâncias das atividades elegíveis', used: t.counted, excluded: t.missing, cols: [COL.distance, COL.type, COL.date],
      limits: [`Escopo: ${ctx.scopeName}.`],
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
      id: 'time-total', role: 'escala', family: 'time', title: 'Horas em movimento',
      headline: { value: formatHours(t.value).replace(' h', ''), unit: 'h' }, rawValue: t.value, visual: 'big-number', score: 45,
      explanation: `Tempo cronometrado somado de ${formatInteger(t.counted)} atividades.`,
      metric: 'Soma do tempo cronometrado ("Tempo" do Garmin)', timeBasis: 'timer', used: t.counted, excluded: t.missing, cols: [COL.timer],
      limits: ['Tempo cronometrado: não é o tempo decorrido nem o tempo em movimento.'],
    })
  },
}

const elevation: Rule = {
  id: 'elevation-total',
  run: (ctx) => {
    const e = elevationSummary(ctx.acts)
    if (e.meters === undefined) return 'sem dado de subida'
    if (e.coverage < 0.5) return `só ${pct(e.coverage)} das atividades ao ar livre têm subida (mínimo 50%)`
    return make(ctx, {
      id: 'elevation-total', role: 'escala', family: 'elevation', title: 'Para cima',
      headline: { value: formatInteger(e.meters), unit: 'm de subida' }, rawValue: e.meters, visual: 'big-number', score: 45,
      explanation: `Soma da subida total de ${formatInteger(e.counted)} atividades ao ar livre.`,
      metric: 'Soma de "Subida total" (esteira excluída)', used: e.counted, excluded: e.eligible - e.counted, cols: [COL.elevation],
      limits: ['Altitude vem do relógio e pode variar de aparelho para aparelho.'],
    })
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

const consistency: Rule = {
  id: 'consistency',
  run: (ctx) => {
    const days = ctx.summary.activeDays
    if (days < 5) return 'menos de 5 dias com atividade'
    if (ctx.periodDays < 14) return 'período com menos de 14 dias'
    const share = days / ctx.periodDays
    return make(ctx, {
      id: 'consistency', role: 'consistencia', family: 'frequency', title: 'Presença no calendário',
      headline: { value: formatInteger(days), unit: 'dias com corrida' }, rawValue: days, visual: 'calendar-grid',
      score: clamp(55 + share * 40, 0, 90),
      explanation: `Você tem atividade registrada em ${formatInteger(days)} dos ${formatInteger(ctx.periodDays)} dias do período (${pct(share)}), somando ${formatInteger(ctx.acts.length)} atividades.`,
      metric: 'Dias locais distintos com atividade ÷ dias do período coberto', used: ctx.acts.length, excluded: 0, cols: [COL.date],
      limits: ['Dias sem registro podem incluir treinos não exportados.'],
      chart: { kind: 'calendar', from: ctx.period.from, to: ctx.period.to, activeDays: [...new Set(ctx.acts.map((a) => dayKey(a.startDate)!))].sort() },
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
    const avg = withData.reduce((s, m) => s + m.distanceMeters!, 0) / withData.length
    const contrast = best.distanceMeters! / avg
    const name = monthName(best.month)!
    return make(ctx, {
      id: 'monthly-rhythm', role: 'ritmo', family: 'calendar', title: `${cap(name)} foi o seu mês`,
      headline: { value: km(best.distanceMeters!), unit: 'km' }, rawValue: best.distanceMeters!, visual: 'monthly-bars',
      score: contrast < 1.1 ? 50 : clamp(65 + (contrast - 1) * 40, 0, 90),
      explanation: `${cap(name)} teve o maior volume do período: ${formatKm(best.distanceMeters!, 1)}. A média dos ${withData.length} meses com dados foi ${formatKm(avg, 1)}.`,
      metric: 'Distância somada por mês local', used: ctx.withDistance.length, excluded: ctx.acts.length - ctx.withDistance.length, cols: [COL.distance, COL.date],
      limits: ['Meses fora do período do arquivo aparecem como "sem dados", não como zero.'],
      chart: { kind: 'months', highlight: best.month, months: series.map((m) => ({ month: m.month, label: MONTH_LABELS[m.month - 1]!, meters: m.distanceMeters, status: m.status })) },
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
    if (!w || w.activityCount < 2) return 'sem semana com 2 ou mais atividades com distância'
    return make(ctx, {
      id: 'biggest-week', role: 'destaque', family: 'peak-distance', title: 'A semana mais forte',
      headline: { value: km(w.distanceMeters), unit: 'km na semana' }, rawValue: w.distanceMeters, visual: 'big-number', score: 55,
      explanation: `Na semana que começou em ${formatDayMonth(w.weekStart)}, ${formatKm(w.distanceMeters, 1)} em ${formatInteger(w.activityCount)} atividades.`,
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
    const a = fastestAveragePace(pool, 5000)
    if (!a) return 'nenhuma atividade ao ar livre de 5 km ou mais com ritmo médio válido'
    return make(ctx, {
      id: 'best-pace', role: 'destaque', family: 'peak-pace', title: 'Seu ritmo mais rápido',
      headline: { value: formatPace(a.averagePaceSecondsPerKm).replace('/km', ''), unit: '/km' }, rawValue: a.averagePaceSecondsPerKm!, visual: 'big-number', score: 68,
      explanation: `Em ${formatDayMonth(dayKey(a.startDate)!)}, ritmo médio de ${formatPace(a.averagePaceSecondsPerKm)} em ${formatKm(a.distanceMeters!, 2)}. É o melhor resultado encontrado nos dados importados, entre atividades de 5 km ou mais.`,
      metric: 'Menor ritmo médio informado em atividades ≥ 5 km, sem esteira', used: pool.length, excluded: 0, cols: [COL.pace, COL.distance],
      limits: ['Não é um recorde pessoal: o arquivo é um resumo e não tem parciais por quilômetro.'],
      subjectActivityIds: [a.id],
    })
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
    return make(ctx, {
      id: 'year-over-year', role: 'ritmo', family: 'compare', title: `${ctx.year} contra ${c.previousYear}`,
      headline: { value: formatPercentChange(cur.value, prev.value) }, rawValue: c.distancePercent, visual: 'comparison-bars',
      score: abs < 2 ? 55 : abs >= 10 ? 85 : 78,
      explanation: `De ${formatDayMonth(wf)} a ${formatDayMonth(wt)}, ${formatKm(cur.value!, 0)} em ${ctx.year} contra ${formatKm(prev.value!, 0)} em ${c.previousYear} no mesmo intervalo.`,
      metric: 'Distância total em janelas de mesma duração (mesmo mês/dia nos dois anos)', used: cur.counted, excluded: cur.missing, cols: [COL.distance, COL.date],
      limits: [`Janela comparada: ${formatDayMonth(wf)} a ${formatDayMonth(wt)} nos dois anos.`, 'Compara volume; não diz nada sobre esforço, desempenho ou saúde.'],
      chart: { kind: 'compare', a: { label: String(c.previousYear), value: prev.value!, text: formatKm(prev.value!, 0) }, b: { label: String(ctx.year), value: cur.value!, text: formatKm(cur.value!, 0) } },
    })
  },
}

const closing: Rule = {
  id: 'closing',
  run: (ctx) => {
    const t = total(ctx)
    return make(ctx, {
      id: 'closing', role: 'encerramento', family: 'closing', title: 'Esse foi o meu ano correndo',
      headline: { value: String(ctx.year) }, rawValue: ctx.year, visual: 'big-number', score: 100,
      explanation: t.value !== undefined
        ? `${formatInteger(ctx.acts.length)} atividades, ${formatKm(t.value, 0)} e ${formatInteger(ctx.summary.activeDays)} dias com atividade.`
        : `${formatInteger(ctx.acts.length)} atividades em ${formatInteger(ctx.summary.activeDays)} dias.`,
      metric: 'Síntese do período (reaproveita totais já mostrados)', used: ctx.acts.length, excluded: 0, cols: [COL.date, COL.distance],
    })
  },
}

export const OPENING_RULE = opening
export const CLOSING_RULE = closing
export const CORE_RULES: Rule[] = [
  totalDistance, timeTotal, elevation, equivalence, consistency, monthlyRhythm, longestRun, biggestDayRule,
  biggestWeekRule, dayStreak, weekStreak, weekdayHabit, timeOfDay, comeback, milestone, longRun,
  bestPace, avgPace, paceEvolutionRule, yearOverYear,
]
export type { Activity }
