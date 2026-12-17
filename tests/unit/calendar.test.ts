/** Valores esperados calculados à mão. Dados 100% sintéticos. */
import { describe, it, expect } from 'vitest'
import { act } from '../fixtures/make'
import {
  dayTotals, biggestDay, longestDayStreak, longestWeekStreak, weekdayProfile, startTimeProfile,
  longestGap, milestoneCrossings, firstLongRun, elevationSummary, paceEvolution, equivalences, DISTANCE_BUCKETS,
} from '../../domain/statistics'
import { addDays, daysBetween, weekdayIndex, dayNumber, formatDayMonth } from '../../utils/dates'

describe('calendário (utilitários)', () => {
  it('dia da semana: 0 = segunda', () => {
    expect(weekdayIndex('1970-01-01')).toBe(3) // quinta
    expect(weekdayIndex('2025-02-03')).toBe(0) // segunda
    expect(weekdayIndex('2025-01-05')).toBe(6) // domingo
    expect(weekdayIndex('2024-02-29')).toBe(3) // quinta (bissexto)
  })
  it('somar dias atravessa mês, ano e bissexto', () => {
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01')
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01')
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01')
    expect(addDays('2025-03-01', -1)).toBe('2025-02-28')
    expect(daysBetween('2025-01-01', '2025-01-23')).toBe(22)
    expect(dayNumber('2025-02-30')).toBeUndefined()
  })
  it('formatDayMonth', () => {
    expect(formatDayMonth('2025-03-03')).toBe('3 de março')
  })
})

describe('maior dia', () => {
  const list = [
    act({ date: '2025-03-01T07:00:00', km: 3 }), act({ date: '2025-03-01T18:00:00', km: 5 }), // 8 km em 2 atividades
    act({ date: '2025-03-02T07:00:00', km: 20 }), // 20 km em 1 só (não conta como "dia" de sessões)
    act({ date: '2025-03-03T07:00:00' }), // sem distância
  ]
  it('soma por dia, ausente ≠ zero', () => {
    const t = dayTotals(list)
    expect(t[0]).toEqual({ day: '2025-03-01', distanceMeters: 8000, activityCount: 2, distanceCount: 2 })
    expect(t[2]).toEqual({ day: '2025-03-03', activityCount: 1, distanceCount: 0 })
  })
  it('exige ≥ 2 atividades com distância no dia', () => {
    expect(biggestDay(list)).toMatchObject({ day: '2025-03-01', distanceMeters: 8000 })
    expect(biggestDay([list[2]!, list[3]!])).toBeUndefined()
  })
})

describe('sequências', () => {
  it('dias consecutivos, atravessando o fim de fevereiro (não bissexto)', () => {
    const days = ['2025-02-27', '2025-02-28', '2025-03-01', '2025-03-05', '2025-03-06']
    const s = longestDayStreak(days.map((d) => act({ date: `${d}T07:00:00` })))
    expect(s).toEqual({ length: 3, from: '2025-02-27', to: '2025-03-01' })
  })
  it('bissexto: 28/02, 29/02 e 01/03 são consecutivos', () => {
    const s = longestDayStreak(['2024-02-28', '2024-02-29', '2024-03-01'].map((d) => act({ date: `${d}T07:00:00` })))
    expect(s?.length).toBe(3)
  })
  it('vários treinos no mesmo dia contam um dia; empate fica com a mais antiga', () => {
    const l = [
      act({ date: '2025-03-01T07:00:00' }), act({ date: '2025-03-01T18:00:00' }), act({ date: '2025-03-02T07:00:00' }),
      act({ date: '2025-04-01T07:00:00' }), act({ date: '2025-04-02T07:00:00' }),
    ]
    expect(longestDayStreak(l)).toEqual({ length: 2, from: '2025-03-01', to: '2025-03-02' })
  })
  it('semanas consecutivas (segunda a domingo)', () => {
    // semanas de 06/01, 13/01, 20/01 (3), lacuna, 03/02 (1)
    const l = ['2025-01-08', '2025-01-12', '2025-01-15', '2025-01-24', '2025-02-05'].map((d) => act({ date: `${d}T07:00:00` }))
    expect(longestWeekStreak(l)).toEqual({ length: 3, from: '2025-01-06', to: '2025-01-20' })
  })
  it('lista vazia', () => {
    expect(longestDayStreak([])).toBeUndefined()
    expect(longestWeekStreak([])).toBeUndefined()
  })
})

