/** Valores esperados calculados à mão. Dados 100% sintéticos (tests/fixtures/make.ts). */
import { describe, expect, it } from 'vitest'
import { buildEvolution, buildMyYear, coverageText, yearCoverageLabel } from '../../domain/dashboard/build'
import type { DashboardInput } from '../../domain/dashboard/build'
import { selectDiscoveries } from '../../domain/discoveries'
import { DISTANCE_BUCKETS, paceEvolution, periodInYear } from '../../domain/statistics'
import { act } from '../fixtures/make'

const range = { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-31T07:00:00' }
const base = (extra: Partial<DashboardInput> = {}): DashboardInput => ({ year: 2025, range, scope: 'running', includeIndoor: true, activities: [], ...extra })

// 2025: 4 corridas; 2024: 2 corridas; mais caminhada, musculação e uma corrida sem distância.
const acts = [
  act({ date: '2025-01-10T07:00:00', km: 10, timer: 3000, pace: 300 }),
  act({ date: '2025-01-20T07:00:00', km: 5, timer: 1500, pace: 300 }),
  act({ date: '2025-03-02T07:00:00', km: 20, timer: 6000, pace: 300, indoor: true }), // esteira
  act({ date: '2025-03-02T18:00:00', km: 1, timer: 360, pace: 360 }),   // mesmo dia
  act({ date: '2025-02-05T07:00:00', type: 'walk', km: 4, timer: 2880 }),
  act({ date: '2025-02-06T07:00:00', type: 'strength', timer: 3000 }),
  act({ date: '2024-05-10T07:00:00', km: 8, timer: 2400 }),
  act({ date: '2024-06-10T07:00:00', km: 12, timer: 3600 }),
]

describe('Meu ano', () => {
  const m = buildMyYear(base({ activities: acts }))
  const kpi = (id: string) => m.kpis.find((k) => k.id === id)!

  it('totais da corrida (com esteira): 36 km, 3 corridas (4 registros), 3 dias', () => {
    // 10 + 5 + 20 + 1 = 36 km; 4 linhas, mas 20 km e 1 km são do mesmo dia (02/03) = 3 corridas; dias 10/01, 20/01, 02/03 = 3
    expect(kpi('distance').value).toBe('36,0')
    expect(kpi('count').label).toBe('Corridas')
    expect(kpi('count').value).toBe('3')
    expect(kpi('count').coverage).toBe('4 registros no arquivo.')
    expect(kpi('days').value).toBe('3')
    // tempo: 3000+1500+6000+360 = 10860 s = 3,0 h
    expect(kpi('time').value).toBe('3,0')
  })
  it('média por corrida 12 km (36 km ÷ 3 corridas), maior atividade 20 km em 02/03/2025 (uma linha, não a soma do dia)', () => {
    expect(kpi('average').label).toBe('Distância média por corrida')
    expect(kpi('average').value).toBe('12,0')
    expect(kpi('longest').value).toBe('20,00')
    expect(kpi('longest').coverage).toContain('02/03/2025')
  })
  it('mês de maior volume: março (21 km contra 15 km em janeiro)', () => {
    expect(kpi('month').value.toLowerCase()).toBe('março')
    expect(m.highlightMonth).toBe(3)
  })
  it('ritmo médio é agregado, não média dos ritmos: 10860 s / 36 km = 301,67 → 5:02', () => {
    expect(kpi('pace').value).toBe('5:02')
    expect(kpi('pace').definition).toContain('não é a média')
  })
  it('todo indicador tem rótulo e definição; nenhum NaN/undefined/Infinity', () => {
    for (const k of m.kpis) { expect(k.label.length).toBeGreaterThan(2); expect(k.definition.length).toBeGreaterThan(20) }
    expect(JSON.stringify(m)).not.toMatch(/NaN|undefined|Infinity/)
  })
  it('excluir esteira muda os totais: 16 km, 3 atividades', () => {
    const n = buildMyYear(base({ activities: acts, includeIndoor: false }))
    expect(n.kpis.find((k) => k.id === 'distance')!.value).toBe('16,0')
    expect(n.kpis.find((k) => k.id === 'count')!.value).toBe('3')
  })
  it('modalidades: distribuição lista todos os tipos do ano, sem somar caminhada em "corrida"', () => {
    const byType = Object.fromEntries(m.types.map((t) => [t.type, t]))
    expect(byType.run!.count).toBe(4)
    expect(byType.walk!.count).toBe(1)
    expect(byType.strength!.count).toBe(1)
    expect(byType.strength!.distanceMeters).toBeUndefined() // ausente, não zero
    expect(byType.walk!.distanceMeters).toBe(4000)
    expect(kpi('distance').value).toBe('36,0') // caminhada não entrou
  })
  it('escopo "todas as modalidades": soma multiesportiva e ritmo não calculado (mistura)', () => {
    const all = buildMyYear(base({ activities: acts, scope: 'all' }))
    expect(all.scopeText).toContain('multiesportivo')
    expect(all.kpis.find((k) => k.id === 'distance')!.value).toBe('40,0') // 36 + 4
    const pace = all.kpis.find((k) => k.id === 'pace')!
    expect(pace.unavailable).toBe(true)
    expect(pace.value).toBe('—')
    expect(all.best).toBeUndefined()
  })
  it('melhor resultado: rotulado como encontrado nos dados, nunca como recorde', () => {
    // atividades de ≥ 5 km: 10 km (300), 5 km (300), 20 km (300) -> empate: a mais antiga (10/01)
    expect(m.best?.date).toContain('2025-01-10')
    expect(m.best?.pace).toBe('5:00/km')
    expect(m.best?.definition).toContain('melhor resultado encontrado nos dados importados')
    expect(m.best?.definition).toContain('Não é recorde pessoal')
  })
  it('ano sem atividades: estado vazio, sem números inventados', () => {
    const e = buildMyYear(base({ activities: acts, year: 2023 }))
    expect(e.empty).toBe(true)
    expect(e.kpis).toEqual([])
  })
  it('meses fora da cobertura continuam "sem dado", não zero', () => {
    const p = buildMyYear(base({ activities: acts, year: 2024 }))
    expect(p.months[0]!.status).toBe('no-activities') // dentro do arquivo (começa em 01/01/2024), sem atividade
    expect(p.months[4]!.status).toBe('ok')
  })
  it('atividades sem distância: sinalizadas, não contadas como zero', () => {
    const list = [...acts, { ...act({ date: '2025-04-01T07:00:00', km: 1, timer: 600 }), distanceMeters: undefined }]
    const n = buildMyYear(base({ activities: list }))
    expect(n.kpis.find((k) => k.id === 'count')!.value).toBe('4') // 3 corridas + a de 01/04 (sem distância, dia próprio)
    expect(n.kpis.find((k) => k.id === 'distance')!.value).toBe('36,0')
    expect(n.kpis.find((k) => k.id === 'distance')!.coverage).toContain('sem distância')
    expect(n.limitations.join(' ')).toContain('sem distância')
  })
})

describe('melhor ritmo por faixa no painel', () => {
  const r = (date: string, km: number, pace: number) => act({ date: `${date}T07:00:00`, km, timer: Math.round(km * pace), pace })
  const list = [r('2025-04-01', 8, 300), r('2025-04-08', 6, 290), r('2025-04-15', 3, 270), r('2025-04-22', 4.5, 280), r('2025-04-29', 1.5, 200)]
  const m = buildMyYear(base({ activities: list }))
  it('faixa de 5 km ou mais: 6 km a 4:50; faixa de 2 a 5 km: 3 km a 4:30; menores que 2 km não contam', () => {
    expect(m.best).toMatchObject({ range: '5 km ou mais', pace: '4:50/km', distanceMeters: 6000 })
    expect(m.bestShort).toMatchObject({ range: 'de 2 a 5 km', pace: '4:30/km', distanceMeters: 3000 })
    expect(m.bestShort!.definition).toContain('não é recorde pessoal')
  })
  it('sem atividade na faixa curta, só a longa aparece', () => {
    const only = buildMyYear(base({ activities: [r('2025-04-01', 8, 300), r('2025-04-08', 6, 290)] }))
    expect(only.best).toBeDefined()
    expect(only.bestShort).toBeUndefined()
  })
})

describe('cobertura', () => {
  it('ano inteiro, parcial e sem dados', () => {
    expect(coverageText(2025, range).kind).toBe('range-spans-year')
    expect(coverageText(2025, range).text).toContain('não prova')
    expect(coverageText(2023, range).kind).toBe('no-data')
    const p = coverageText(2024, { firstDate: '2024-06-11T00:00:00', lastDate: '2024-12-31T00:00:00' })
    expect(p.kind).toBe('partial-start')
    expect(p.text).toContain('Período parcial')
  })
  it('rótulo por ano', () => {
    expect(yearCoverageLabel(2024, 'partial-start', '2024-06-11', '2026-12-16')).toBe('Parcial: a partir de 11/06/2024')
    expect(yearCoverageLabel(2026, 'partial-end', '2024-06-11', '2026-12-16')).toBe('Parcial: até 16/12/2026')
    expect(yearCoverageLabel(2025, 'range-spans-year', '2024-06-11', '2026-12-16')).toBe('Ano inteiro no arquivo')
  })
})

describe('Evolução', () => {
  const e = buildEvolution(base({ activities: acts }))
  it('totais por ano com cobertura: 2024 (20 km, 2 corridas) e 2025 (36 km, 3 corridas em 4 registros)', () => {
    expect(e.years.map((y) => y.year)).toEqual([2024, 2025])
    expect(e.years[0]).toMatchObject({ distanceMeters: 20000, activityCount: 2, coverage: 'range-spans-year' })
    expect(e.years[1]).toMatchObject({ distanceMeters: 36000, activityCount: 3 })
  })
  it('comparação anual válida: 2025 contra 2024 na mesma janela (36 contra 20 km = +80%)', () => {
    expect(e.yoy.comparable).toBe(true)
    expect(e.yoy.previousYear).toBe(2024)
    expect(e.yoy.current).toBe('36 km')
    expect(e.yoy.previous).toBe('20 km')
    expect(e.yoy.percent).toContain('80')
  })
  it('comparação anual NÃO comparável quando o arquivo começa depois de 01/01 do ano anterior', () => {
    const late = { firstDate: '2024-06-11T07:00:00', lastDate: '2025-12-31T07:00:00' }
    const n = buildEvolution(base({ activities: acts, range: late }))
    expect(n.yoy.comparable).toBe(false)
    expect(n.yoy.reason).toContain('não está totalmente coberta')
    expect(n.yoy.percent).toBeUndefined()
  })
  it('evolução de ritmo: amostra insuficiente vira explicação, nunca número', () => {
    for (const p of e.pace) { expect(p.available).toBe(false); expect(p.reason).toContain('Menos de 8') }
  })
  it('evolução de ritmo com amostra suficiente: 300 → 285 s/km = 15 s/km a menos, sem verbo de melhora', () => {
    const d1 = ['2025-01-10', '2025-01-24', '2025-02-07', '2025-02-21', '2025-03-07', '2025-03-21', '2025-04-04', '2025-04-18']
    const d2 = ['2025-08-08', '2025-08-22', '2025-09-05', '2025-09-19', '2025-10-03', '2025-10-17', '2025-11-07', '2025-11-21']
    const first = d1.map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: 3000 }))
    const second = d2.map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: 2850 }))
    const n = buildEvolution(base({ activities: [...first, ...second] }))
    const p = n.pace.find((x) => x.id === '10k')!
    expect(p.available).toBe(true)
    expect(p.first).toBe('5:00/km')
    expect(p.second).toBe('4:45/km')
    expect(p.deltaText).toBe('15 s/km a menos')
    expect(p.runsFirst).toBe(8)
    expect(JSON.stringify(n)).not.toMatch(/melhor(ou|a\b)|evoluiu|piorou|graças|por causa/i)
    expect(n.paceNote).toContain('nada aqui indica a causa')
  })
  it('esteira não entra na evolução de ritmo', () => {
    const indoor = Array.from({ length: 20 }, (_, k) => act({ date: `2025-${String(1 + (k % 9)).padStart(2, '0')}-${String(10 + (k % 15)).padStart(2, '0')}T07:00:00`, km: 10, timer: 3000, indoor: true }))
    expect(buildEvolution(base({ activities: indoor })).pace.every((p) => !p.available)).toBe(true)
  })
  it('nenhum NaN/undefined/Infinity', () => { expect(JSON.stringify(e)).not.toMatch(/NaN|undefined|Infinity/) })
})

