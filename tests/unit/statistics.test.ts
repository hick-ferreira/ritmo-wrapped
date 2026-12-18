/** Valores esperados calculados à mão (comentários mostram a conta). Dados 100% sintéticos. */
import { describe, it, expect } from 'vitest'
import type { Activity, NormalizedActivityType } from '../../domain/activities/types'
import {
  countSessions, filterActivities, summarize, longestActivity, aggregatePace, fastestAveragePace, biggestWeek,
  monthlySeries, busiestMonth, yearCoverage, percentChange, compareYearOverYear,
} from '../../domain/statistics'
import { weekStartKey } from '../../utils/dates'

let n = 0
const act = (o: {
  date: string; type?: NormalizedActivityType; km?: number; timer?: number; moving?: number
  elapsed?: number; pace?: number; indoor?: boolean
}): Activity => ({
  id: `s${++n}`, source: 'garmin-csv', normalizedType: o.type ?? 'run', startDate: o.date,
  distanceMeters: o.km === undefined ? undefined : o.km * 1000,
  timerTimeSeconds: o.timer, movingTimeSeconds: o.moving, elapsedTimeSeconds: o.elapsed,
  averagePaceSecondsPerKm: o.pace, indoor: o.indoor, availableMetrics: [], warnings: [], rawRowIndex: n,
})

const A1 = act({ date: '2025-01-05T07:00:00', km: 10, timer: 3000, moving: 2940, elapsed: 3100, pace: 300 })
const A2 = act({ date: '2025-01-05T18:00:00', km: 5, timer: 1500, moving: 1480, elapsed: 1500, pace: 296 })
const A3 = act({ date: '2025-01-12T07:00:00', km: 8, timer: 2640, pace: 330, indoor: true })
const A4 = act({ date: '2025-02-03T07:00:00', km: 20, timer: 6000, pace: 300 })
const A5 = act({ date: '2025-02-04T07:00:00', type: 'trail_run', km: 12, timer: 5400, pace: 450 })
const A6 = act({ date: '2025-02-10T07:00:00', type: 'walk', km: 4, timer: 2880 })
const A7 = act({ date: '2025-02-10T18:00:00', type: 'strength', timer: 2700 })
const A8 = act({ date: '2025-03-01T07:00:00', timer: 1800 }) // corrida SEM distância
const ALL = [A1, A2, A3, A4, A5, A6, A7, A8]
const RANGE = { firstDate: '2025-01-05T07:00:00', lastDate: '2025-03-01T07:00:00' }

describe('filtros', () => {
  it('corrida = run + trail_run; caminhada e força ficam de fora', () => {
    expect(filterActivities(ALL).map((a) => a.id)).toEqual([A1, A2, A3, A4, A5, A8].map((a) => a.id))
  })
  it('esteira pode ser excluída', () => {
    expect(filterActivities(ALL, { includeIndoor: false })).toHaveLength(5)
  })
  it('"all" é o total multiesportivo; lista de tipos é respeitada', () => {
    expect(filterActivities(ALL, { scope: 'all' })).toHaveLength(8)
    expect(filterActivities(ALL, { scope: ['walk'] })).toEqual([A6])
  })
  it('ano e janela por dia local (inclusiva)', () => {
    expect(filterActivities(ALL, { scope: 'all', year: 2024 })).toEqual([])
    expect(filterActivities(ALL, { scope: 'all', fromDay: '2025-01-12', toDay: '2025-02-03' }).map((a) => a.id)).toEqual([A3.id, A4.id])
  })
})