describe('hábitos', () => {
  it('perfil por dia da semana: 6 segundas em 10 → razão 6 / (10/7) = 4,2', () => {
    const mondays = ['2025-02-03', '2025-02-10', '2025-02-17', '2025-02-24', '2025-03-03', '2025-03-10']
    const others = ['2025-02-05', '2025-02-07', '2025-02-09', '2025-02-12'] // qua, sex, dom, qua
    const p = weekdayProfile([...mondays, ...others].map((d) => act({ date: `${d}T07:00:00` })))!
    expect(p.counts).toEqual([6, 0, 2, 0, 1, 0, 1])
    expect(p.leader).toBe(0)
    expect(p.leaderShare).toBe(0.6)
    expect(p.ratioToUniform).toBeCloseTo(4.2, 9)
    expect(weekdayProfile([])).toBeUndefined()
  })
  it('faixas do horário: limites 05:59 / 06:00 / 11:59 / 12:00 / 17:59 / 18:00', () => {
    const h = (t: string) => act({ date: `2025-03-01T${t}` })
    const p = startTimeProfile(['05:59:59', '06:00:00', '11:59:00', '12:00:00', '17:59:00', '18:00:00', '23:30:00'].map(h))!
    expect(p.counts).toEqual({ madrugada: 1, manha: 2, tarde: 2, noite: 2 })
    expect(p.total).toBe(7)
  })
  it('líder do horário e participação', () => {
    const l = ['06:10:00', '06:40:00', '07:00:00', '19:00:00'].map((t) => act({ date: `2025-03-01T${t}` }))
    const p = startTimeProfile(l)!
    expect(p.leader).toBe('manha')
    expect(p.leaderShare).toBe(0.75)
  })
})

describe('retomada, marcos e provas longas', () => {
  it('intervalo: 21 dias vazios qualifica, 20 não', () => {
    const mk = (a: string, b: string) => [act({ date: `${a}T07:00:00` }), act({ date: `${b}T07:00:00` })]
    expect(longestGap(mk('2025-01-01', '2025-01-23'))).toEqual({ lastDayBefore: '2025-01-01', returnDay: '2025-01-23', daysWithout: 21 })
    expect(longestGap(mk('2025-01-01', '2025-01-22'))).toBeUndefined()
  })
  it('escolhe o maior intervalo', () => {
    const l = ['2025-01-01', '2025-02-01', '2025-04-01'].map((d) => act({ date: `${d}T07:00:00` }))
    expect(longestGap(l)).toMatchObject({ lastDayBefore: '2025-02-01', returnDay: '2025-04-01', daysWithout: 58 })
  })
  it('marcos acumulados de 500 km', () => {
    const l = [1, 2, 3, 4, 5, 6].map((d) => act({ date: `2025-03-0${d}T07:00:00`, m: 200_000 })) // 200,400,600,800,1000,1200 km
    const c = milestoneCrossings(l)
    expect(c.map((x) => [x.thresholdMeters, x.day])).toEqual([[500_000, '2025-03-03'], [1_000_000, '2025-03-05']])
  })
  it('uma atividade pode cruzar dois marcos', () => {
    const c = milestoneCrossings([act({ date: '2025-03-01T07:00:00', m: 1_100_000 })])
    expect(c.map((x) => x.thresholdMeters)).toEqual([500_000, 1_000_000])
  })
  it('maior prova longa alcançada e a primeira atividade que a atingiu', () => {
    const a1 = act({ date: '2025-01-01T07:00:00', km: 9.9 })
    const a2 = act({ date: '2025-01-08T07:00:00', km: 10 }) // exatamente 10 km
    const a3 = act({ date: '2025-02-01T07:00:00', km: 21.2 })
    const a4 = act({ date: '2025-03-01T07:00:00', km: 22 })
    const r = firstLongRun([a4, a1, a3, a2])!
    expect(r.label).toBe('meia maratona')
    expect(r.activity).toBe(a3)
    expect(firstLongRun([a2])?.label).toBe('10 km')
    expect(firstLongRun([a1])).toBeUndefined()
  })
})