describe('consistência entre retrospectiva e painel', () => {
  // 2025: corridas de 10 km espalhadas, arquivo cobrindo o ano inteiro; as metades dependem do período usado.
  const d1 = ['2025-01-10', '2025-01-24', '2025-02-07', '2025-02-21', '2025-03-07', '2025-03-21', '2025-04-04', '2025-04-18', '2025-05-02']
  const d2 = ['2025-08-08', '2025-08-22', '2025-09-05', '2025-09-19', '2025-10-03', '2025-10-17', '2025-11-07', '2025-11-21']
  const list = [
    ...d1.map((d, k) => act({ date: `${d}T07:00:00`, km: 10, timer: 3000 + k * 20 })),
    ...d2.map((d, k) => act({ date: `${d}T07:00:00`, km: 10, timer: 2850 + k * 15 })),
    // Perto do ponto médio: cai na 1ª metade pelo período do ano (meio = 02/07) e na 2ª pelo período "primeira a última corrida" (meio = 15/06).
    act({ date: '2025-06-25T07:00:00', km: 10, timer: 3600 }),
  ]
  // O arquivo termina bem depois da última corrida: usar "última corrida" no lugar da cobertura mudaria o ponto médio.
  const r = { firstDate: '2025-01-01T00:00:00', lastDate: '2025-12-31T00:00:00' }
  it('o ritmo de 10 km é o MESMO número na retrospectiva e no painel', () => {
    const story = selectDiscoveries({ activities: list, year: 2025, range: r }).sequence.find((d) => d.id === 'pace-evolution')!
    const dash = buildEvolution({ activities: list, year: 2025, range: r, scope: 'running', includeIndoor: true }).pace.find((p) => p.id === '10k')!
    expect(story).toBeDefined()
    expect(dash.available).toBe(true)
    expect(story.explanation).toContain(`de ${dash.first} para ${dash.second}`)
    expect(story.explanation).toContain(`${dash.runsFirst} na primeira metade do período, ${dash.runsSecond} na segunda`)
  })
  it('sensibilidade: o período antigo (primeira a última corrida) daria outro resultado; o teste acima pega essa regressão', () => {
    const runs = list.map((x) => x.startDate.slice(0, 10)).sort()
    const old = paceEvolution(list, DISTANCE_BUCKETS[1]!, runs[0]!, runs.at(-1)!, 8)!
    const { from, to } = periodInYear(2025, r)
    const now = paceEvolution(list, DISTANCE_BUCKETS[1]!, from, to, 8)!
    expect(old.first.runs).not.toBe(now.first.runs)
    expect(old.first.secondsPerKm).not.toBeCloseTo(now.first.secondsPerKm, 1)
  })
  it('periodInYear: cobertura do arquivo dentro do ano', () => {
    expect(periodInYear(2026, { firstDate: '2024-06-11T07:00:00', lastDate: '2026-12-16T07:00:00' })).toEqual({ from: '2026-01-01', to: '2026-12-16' })
    expect(periodInYear(2024, { firstDate: '2024-06-11T07:00:00', lastDate: '2026-12-16T07:00:00' })).toEqual({ from: '2024-06-11', to: '2024-12-31' })
    expect(periodInYear(2025, { firstDate: '2024-06-11T07:00:00', lastDate: '2026-12-16T07:00:00' })).toEqual({ from: '2025-01-01', to: '2025-12-31' })
    expect(periodInYear(2025, {}, { first: '2025-03-01', last: '2025-04-01' })).toEqual({ from: '2025-03-01', to: '2025-04-01' })
  })
})