describe('resumo (corrida, esteira incluída)', () => {
  const s = summarize(filterActivities(ALL))
  it('contagens', () => {
    expect(s.activityCount).toBe(6)
    expect(s.indoorCount).toBe(1)
    expect(s.activeDays).toBe(5) // 05/01, 12/01, 03/02, 04/02, 01/03 (A1 e A2 no mesmo dia)
  })
  it('distância: 10+5+8+20+12 = 55 km; A8 sem distância não vira zero', () => {
    expect(s.distanceMeters).toEqual({ value: 55000, counted: 5, missing: 1 })
    expect(s.averageDistanceMeters).toBe(11000) // 55/5, não 55/6
  })
  it('tempos não são misturados', () => {
    expect(s.timerTimeSeconds.value).toBe(3000 + 1500 + 2640 + 6000 + 5400 + 1800) // 20340
    expect(s.movingTimeSeconds).toEqual({ value: 2940 + 1480, counted: 2, missing: 4 }) // 4420
    expect(s.elapsedTimeSeconds).toEqual({ value: 3100 + 1500, counted: 2, missing: 4 }) // 4600
  })
  it('sem esteira: 47 km em 5 atividades, 4 dias', () => {
    const w = summarize(filterActivities(ALL, { includeIndoor: false }))
    expect(w.distanceMeters.value).toBe(47000)
    expect(w.activityCount).toBe(5)
    expect(w.activeDays).toBe(4)
  })
  it('lista vazia: tudo indisponível, nunca zero', () => {
    const e = summarize([])
    expect(e.distanceMeters).toEqual({ value: undefined, counted: 0, missing: 0 })
    expect(e.averageDistanceMeters).toBeUndefined()
    expect(e.activeDays).toBe(0)
  })
  it('multiesportivo separa por modalidade', () => {
    const m = summarize(filterActivities(ALL, { scope: 'all' }))
    expect(m.byType.walk).toEqual({ count: 1, distanceMeters: 4000 })
    expect(m.byType.strength).toEqual({ count: 1 }) // sem distância → ausente
    expect(m.byType.run).toEqual({ count: 5, distanceMeters: 43000 }) // 5 atividades (A8 sem distância); 10+5+8+20
  })
})

describe('destaques', () => {
  const runs = filterActivities(ALL)
  it('maior atividade: 20 km', () => {
    expect(longestActivity(runs)).toBe(A4)
    expect(longestActivity([A7, A8])).toBeUndefined()
  })
  it('ritmo agregado = tempo total / distância total (não média de ritmos)', () => {
    // timer: 3000+1500+2640+6000+5400 = 18540 s sobre 55 km = 337,0909… s/km (A8 excluída: sem distância)
    const p = aggregatePace(runs, 'timer')
    expect(p.secondsPerKm).toBeCloseTo(18540 / 55, 9)
    expect(p).toMatchObject({ activitiesUsed: 5, activitiesExcluded: 1, basis: 'timer' })
    // média simples dos ritmos seria (300+296+330+300+450)/5 = 335,2: valor DIFERENTE
    expect(p.secondsPerKm).not.toBeCloseTo(335.2, 1)
  })
  it('base moving: só atividades com tempo em movimento (A1, A2)', () => {
    const p = aggregatePace(runs, 'moving')
    expect(p.secondsPerKm).toBeCloseTo((2940 + 1480) / 15, 9) // 294,666…
    expect(p.activitiesUsed).toBe(2)
  })
  it('sem dados na base: indefinido', () => {
    expect(aggregatePace([A7], 'timer').secondsPerKm).toBeUndefined()
  })
  it('melhor ritmo médio exige distância mínima; empate → mais antiga', () => {
    expect(fastestAveragePace(runs, 5000)).toBe(A2) // 296 (5 km)
    expect(fastestAveragePace(runs, 8000)).toBe(A1) // 300 empata com A4 → A1 é mais antiga
    expect(fastestAveragePace(runs, 50000)).toBeUndefined()
  })
  it('maior semana (segunda a domingo)', () => {
    // 05/01/2025 é domingo → semana de 30/12/2024: 15 km | 12/01 → semana 06/01: 8 km | 03/02+04/02 → 03/02: 32 km
    expect(weekStartKey('2025-01-05T07:00:00')).toBe('2024-12-30')
    expect(biggestWeek(runs)).toEqual({ weekStart: '2025-02-03', distanceMeters: 32000, sessionCount: 2 })
  })
})