describe('elevação', () => {
  it('soma só quem tem dado; esteira fora; cobertura explícita', () => {
    const l = [
      act({ date: '2025-03-01T07:00:00', km: 5, up: 100 }), act({ date: '2025-03-02T07:00:00', km: 5, up: 50 }),
      act({ date: '2025-03-03T07:00:00', km: 5 }), act({ date: '2025-03-04T07:00:00', km: 5 }),
      act({ date: '2025-03-05T07:00:00', km: 5, up: 999, indoor: true }),
    ]
    expect(elevationSummary(l)).toEqual({ meters: 150, counted: 2, eligible: 4, coverage: 0.5 })
  })
  it('sem nenhum dado: indefinido, não zero', () => {
    expect(elevationSummary([act({ date: '2025-03-01T07:00:00', km: 5 })]).meters).toBeUndefined()
    expect(elevationSummary([]).coverage).toBe(0)
  })
})

describe('evolução de ritmo', () => {
  const tenK = DISTANCE_BUCKETS.find((b) => b.id === '10k')!
  const run = (date: string, timer: number, km = 10, indoor = false) => act({ date: `${date}T07:00:00`, km, timer, indoor })
  const FIRST = ['2025-01-10', '2025-01-24', '2025-02-07', '2025-02-21', '2025-03-07', '2025-03-21', '2025-04-04', '2025-04-18'] // ≤ 02/07
  const SECOND = ['2025-08-08', '2025-08-22', '2025-09-05', '2025-09-19', '2025-10-03', '2025-10-17', '2025-11-07', '2025-11-21'] // > 02/07
  const firstHalf = (n: number) => FIRST.slice(0, n).map((d) => run(d, 3000)) // 300 s/km
  const secondHalf = (n: number) => SECOND.slice(0, n).map((d) => run(d, 2850)) // 285 s/km
  it('300 → 285 s/km: −15 s/km = −5%; ponto médio 02/07', () => {
    const e = paceEvolution([...firstHalf(8), ...secondHalf(8)], tenK, '2025-01-01', '2025-12-31')!
    expect(e.midpointDay).toBe('2025-07-02')
    expect(e.first).toEqual({ secondsPerKm: 300, medianSecondsPerKm: 300, runs: 8 })
    expect(e.second).toEqual({ secondsPerKm: 285, medianSecondsPerKm: 285, runs: 8 })
    expect(e.deltaSecondsPerKm).toBe(-15)
    expect(e.deltaPercent).toBeCloseTo(-5, 9)
  })
  it('amostra insuficiente em uma das metades → indefinido', () => {
    expect(paceEvolution([...firstHalf(8), ...secondHalf(7)], tenK, '2025-01-01', '2025-12-31')).toBeUndefined()
  })
  it('esteira e distâncias fora da faixa não entram', () => {
    const noise = [run('2025-02-01', 9999, 10, true), run('2025-09-01', 1, 9.4), run('2025-09-02', 1, 10.6)]
    const e = paceEvolution([...firstHalf(8), ...secondHalf(8), ...noise], tenK, '2025-01-01', '2025-12-31')!
    expect(e.first.runs).toBe(8)
    expect(e.second.runs).toBe(8)
  })
  it('sem tempo cronometrado a atividade é ignorada; período inválido → indefinido', () => {
    expect(paceEvolution([act({ date: '2025-01-01T07:00:00', km: 10 })], tenK, '2025-01-01', '2025-12-31', 1)).toBeUndefined()
    expect(paceEvolution([], tenK, '2025-12-31', '2025-01-01')).toBeUndefined()
  })
})

describe('equivalências ilustrativas', () => {
  it('limite exato de 0,5 inclui; abaixo, não', () => {
    expect(equivalences(21_097.5).map((e) => e.id)).toEqual(['marathons'])
    expect(equivalences(21_097).map((e) => e.id)).toEqual([])
  })
  it('1.000 km = 23,70 maratonas; ainda não é meia volta ao mundo', () => {
    const e = equivalences(1_000_000)
    expect(e).toHaveLength(1)
    expect(e[0]!.value).toBeCloseTo(1_000_000 / 42_195, 9)
    expect(e[0]!.constantLabel).toContain('42,195')
  })
  it('20.037,5 km = meia volta ao mundo', () => {
    expect(equivalences(20_037_500).map((e) => e.id)).toContain('earth')
  })
  it('sem total válido: nada', () => {
    expect(equivalences(undefined)).toEqual([])
    expect(equivalences(0)).toEqual([])
  })
})