describe('série mensal', () => {
  const series = monthlySeries(filterActivities(ALL), 2025, RANGE)
  it('jan = 23 km, fev = 32 km', () => {
    expect(series[0]).toMatchObject({ key: '2025-01', status: 'ok', activityCount: 3, distanceMeters: 23000 })
    expect(series[1]).toMatchObject({ key: '2025-02', status: 'ok', activityCount: 2, distanceMeters: 32000 })
  })
  it('março tem atividade sem distância: distância indisponível, não zero', () => {
    expect(series[2]).toMatchObject({ status: 'ok', activityCount: 1, distanceMeters: undefined })
  })
  it('meses fora do arquivo são "sem cobertura", não zero', () => {
    expect(series[3]!.status).toBe('outside-coverage')
    expect(series[11]!.status).toBe('outside-coverage')
    expect(series[3]!.distanceMeters).toBeUndefined()
  })
  it('mês dentro do intervalo sem atividades é "no-activities"', () => {
    const gap = monthlySeries([A1, A4], 2025, RANGE) // março no intervalo, sem atividades de corrida
    expect(gap[2]!.status).toBe('no-activities')
  })
  it('mês de maior volume: fevereiro', () => {
    expect(busiestMonth(series)?.key).toBe('2025-02')
    expect(busiestMonth(monthlySeries([A8], 2025, RANGE))).toBeUndefined()
  })
})

describe('cobertura e comparações', () => {
  const R = { firstDate: '2024-06-11T17:25:38', lastDate: '2026-12-16T18:25:57' }
  it('cobertura do ano', () => {
    expect(yearCoverage(2024, R)).toBe('partial-start')
    expect(yearCoverage(2025, R)).toBe('range-spans-year')
    expect(yearCoverage(2026, R)).toBe('partial-end')
    expect(yearCoverage(2023, R)).toBe('no-data')
    expect(yearCoverage(2025, { firstDate: '2025-03-01T00:00:00', lastDate: '2025-05-01T00:00:00' })).toBe('partial-both')
    expect(yearCoverage(2025, {})).toBe('no-data')
  })
  it('percentual só com anterior > 0', () => {
    expect(percentChange(120, 100)).toBe(20)
    expect(percentChange(80, 100)).toBe(-20)
    expect(percentChange(50, 0)).toBeUndefined()
    expect(percentChange(50, undefined)).toBeUndefined()
    expect(percentChange(undefined, 50)).toBeUndefined()
  })
  const acts = [
    act({ date: '2025-06-01T07:00:00', km: 100 }),
    act({ date: '2025-12-20T07:00:00', km: 50 }), // fora da janela 01/01–16/12
    act({ date: '2026-06-01T07:00:00', km: 120 }),
    act({ date: '2024-07-01T07:00:00', km: 30 }),
  ]
  it('2026 vs 2025: mesma janela 01/01–16/12; o km de 20/12/2025 não entra → +20%', () => {
    const c = compareYearOverYear(acts, 2026, R)
    expect(c.comparable).toBe(true)
    expect(c.window).toEqual({ from: '01-01', to: '12-16' })
    expect(c.current?.distanceMeters.value).toBe(120000)
    expect(c.previous?.distanceMeters.value).toBe(100000)
    expect(c.distancePercent).toBeCloseTo(20, 9)
  })
  it('2025 vs 2024: 2024 começa em 11/06 → janela anterior não coberta → não comparável', () => {
    const c = compareYearOverYear(acts, 2025, R)
    expect(c.comparable).toBe(false)
    expect(c.reason).toContain('11/06/2024')
    expect(c.distancePercent).toBeUndefined()
  })
  it('ano sem dados no arquivo → não comparável', () => {
    expect(compareYearOverYear(acts, 2027, R).comparable).toBe(false)
  })
  it('anterior sem distância: comparável, mas sem percentual', () => {
    const only = [act({ date: '2026-06-01T07:00:00', km: 10 })]
    const c = compareYearOverYear(only, 2026, { firstDate: '2025-01-01T00:00:00', lastDate: '2026-12-16T00:00:00' })
    expect(c.comparable).toBe(true)
    expect(c.distancePercent).toBeUndefined()
    expect(c.reason).toContain('Sem distância')
  })
})

describe('contagem de corridas por dia (partes do mesmo treino valem uma)', () => {
  const d = (date: string, type: 'run' | 'trail_run' | 'walk' | 'strength' = 'run', km = 5) => act({ date: `${date}T07:00:00`, type, km, timer: 1800 })
  it('corridas no mesmo dia local valem uma; em dias diferentes, uma cada', () => {
    expect(countSessions([d('2025-03-01'), d('2025-03-01'), d('2025-03-01')])).toBe(1)
    expect(countSessions([d('2025-03-01'), d('2025-03-02')])).toBe(2)
  })
  it('corrida de rua e de trilha no mesmo dia são uma só corrida', () => {
    expect(countSessions([d('2025-03-01', 'run'), d('2025-03-01', 'trail_run')])).toBe(1)
  })
  it('outras modalidades não se fundem: duas caminhadas no mesmo dia são duas; corrida + caminhada são duas', () => {
    expect(countSessions([d('2025-03-01', 'walk'), d('2025-03-01', 'walk')])).toBe(2)
    expect(countSessions([d('2025-03-01', 'run'), d('2025-03-01', 'walk')])).toBe(2)
  })
  it('a data é o dia LOCAL gravado (23:50 e 00:10 são dias diferentes)', () => {
    expect(countSessions([act({ date: '2025-03-01T23:50:00', km: 5 }), act({ date: '2025-03-02T00:10:00', km: 5 })])).toBe(2)
  })
  it('só as com distância: corrida sem distância não conta quando se pede "com distância"', () => {
    const noDist = { ...d('2025-03-03'), distanceMeters: undefined }
    expect(countSessions([d('2025-03-01'), noDist])).toBe(2)
    expect(countSessions([d('2025-03-01'), noDist], true)).toBe(1)
  })
  it('resumo: linhas do arquivo continuam sendo 5; corridas são 2; distância soma TODAS as linhas; média é por corrida', () => {
    const list = [d('2025-03-01', 'run', 5), d('2025-03-01', 'run', 6), d('2025-03-01', 'run', 7), d('2025-03-02', 'run', 12), d('2025-03-02', 'run', 10)]
    const s = summarize(list)
    expect(s.activityCount).toBe(5)
    expect(s.sessionCount).toBe(2)
    expect(s.distanceMeters.value).toBe(40_000) // 5+6+7+12+10: nada é descartado
    expect(s.averageSessionDistanceMeters).toBe(20_000) // 40 km ÷ 2 corridas (18 km no dia 1, 22 km no dia 2)
    expect(s.averageDistanceMeters).toBe(8_000) // por linha do arquivo, como antes
  })
  it('semana: duas partes no mesmo dia somam a distância, mas contam uma corrida', () => {
    const w = biggestWeek([d('2025-03-03', 'run', 5), d('2025-03-03', 'run', 6), d('2025-03-05', 'run', 7)])!
    expect(w).toEqual({ weekStart: '2025-03-03', distanceMeters: 18_000, sessionCount: 2 })
  })
  it('série mensal: sessionCount por dia, activityCount por linha', () => {
    const m = monthlySeries([d('2025-03-01'), d('2025-03-01'), d('2025-03-02')], 2025, RANGE).find((x) => x.month === 3)!
    expect([m.activityCount, m.sessionCount]).toEqual([3, 2])
  })
})

describe('melhor ritmo por faixa de distância', () => {
  const r = (km: number, pace: number, day: string) => act({ date: `2025-04-${day}T07:00:00`, km, timer: Math.round(km * pace), pace })
  const list = [r(1.5, 210, '01'), r(2.0, 250, '02'), r(3.0, 270, '03'), r(4.99, 262, '04'), r(5.0, 290, '05'), r(6.0, 285, '06'), r(10.0, 300, '07')]
  it('faixa de 2 a 5 km: o início é inclusivo e o fim é exclusivo (5,00 km já é da faixa longa)', () => {
    expect(fastestAveragePace(list, 2000, 5000)).toBe(list[1]) // 250 s/km em exatamente 2,00 km: o início é inclusivo
    expect(fastestAveragePace(list.slice(2), 2000, 5000)).toBe(list[3]) // sem o de 2,00 km: 262 s/km em 4,99 km
    expect(fastestAveragePace([list[4]!], 2000, 5000)).toBeUndefined() // 5,00 km exatos não pertencem à faixa curta
    expect(fastestAveragePace(list, 5000)).toBe(list[5]) // 285 s/km em 6 km (5,00 km tem 290)
  })
  it('abaixo de 2 km nunca entra: 1,5 km a 3:30 é mais rápido que todos e fica de fora', () => {
    expect(fastestAveragePace(list, 2000, 5000)).not.toBe(list[0])
    expect(fastestAveragePace(list, 0)).toBe(list[0])
  })
  it('sem atividade na faixa, não há resultado (nada é inventado)', () => {
    expect(fastestAveragePace([list[6]!], 2000, 5000)).toBeUndefined()
  })
})
