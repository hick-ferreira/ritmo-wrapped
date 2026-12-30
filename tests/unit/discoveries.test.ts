/** Perfis sintéticos (docs/DATA_CONTRACT.md §14). Valores de referência derivados à mão nos comentários. */
import { describe, it, expect } from 'vitest'
import type { Activity } from '../../domain/activities/types'
import { act } from '../fixtures/make'
import { selectDiscoveries, evaluateAll, ROLE_ORDER, type DiscoveryResult } from '../../domain/discoveries'
import { addDays, weekdayIndex, dayKey } from '../../utils/dates'
const addDaysKey = (k: string, n: number) => addDays(k, n)!

type Plan = Record<number, { km: number; timer: number; pace?: number; up?: number; hour?: string; indoor?: boolean }>
/** Uma atividade em cada dia da semana do plano (0 = segunda … 6 = domingo), de `from` a `to` (inclusive). */
function schedule(from: string, to: string, plan: Plan): Activity[] {
  const out: Activity[] = []
  for (let d = from; d <= to; d = addDays(d, 1)!) {
    const p = plan[weekdayIndex(d)!]
    if (p) out.push(act({ date: `${d}T${p.hour ?? '07:00:00'}`, km: p.km, timer: p.timer, pace: p.pace, up: p.up, indoor: p.indoor }))
  }
  return out
}
const range = (a: Activity[]) => ({ firstDate: a[0]?.startDate, lastDate: a.at(-1)?.startDate })
const run = (a: Activity[], year: number, extra: object = {}) =>
  selectDiscoveries({ activities: a, year, range: range(a), ...extra })
const ids = (r: DiscoveryResult) => r.sequence.map((d) => d.id)
const reasonOf = (r: DiscoveryResult, id: string) => r.discarded.find((d) => d.id === id)?.reason

// Terça 8 km (6:00/km), quinta 10 km (5:30/km), domingo 16 km (6:00/km): 34 km por semana completa.
const REF_PLAN: Plan = {
  1: { km: 8, timer: 2880, pace: 360, up: 50 },
  3: { km: 10, timer: 3300, pace: 330, up: 80 },
  6: { km: 16, timer: 5760, pace: 360, up: 150 },
}
const REF = schedule('2025-01-01', '2025-12-31', REF_PLAN) // 2025: 52 terças, 52 quintas, 52 domingos

describe('conjunto de referência (cálculo à mão)', () => {
  const r = run(REF, 2025)
  const get = (id: string) => r.sequence.find((d) => d.id === id)
  it('52 terças + 52 quintas + 52 domingos = 156 atividades e 1.768 km', () => {
    expect(REF).toHaveLength(156)
    // O mosaico "O ano em fichas" carrega o total; a cena avulsa de distância fica disponível entre as extras.
    const total = get('year-in-numbers')!
    expect(total.rawValue).toBe(1_768_000) // 52 × (8 + 10 + 16) = 1768 km
    expect(total.headline).toEqual({ value: '1.768', unit: 'km' })
    expect(total.evidence).toMatchObject({ activitiesUsed: 156, activitiesExcluded: 0 })
    const alone = r.extras.map((e) => e.discovery).find((d) => d.id === 'total-distance')!
    expect(alone.rawValue).toBe(1_768_000)
  })
  it('sequência de semanas: 53 (a semana de 30/12/2024 tem a quinta 02/01 e o domingo 05/01)', () => {
    const w = get('week-streak')!
    expect(w.rawValue).toBe(53)
    expect(w.headline.value).toBe('53')
  })
  it('marco de 1.500 km cai na quinta 06/11 (acumulado 1.496 → 1.506)', () => {
    const m = r.sequence.find((d) => d.id === 'milestone')
    expect(m?.rawValue).toBe(1_500_000)
    expect(m?.explanation).toContain('6 de novembro')
  })
  it('descobertas sem base são descartadas com motivo (não inventadas)', () => {
    expect(reasonOf(r, 'long-run-weekday')).toContain('empate') // 10 km (qui) e 16 km (dom): 52 corridas longas em cada dia
    expect(reasonOf(r, 'day-streak')).toBeDefined() // nenhum dia seguido
    expect(reasonOf(r, 'pace-evolution')).toContain('pequena demais') // ritmo constante: sem "melhora" inventada
    expect(reasonOf(r, 'year-over-year')).toContain('não comparável') // sem 2024
  })
  it('equivalência: 1.768 km ÷ 42,195 = 41,9 maratonas, rotulada como ilustrativa', () => {
    // A cena de equivalência pode ficar entre as extras quando há mais cenas válidas que vagas; o cálculo é o mesmo.
    const e = [...r.sequence, ...r.extras.map((x) => x.discovery)].find((d) => d.id === 'equivalence')!
    expect(e.headline).toEqual({ value: '41,9', unit: 'maratonas' })
    expect(e.limitations.join(' ')).toContain('ilustrativa')
    expect(e.limitations.join(' ')).toContain('42,195')
  })
  it('abre com a abertura, fecha com o encerramento, papéis em ordem, dentro do limite', () => {
    expect(r.sequence[0]!.id).toBe('opening')
    expect(r.sequence.at(-1)!.id).toBe('closing')
    const order = r.sequence.map((d) => ROLE_ORDER.indexOf(d.role))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(r.sequence.length).toBeLessThanOrEqual(9)
    expect(r.lean).toBe(false)
  })
  it('família única no núcleo', () => {
    const fam = r.sequence.filter((d) => d.role !== 'abertura' && d.role !== 'encerramento').map((d) => d.family)
    expect(new Set(fam).size).toBe(fam.length)
  })
})

describe('perfis de histórico', () => {
  it('vazio: nenhuma cena e aviso', () => {
    const r = selectDiscoveries({ activities: [], year: 2025, range: {} })
    expect(r.sequence).toEqual([])
    expect(r.notes[0]).toContain('Não há atividades')
  })
  it('ano sem atividades, mesmo com dados de outro ano', () => {
    expect(run(REF, 2023).sequence).toEqual([])
  })
  it('uma única corrida: abertura, total e encerramento (retrospectiva enxuta)', () => {
    const r = run([act({ date: '2025-05-10T07:00:00', km: 5, timer: 1800 })], 2025)
    expect(ids(r)).toEqual(['opening', 'total-distance', 'closing'])
    expect(r.lean).toBe(true)
    expect(r.notes.join(' ')).toContain('enxuta')
    expect(reasonOf(r, 'longest-run')).toContain('única')
  })
  it('poucas semanas (6 corridas): sem sequências nem hábitos, tudo explicado', () => {
    const a = schedule('2025-03-03', '2025-03-16', { 0: { km: 5, timer: 1800 }, 2: { km: 6, timer: 2100 }, 5: { km: 10, timer: 3600 } })
    const r = run(a, 2025)
    expect(r.lean).toBe(true)
    expect(ids(r)).not.toContain('week-streak')
    expect(reasonOf(r, 'long-run-weekday')).toContain('mínimo 10')
    expect(r.sequence.length).toBeLessThanOrEqual(4) // 6 corridas → 2 cenas de núcleo + abertura + encerramento
  })
  it('ano parcial: aviso na sequência, ressalva em cada cena e nada de ano completo', () => {
    const a = schedule('2026-01-01', '2026-06-30', REF_PLAN)
    const r = run(a, 2026)
    expect(r.notes.join(' ')).toContain('Período parcial')
    for (const d of r.sequence) expect(d.limitations.join(' ')).toContain('Período parcial')
    expect(r.period).toEqual({ from: '2026-01-01', to: '2026-06-30' })
  })
  it('meses sem atividade: o mês forte vem dos dados e a volta é reportada, sem zeros inventados', () => {
    const a = [
      ...schedule('2025-01-01', '2025-03-31', { 1: { km: 10, timer: 3300 }, 5: { km: 12, timer: 4000 } }),
      ...schedule('2025-08-01', '2025-12-31', { 1: { km: 10, timer: 3300 }, 5: { km: 12, timer: 4000 } }),
    ]
    const r = run(a, 2025)
    const back = r.sequence.find((d) => d.id === 'comeback')
    expect(back).toBeDefined()
    expect(back!.limitations.join(' ')).toContain('motivo')
    expect(back!.rawValue).toBeGreaterThanOrEqual(21)
  })
  it('muitas corridas curtas e iguais: sem "longão" nem destaque forjado', () => {
    const a = schedule('2025-01-01', '2025-12-31', { 0: { km: 3, timer: 1080 }, 2: { km: 3, timer: 1080 }, 4: { km: 3, timer: 1080 }, 5: { km: 3, timer: 1080 } })
    const r = run(a, 2025)
    expect(reasonOf(r, 'longest-run')).toContain('não se destaca')
    expect(r.lean).toBe(false)
  })
  it('poucas corridas longas: meia maratona aparece como marco do ano', () => {
    const a = ['2025-02-01', '2025-04-05', '2025-06-07', '2025-09-06', '2025-11-08'].map((d) => act({ date: `${d}T07:00:00`, km: 21.5, timer: 7200 }))
    const r = run(a, 2025)
    const f = r.sequence.find((d) => d.id === 'first-long-run')
    expect(f?.title).toBe('Sua primeira meia do ano')
    expect(f?.explanation).toContain('1 de fevereiro')
  })
  it('hábito real: 12 de 20 corridas longas aos sábados → "O sábado é o dia do longão" com 60%', () => {
    const a = [
      ...schedule('2025-02-01', '2025-04-19', { 5: { km: 12, timer: 4200 } }), // 12 sábados (01/02 … 19/04)
      ...['2025-02-05', '2025-02-12', '2025-02-19', '2025-02-26', '2025-03-05', '2025-03-12', '2025-03-19', '2025-03-26'].map((d) => act({ date: `${d}T07:00:00`, km: 12, timer: 4200 })), // 8 quartas
    ]
    const r = run(a.sort((x, y) => x.startDate.localeCompare(y.startDate)), 2025, { maxCore: 20 })
    const w = r.sequence.find((d) => d.id === 'long-run-weekday')
    expect(w?.title).toBe('O sábado é o dia do longão')
    expect(w?.explanation).toContain('12 das 20 gravações de 10 km ou mais (60%) foram no sábado')
    expect(w?.chart).toMatchObject({ kind: 'week', counts: [0, 0, 8, 0, 0, 12, 0], highlight: 5 })
  })
  it('evolução de ritmo só com amostra mínima e diferença ≥ 2%: 300 → 285 s/km = −15 s/km', () => {
    const first = ['2025-01-10', '2025-01-24', '2025-02-07', '2025-02-21', '2025-03-07', '2025-03-21', '2025-04-04', '2025-04-18']
    const second = ['2025-08-08', '2025-08-22', '2025-09-05', '2025-09-19', '2025-10-03', '2025-10-17', '2025-11-07', '2025-11-21']
    const a = [...first.map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: 3000 })), ...second.map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: 2850 }))]
    const r = selectDiscoveries({ activities: a, year: 2025, range: { firstDate: '2025-01-01T00:00:00', lastDate: '2025-12-31T00:00:00' } })
    const e = r.sequence.find((d) => d.id === 'pace-evolution')
    expect(e?.rawValue).toBe(-15)
    expect(e?.headline).toEqual({ value: '15', unit: 's/km a menos' })
    expect(e?.explanation).toContain('não indica a causa')
    expect(e?.limitations.join(' ')).toContain('não são controlados')
  })
  it('queda de ritmo é mostrada com o mesmo tratamento do ganho (decisão de produto): 285 → 300 s/km = +15 s/km', () => {
    const first = ['2025-01-10', '2025-01-24', '2025-02-07', '2025-02-21', '2025-03-07', '2025-03-21', '2025-04-04', '2025-04-18']
    const second = ['2025-08-08', '2025-08-22', '2025-09-05', '2025-09-19', '2025-10-03', '2025-10-17', '2025-11-07', '2025-11-21']
    const build = (t1: number, t2: number) => [
      ...first.map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: t1 })), ...second.map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: t2 })),
    ]
    const range = { firstDate: '2025-01-01T00:00:00', lastDate: '2025-12-31T00:00:00' }
    const faster = selectDiscoveries({ activities: build(3000, 2850), year: 2025, range }).sequence.find((d) => d.id === 'pace-evolution')!
    const slower = selectDiscoveries({ activities: build(2850, 3000), year: 2025, range }).sequence.find((d) => d.id === 'pace-evolution')!
    expect(slower).toBeDefined()
    expect(slower.rawValue).toBe(15)
    expect(slower.headline).toEqual({ value: '15', unit: 's/km a mais' })
    // Simetria: os mesmos 15 s/km são 5,00% partindo de 300 e 5,26% partindo de 285 (percentual relativo ao início),
    // então a pontuação difere por menos de 1 ponto: a queda não é escondida nem punida.
    expect(Math.abs(slower.score - faster.score)).toBeLessThan(1)
    expect(slower.explanation).toContain('de 4:45/km para 5:00/km')
    expect(slower.explanation).toContain('não indica a causa')
    expect([slower.title, slower.explanation, ...slower.limitations].join(' ')).not.toMatch(/piorou|pior\b|regrediu|retrocedeu|fracasso|decepç|preocup/i)
    expect(slower.chart).toMatchObject({ kind: 'compare', a: { label: '1ª metade', text: '4:45/km' }, b: { label: '2ª metade', text: '5:00/km' } })
  })
  it('cena válida cortada por limite fica disponível como extra (e redundantes não)', () => {
    // Um ano com histórico longo tem mais cenas válidas do que cabem: as que sobram por limite ficam como extras.
    const before = [act({ date: '2023-12-15T07:00:00', km: 5, timer: 1800 })]
    const y24 = schedule('2024-01-01', '2024-12-31', { 2: { km: 10, timer: 3000 } })
    const y25 = [...schedule('2025-01-01', '2025-06-30', { 2: { km: 10, timer: 3000 } }), ...schedule('2025-07-01', '2025-12-31', { 2: { km: 10, timer: 2850 } })]
    const r = selectDiscoveries({ activities: [...before, ...y24, ...y25], year: 2025, range: { firstDate: '2023-12-15T07:00:00', lastDate: '2025-12-31T07:00:00' } })
    const extra = r.extras.find((e) => /limite|pontuação/.test(e.reason))
    expect(extra, 'o cenário precisa cortar ao menos uma cena por limite para o teste valer').toBeDefined()
    expect(extra!.reason).toMatch(/limite|pontuação/)
    expect(r.sequence.map((d) => d.id)).not.toContain(extra!.discovery.id)
    for (const e of r.extras) expect(r.discarded.some((x) => x.id === e.discovery.id && x.reason === e.reason)).toBe(true)
    expect(r.extras.every((e) => !/redundante|mesma atividade/.test(e.reason))).toBe(true)
  })
  it('esteira: incluída por padrão com ressalva; excluir muda totais e some a ressalva', () => {
    const a = [
      ...schedule('2025-01-01', '2025-03-31', { 1: { km: 10, timer: 3300 }, 4: { km: 8, timer: 2640, indoor: true } }),
    ]
    const withI = run(a, 2025).sequence.find((d) => d.id === 'year-in-numbers')!
    const noI = run(a, 2025, { includeIndoor: false }).sequence.find((d) => d.id === 'year-in-numbers')!
    expect(withI.rawValue).toBeGreaterThan(noI.rawValue as number)
    expect(withI.limitations.join(' ')).toContain('esteira')
    expect(noI.limitations.join(' ')).not.toContain('esteira')
  })
  it('atividades sem distância: nada de distância inventada', () => {
    const a = schedule('2025-01-01', '2025-02-28', { 1: { km: 0, timer: 1800 }, 4: { km: 0, timer: 1800 } }).map((x) => ({ ...x, distanceMeters: undefined }))
    const r = run(a, 2025)
    expect(ids(r)).not.toContain('total-distance')
    expect(reasonOf(r, 'total-distance')).toContain('nenhuma atividade com distância')
    for (const d of r.sequence) expect(JSON.stringify(d)).not.toMatch(/NaN|undefined|Infinity/)
  })
  it('comparação anual: válida quando o arquivo cobre as duas janelas; −10% de distância', () => {
    // O arquivo precisa começar ANTES de 01/01/2024 para provar que a janela de 2024 está coberta.
    const before = [act({ date: '2023-12-15T07:00:00', km: 5, timer: 1800 })]
    const y24 = schedule('2024-01-01', '2024-12-31', { 2: { km: 10, timer: 3300 } }) // 52 quartas
    const y25 = schedule('2025-01-01', '2025-12-31', { 2: { km: 9, timer: 3000 } }) // 53 quartas
    const all = [...before, ...y24, ...y25]
    const r = selectDiscoveries({ activities: all, year: 2025, range: range(all) })
    const c = r.sequence.find((d) => d.id === 'year-over-year')!
    expect(c).toBeDefined()
    const n24 = y24.length, n25 = y25.length
    const w = (n24 && n25) ? ((n25 * 9 - n24 * 10) / (n24 * 10)) * 100 : NaN
    expect(c.rawValue as number).toBeCloseTo(w, 9)
    expect(c.limitations.join(' ')).toContain('não diz nada sobre esforço')
  })
})

describe('invariantes (todos os perfis)', () => {
  const profiles: Record<string, DiscoveryResult> = {
    ref: run(REF, 2025),
    parcial: run(schedule('2026-01-01', '2026-06-30', REF_PLAN), 2026),
    uma: run([act({ date: '2025-05-10T07:00:00', km: 5, timer: 1800 })], 2025),
    longas: run(['2025-02-01', '2025-04-05', '2025-06-07'].map((d) => act({ date: `${d}T07:00:00`, km: 21.5, timer: 7200 })), 2025),
  }
  const FORBIDDEN = /melhorou|melhora\b|graças|por causa|lesão|lesion|motivaç|superou|evoluiu|clima|chuva|sol\b/i
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
  for (const [name, r] of Object.entries(profiles)) {
    it(`${name}: contrato completo, texto limpo e sem causalidade`, () => {
      const seen = new Set<string>()
      for (const d of r.sequence) {
        expect(seen.has(d.id)).toBe(false); seen.add(d.id)
        expect(d.title.length).toBeGreaterThan(0)
        expect(d.explanation.length).toBeGreaterThan(0)
        expect(d.headline.value.length).toBeGreaterThan(0)
        expect(d.score).toBeGreaterThanOrEqual(0); expect(d.score).toBeLessThanOrEqual(100)
        expect(['alta', 'media']).toContain(d.confidence)
        expect(d.evidence.period.from <= d.evidence.period.to).toBe(true)
        expect(d.evidence.activitiesUsed).toBeGreaterThan(0)
        expect(d.evidence.sourceColumns.length).toBeGreaterThan(0)
        expect(d.evidence.metric.length).toBeGreaterThan(0)
        const text = JSON.stringify(d)
        expect(text).not.toMatch(/NaN|undefined|Infinity|null/)
        expect(text).not.toMatch(EMOJI)
        expect([d.title, d.explanation, ...d.limitations].join(' ')).not.toMatch(FORBIDDEN)
        if (typeof d.rawValue === 'number') expect(Number.isFinite(d.rawValue)).toBe(true)
      }
    })
    it(`${name}: headline de distância coerente com o valor bruto`, () => {
      for (const d of r.sequence.filter((x) => ['total-distance', 'longest-run', 'biggest-day', 'biggest-week'].includes(x.id))) {
        const shown = Number(d.headline.value.replace(/\./g, '').replace(',', '.'))
        const decimals = (d.headline.value.split(',')[1] ?? '').length
        expect(Math.abs(shown - (d.rawValue as number) / 1000)).toBeLessThanOrEqual(0.5 * 10 ** -decimals + 1e-9)
      }
    })
  }
  it('determinístico: mesmos dados (inclusive embaralhados) → mesma sequência', () => {
    const shuffled = [...REF].sort((a, b) => (a.id < b.id ? 1 : -1))
    const a = run(REF, 2025)
    const b = selectDiscoveries({ activities: shuffled, year: 2025, range: range(REF) })
    expect(b.sequence.map((d) => [d.id, d.rawValue])).toEqual(a.sequence.map((d) => [d.id, d.rawValue]))
    expect(run(REF, 2025)).toEqual(a)
  })
  it('limite do núcleo é respeitado', () => {
    const r = run(REF, 2025, { maxCore: 3 })
    expect(r.sequence).toHaveLength(5)
    expect(r.discarded.some((d) => d.reason.includes('limite'))).toBe(true)
  })
})

describe('roteiro adaptativo e comparação anual conservadora', () => {
  it('o número de cenas cresce com o histórico', () => {
    const mk = (n: number) => run(Array.from({ length: n }, (_, i) => act({ date: `2025-03-${String(1 + i).padStart(2, '0')}T07:00:00`, km: 5 + (i % 3), timer: 1800 + i * 10 })), 2025).sequence.length
    const [s1, s6, s24] = [mk(1), mk(6), mk(24)]
    expect(s1).toBe(3) // abertura, total, encerramento
    expect(s6).toBeGreaterThan(s1)
    expect(s24).toBeGreaterThan(s6)
  })
  it('arquivo que começa depois de 1º de janeiro do ano anterior não permite comparar (não se presume cobertura)', () => {
    const all = [...schedule('2024-01-03', '2024-12-31', { 2: { km: 10, timer: 3300 } }), ...schedule('2025-01-01', '2025-12-31', { 2: { km: 9, timer: 3000 } })]
    const r = run(all, 2025)
    expect(reasonOf(r, 'year-over-year')).toContain('não comparável')
  })
  it('corrida rara acima do marco vale mais: duas corridas de 10 km entre 8 de 5 km', () => {
    // A maior (10,5) fica com o "longão"; a primeira a passar de 10 km (10,4) é a do marco, rara (2 ≤ 3).
    const a = [...Array.from({ length: 8 }, (_, i) => act({ date: `2025-03-${String(1 + i * 3).padStart(2, '0')}T07:00:00`, km: 5, timer: 1750 })), act({ date: '2025-04-01T07:00:00', km: 10.4, timer: 3500 }), act({ date: '2025-04-20T07:00:00', km: 10.5, timer: 3550 })]
    const f = run(a, 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'first-long-run')
    expect(f?.score).toBe(65) // 40 + 25 (feito raro)
  })
})

describe('limiar relativo ao histórico', () => {
  it('quem corre de tempos em tempos não ganha "A volta" para intervalos que são o seu normal', () => {
    // 12 corridas, uma a cada ~30 dias: todos os intervalos são longos, nenhum é atípico.
    const a = Array.from({ length: 12 }, (_, i) => act({ date: `${addDays('2025-01-01', i * 30)}T07:00:00`, km: 8, timer: 2900 }))
    const r = run(a, 2025)
    expect(ids(r)).not.toContain('comeback')
    expect(reasonOf(r, 'comeback')).toContain('comum no seu histórico')
  })
  it('um intervalo muito acima do habitual é reportado', () => {
    const days = [...Array.from({ length: 10 }, (_, i) => addDays('2025-01-01', i * 3)!), '2025-03-20', '2025-03-23']
    const r = run(days.map((d) => act({ date: `${d}T07:00:00`, km: 8, timer: 2900 })), 2025, { maxCore: 20 })
    const c = r.sequence.find((d) => d.id === 'comeback')
    expect(c).toBeDefined()
    // último dia do bloco: 28/01; retorno: 20/03. Dias sem atividade: 29–31/01 (3) + fevereiro (28) + 01–19/03 (19) = 50
    expect(c!.rawValue).toBe(50)
  })
})

describe('sem repetição disfarçada, sem empates escondidos', () => {
  it('a mesma atividade não é destacada duas vezes (longão × primeira meia)', () => {
    const a = [...Array.from({ length: 10 }, (_, i) => act({ date: `2025-03-${String(1 + i * 3).padStart(2, '0')}T07:00:00`, km: 5, timer: 1750 })), act({ date: '2025-04-12T07:00:00', km: 21.3, timer: 7400 })]
    const r = run(a, 2025, { maxCore: 20 })
    expect(ids(r)).toContain('longest-run')
    expect(ids(r)).not.toContain('first-long-run')
    expect(reasonOf(r, 'first-long-run')).toContain('mesma atividade')
  })
  it('empate na maior distância é informado, e vence a mais antiga', () => {
    const a = [...Array.from({ length: 10 }, (_, i) => act({ date: `2025-03-${String(1 + i * 2).padStart(2, '0')}T07:00:00`, km: 5, timer: 1750 })),
      act({ date: '2025-04-12T07:00:00', km: 22.01, timer: 7600 }), act({ date: '2025-11-05T07:00:00', km: 22.01, timer: 7600 })]
    const l = run(a, 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'longest-run')!
    expect(l.explanation).toContain('12 de abril')
    expect(l.limitations.join(' ')).toContain('mesma distância')
    expect(l.limitations.join(' ')).toContain('5 de novembro')
  })
  it('longão: o número em destaque e a explicação mostram o MESMO valor, com 2 casas', () => {
    const a = [...Array.from({ length: 10 }, (_, i) => act({ date: `2025-03-${String(1 + i * 2).padStart(2, '0')}T07:00:00`, km: 5, timer: 1750 })),
      act({ date: '2025-04-12T07:00:00', km: 22.01, timer: 7600 })]
    const l = run(a, 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'longest-run')!
    expect(l.headline.value).toBe('22,01')
    expect(l.explanation).toContain('22,01 km')
    const b = [...Array.from({ length: 10 }, (_, i) => act({ date: `2025-03-${String(1 + i * 2).padStart(2, '0')}T07:00:00`, km: 5, timer: 1750 })),
      act({ date: '2025-04-12T07:00:00', km: 12, timer: 4000 })]
    const m = run(b, 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'longest-run')!
    expect(m.headline.value).toBe('12,00') // duas casas também quando é redondo: não esconde precisão
  })
  it('gramática do dia da semana: "na quinta-feira" e "no sábado"', () => {
    const mk = (weekday: number, others: number[]) => {
      // mais corridas longas no dia líder: toda semana nele, uma em cada três nas demais
      const lead = schedule('2025-02-03', '2025-06-30', { [weekday]: { km: 12, timer: 4200 } })
      const rest = schedule('2025-02-03', '2025-06-30', Object.fromEntries(others.map((w) => [w, { km: 12, timer: 4200 }])))
      return [...lead, ...rest.filter((_, i) => i % 3 === 0)].sort((x, y) => x.startDate.localeCompare(y.startDate))
    }
    const thu = run(mk(3, [1, 5]), 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'long-run-weekday')!
    expect(thu.explanation).toContain('na quinta-feira')
    const sat = run(mk(5, [1, 3]), 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'long-run-weekday')!
    expect(sat.explanation).toContain('no sábado')
  })
  it('sequência de semanas que começa antes do período não cita o ano anterior', () => {
    const a = schedule('2026-01-01', '2026-03-31', { 1: { km: 8, timer: 2880 }, 4: { km: 8, timer: 2880 } })
    const w = selectDiscoveries({ activities: a, year: 2026, range: { firstDate: '2026-01-01T00:00:00', lastDate: '2026-03-31T00:00:00' }, maxCore: 20 }).sequence.find((d) => d.id === 'week-streak')!
    expect(w.explanation).toContain('desde 1 de janeiro')
    expect(w.explanation).not.toContain('dezembro')
  })
  it('evolução de ritmo some quando a mediana contradiz o agregado', () => {
    // Primeira metade: 7 corridas a 300 e uma muito lenta (agregado 330, mediana 300); segunda: 8 a 315.
    // Agregado piora (330→315 melhora!) – aqui o agregado vai de 330 a 315 (−), mas a mediana vai de 300 a 315 (+): contradição.
    const first = ['2025-01-10', '2025-01-24', '2025-02-07', '2025-02-21', '2025-03-07', '2025-03-21', '2025-04-04'].map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: 3000 }))
    first.push(act({ date: '2025-04-18T07:00:00', km: 10, timer: 5400 })) // 540 s/km
    const second = ['2025-08-08', '2025-08-22', '2025-09-05', '2025-09-19', '2025-10-03', '2025-10-17', '2025-11-07', '2025-11-21'].map((d) => act({ date: `${d}T07:00:00`, km: 10, timer: 3150 }))
    const r = selectDiscoveries({ activities: [...first, ...second], year: 2025, range: { firstDate: '2025-01-01T00:00:00', lastDate: '2025-12-31T00:00:00' } })
    expect(reasonOf(r, 'pace-evolution')).toContain('contradiz')
  })
})

// ---------- Incremento de clareza dos cards (recorte, mês parcial, ano anterior inteiro) ----------
describe('clareza dos cards: recorte, mês parcial e comparação com o ano anterior', () => {
  /** 4 corridas por mês (dias 1, 8, 15 e 22; o arquivo começa em 1º de janeiro, como a comparação anual exige). 2024: `km24` cada; 2025: `km25` cada, só até `until` (inclusive). */
  const twoYears = (km24: number, km25: number, until: string) => {
    const out: Activity[] = []
    for (const [y, km] of [[2024, km24], [2025, km25]] as const) {
      for (let m = 1; m <= 12; m++) for (const d of [1, 8, 15, 22]) {
        const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        if (date <= until) out.push(act({ date: `${date}T07:00:00`, km, timer: 3000 }))
      }
    }
    return out
  }
  const all = (r: DiscoveryResult) => [...r.sequence, ...r.extras.map((e) => e.discovery)]
  const find = (r: DiscoveryResult, id: string) => all(r).find((d) => d.id === id)!
  // 2024 inteiro: 48 × 10 = 480 km. Até 10/12 (dias 1 e 8 de dezembro): 44 + 2 = 46 corridas = 460 km.
  // 2025 até 10/12: 46 × 9 = 414 km (11 meses × 4 × 9 = 36 km/mês; dezembro parcial = 18 km).
  const A = twoYears(10, 9, '2025-12-10')
  const rA = selectDiscoveries({ activities: A, year: 2025, range: { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-10T07:00:00' }, maxCore: 20 })

  it('toda descoberta informa o recorte; esteira só quando há atividade em esteira', () => {
    for (const d of all(rA)) expect(d.evidence).toMatchObject({ scope: 'Corrida', indoor: 'nenhuma' })
    const withIndoor = [...A, act({ date: '2025-06-05T07:00:00', km: 5, timer: 1500, indoor: true })]
    const r1 = selectDiscoveries({ activities: withIndoor, year: 2025, range: { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-10T07:00:00' }, maxCore: 20 })
    expect(find(r1, 'total-distance').evidence.indoor).toBe('incluida')
    const r2 = selectDiscoveries({ activities: withIndoor, year: 2025, range: { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-10T07:00:00' }, includeIndoor: false, maxCore: 20 })
    expect(find(r2, 'total-distance').evidence.indoor).toBe('excluida')
  })

  it('mês parcial: dezembro fica marcado ("até 10/12") e fora da média; os 11 meses completos dão 36,0 km', () => {
    const m = find(rA, 'monthly-rhythm')
    expect(m.chart).toMatchObject({ kind: 'months', averageMeters: 36_000 })
    const months = (m.chart as Extract<NonNullable<typeof m.chart>, { kind: 'months' }>).months
    expect(months.filter((x) => x.partial).map((x) => [x.label, x.partial])).toEqual([['dez', 'até 10/12']])
    expect(months[11]!.meters).toBe(18_000) // 2 corridas de 9 km: aparece como é, só marcado
    expect(m.explanation).toContain('A média dos 11 meses completos foi 36,0 km')
    expect(m.limitations.join(' ')).toContain('Dezembro tem dados só até 10/12')
  })

  it('arquivo que começa no meio do ano: o primeiro mês também é parcial ("a partir de")', () => {
    const acts = twoYears(10, 9, '2025-12-31').filter((a) => a.startDate >= '2025-03-10T00:00:00' || a.startDate < '2025-01-01')
    const r = selectDiscoveries({ activities: acts, year: 2025, range: { firstDate: '2025-03-10T07:00:00', lastDate: '2025-12-24T07:00:00' }, maxCore: 20 })
    const months = (find(r, 'monthly-rhythm').chart as { months: { label: string; partial?: string }[] }).months
    expect(months.filter((x) => x.partial).map((x) => `${x.label} ${x.partial}`)).toEqual(['mar a partir de 10/03', 'dez até 24/12'])
  })

  it('comparação anual: mesmo período, diferença e o ANO ANTERIOR INTEIRO (480 km), sem confundir os dois', () => {
    const y = find(rA, 'year-over-year')
    expect(y.headline).toEqual({ value: '\u221210,0%', unit: 'em distância' }) // (414 − 460) / 460 = −10,0%
    expect(y.explanation).toContain('414 km em 2025 contra 460 km em 2024 no mesmo intervalo (\u221210,0%, cerca de 46 km a menos)')
    expect(y.explanation).toContain('O ano inteiro de 2024 somou 480 km')
    expect(y.chart).toMatchObject({
      kind: 'compare',
      a: { label: '2024 até 10/12', value: 460_000 }, b: { label: '2025 até 10/12', value: 414_000 },
      reference: { label: '2024 ano todo', value: 480_000, text: '480 km' },
    })
  })

  it('a diferença escrita é a subtração dos números ARREDONDADOS que aparecem (sem 62 quando a tela mostra 1.952 − 1.891)', () => {
    // 46 corridas por ano: 2024 = 1.952,4 km e 2025 = 1.890,9 km; diferença real 61,5 → a tela deve dizer 61.
    const acts = twoYears(1952.4 / 46, 1890.9 / 46, '2025-12-10')
    const sameWindow = (y: number) => acts.filter((a) => a.startDate.startsWith(String(y)) && a.startDate <= `${y}-12-10T23:59:59`)
    expect(sameWindow(2024)).toHaveLength(46)
    const r = selectDiscoveries({ activities: acts, year: 2025, range: { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-10T07:00:00' }, maxCore: 20 })
    const y = find(r, 'year-over-year')
    const nums = /([\d.]+) km em 2025 contra ([\d.]+) km em 2024.*cerca de (\d+) km a menos/.exec(y.explanation)!
    const [cur, prev, diff] = [nums[1], nums[2], nums[3]].map((s) => Number(s!.replace(/\./g, '')))
    expect(prev! - cur!).toBe(diff)
  })

  it('janela que é o ano inteiro: sem barra de referência e sem frase de "ano inteiro"', () => {
    const acts = [...twoYears(10, 9, '2025-12-24'), act({ date: '2025-12-31T07:00:00', km: 9, timer: 3000 })]
    const r = selectDiscoveries({ activities: acts, year: 2025, range: { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-31T07:00:00' }, maxCore: 20 })
    const y = find(r, 'year-over-year')
    expect(y.explanation).not.toContain('O ano inteiro')
    expect(y.chart).toMatchObject({ kind: 'compare', a: { label: '2024' }, b: { label: '2025' } })
    expect((y.chart as { reference?: unknown }).reference).toBeUndefined()
  })
})

// ---------- Incremento 2: números criativos (complementos, placar de encerramento) ----------
import { clockComplement, everestComplement, marathonComplement } from '../../domain/discoveries/rules'

describe('complementos: equivalências e conversões verificáveis', () => {
  it('maratonas: 1.768 km ÷ 42,195 km = 41,9 (arredondado a 1 casa), rotuladas como ilustrativas; abaixo de 1 maratona não há frase', () => {
    expect(marathonComplement(1_768_000)).toEqual({ key: 'distance-eq', text: '\u2248 41,9 maratonas', tag: 'ILUSTRATIVO' })
    expect(marathonComplement(42_195)!.text).toBe('\u2248 1,0 maratonas')
    expect(marathonComplement(42_194)).toBeUndefined()
    expect(marathonComplement(undefined)).toBeUndefined()
    expect(marathonComplement(10_000_000)!.text).toBe('\u2248 237 maratonas') // valor grande: inteiro, sem falsa precisão
  })

  it('relógio: segundos viram dias e horas inteiras; 23,6 h arredondam para o dia seguinte; abaixo de 1 dia não há frase', () => {
    expect(clockComplement(620_880)).toEqual({ key: 'time-days', text: '7 dias e 4 h seguidos de relógio', tag: 'CONVERSÃO' }) // 7 d + 16.080 s (4,47 h)
    expect(clockComplement(86_400)!.text).toBe('1 dia seguido de relógio')
    expect(clockComplement(86_400 + 3_600)!.text).toBe('1 dia e 1 h seguidos de relógio')
    expect(clockComplement(2 * 86_400 + 23.6 * 3_600)!.text).toBe('3 dias seguidos de relógio')
    expect(clockComplement(86_399)).toBeUndefined()
  })

  it('Everest (8.848,86 m): a partir de 25%; abaixo de 100% em porcentagem, acima em "vezes"', () => {
    expect(everestComplement(3_756)).toEqual({ key: 'elevation-eq', text: '\u2248 42% da altura do Everest', tag: 'ILUSTRATIVO' }) // 3756 ÷ 8848,86 = 0,4245
    expect(everestComplement(14_560)!.text).toBe('\u2248 1,6 vezes a altura do Everest') // 14560 ÷ 8848,86 = 1,6454
    expect(everestComplement(2_212)).toBeUndefined() // 25% de 8848,86 = 2212,2
    expect(everestComplement(2_213)!.text).toBe('\u2248 25% da altura do Everest')
  })
})

describe('complementos nos cards e placar de encerramento', () => {
  const r = selectDiscoveries({ activities: REF, year: 2025, range: range(REF), maxCore: 20 })
  /** Cena pelo id, esteja na sequência ou entre as válidas fora dela (o limite de 2 cenas por papel deixa algumas de fora). */
  const anyOf = (res: DiscoveryResult, id: string) => [...res.sequence, ...res.extras.map((e) => e.discovery)].find((d) => d.id === id)!
  const get = (id: string) => r.sequence.find((d) => d.id === id)!
  const keys = (res: DiscoveryResult) => res.sequence.flatMap((d) => (d.complement ? [d.complement.key] : []))

  it('tempo e subida carregam o complemento (conversão e equivalência), com a ressalva nas limitações', () => {
    expect(anyOf(r, 'time-total').complement!.text).toBe('7 dias e 4 h seguidos de relógio') // 52 × (2880 + 3300 + 5760) = 620.880 s
    expect(anyOf(r, 'elevation-total').complement!.text).toBe('\u2248 1,6 vezes a altura do Everest') // 52 × (50 + 80 + 150) = 14.560 m
    expect(anyOf(r, 'elevation-total').limitations.join(' ')).toContain('Monte Everest = 8.848,86 m')
    expect(anyOf(r, 'elevation-total').limitations.join(' ')).toContain('não é uma escalada contínua')
  })

  it('sem a cena de equivalência, o total mostra as maratonas e declara a constante usada', () => {
    const only = selectDiscoveries({ activities: REF, year: 2025, range: range(REF), maxCore: 1 })
    expect(only.sequence.some((d) => d.id === 'equivalence')).toBe(false)
    const total = anyOf(only, 'total-distance')
    expect(total.complement).toEqual({ key: 'distance-eq', text: '\u2248 41,9 maratonas', tag: 'ILUSTRATIVO' })
    expect(total.limitations.join(' ')).toContain('maratona = 42,195 km')
  })

  it('com a cena de equivalência no roteiro, o card do total não repete as maratonas', () => {
    for (const maxCore of [2, 3, 4, 5, 6, 7, 20]) {
      const res = selectDiscoveries({ activities: REF, year: 2025, range: range(REF), maxCore })
      if (res.sequence.some((d) => d.id === 'equivalence') && res.sequence.some((d) => d.id === 'total-distance'))
        expect(res.sequence.find((d) => d.id === 'total-distance')!.complement, `maxCore ${maxCore}`).toBeUndefined()
    }
  })

  it('a mesma curiosidade nunca aparece em dois cards da sequência (qualquer tamanho de roteiro)', () => {
    for (const maxCore of [1, 2, 3, 4, 5, 6, 7, 20]) {
      const res = selectDiscoveries({ activities: REF, year: 2025, range: range(REF), maxCore })
      const k = keys(res)
      expect(new Set(k).size, `maxCore ${maxCore}: ${k.join(',')}`).toBe(k.length)
    }
  })

  it('o encerramento fecha com a primeira curiosidade (relógio, maratonas, Everest) que NENHUM outro card da sequência usou', () => {
    for (const maxCore of [1, 2, 3, 4, 5, 6, 7, 20]) {
      const res = selectDiscoveries({ activities: REF, year: 2025, range: range(REF), maxCore })
      const used = new Set(res.sequence.filter((d) => d.id !== 'closing').flatMap((d) => (d.complement ? [d.complement.key] : [])))
      if (res.sequence.some((d) => d.id === 'equivalence')) used.add('distance-eq')
      const expected = ['time-days', 'distance-eq', 'elevation-eq'].find((k) => !used.has(k))
      expect(res.sequence.at(-1)!.complement?.key, `maxCore ${maxCore}`).toBe(expected)
    }
  })

  it('placar: quilômetros, corridas, média por corrida e maior numa só gravação, todos do próprio período', () => {
    expect(get('closing').chart).toEqual({
      kind: 'scoreboard',
      cells: [
        { value: '1.768', unit: 'km', label: 'percorridos' },
        { value: '156', label: 'corridas' },
        { value: '11,3', unit: 'km', label: 'média por corrida' }, // 1.768 km ÷ 156 corridas = 11,33 (uma corrida por dia ⇒ "dias" repetiria o número acima)
        { value: '16,00', unit: 'km', label: 'maior numa só gravação' },
      ],
    })
    expect(get('closing').headline).toEqual({ value: '2025' })
  })

  it('placar com uma única corrida: singular, sem média nem "maior" (seriam o próprio total)', () => {
    const one = [act({ date: '2025-05-05T07:00:00', km: 5, timer: 1800 })]
    const res = selectDiscoveries({ activities: one, year: 2025, range: range(one) })
    expect(res.sequence.at(-1)!.chart).toEqual({
      kind: 'scoreboard',
      cells: [{ value: '5,00', unit: 'km', label: 'percorridos' }, { value: '1', label: 'corrida' }, { value: '1', label: 'dia com atividade' }],
    })
  })

  it('sem distância, o placar tem só atividades e dias (nada de zero no lugar do dado ausente)', () => {
    const gym = Array.from({ length: 6 }, (_, i) => act({ date: `2025-03-${String(i + 1).padStart(2, '0')}T07:00:00`, type: 'strength', timer: 2400 }))
    const res = selectDiscoveries({ activities: gym, year: 2025, range: range(gym), scope: 'all' })
    const cells = (res.sequence.at(-1)!.chart as { cells: { label: string }[] }).cells
    expect(cells.map((c) => c.label)).toEqual(['atividades', 'dias com atividade'])
  })
})

describe('complemento da comparação anual: diferença observada', () => {
  const twoYears = (km24: number, km25: number) => {
    const out: Activity[] = []
    for (const [y, km] of [[2024, km24], [2025, km25]] as const) for (let m = 1; m <= 12; m++) for (const d of [1, 8, 15, 22]) {
      const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      if (date <= '2025-12-10') out.push(act({ date: `${date}T07:00:00`, km, timer: 3000 }))
    }
    return out
  }
  const yoy = (a: Activity[]) => {
    const res = selectDiscoveries({ activities: a, year: 2025, range: { firstDate: '2024-01-01T07:00:00', lastDate: '2025-12-10T07:00:00' }, maxCore: 20 })
    return [...res.sequence, ...res.extras.map((e) => e.discovery)].find((d) => d.id === 'year-over-year')!
  }
  it('quando o tamanho médio muda ≥ 10%: "46 corridas de 8,0 km em média contra 46 de 10,0 km", marcado como observado', () => {
    const y = yoy(twoYears(10, 8))
    expect(y.complement).toEqual({ key: 'yoy-mix', text: '46 corridas de 8,0 km em média contra 46 de 10,0 km', tag: 'OBSERVADO' })
    expect(y.limitations.join(' ')).toContain('sem causa atribuída')
  })
  it('sem diferença relevante (< 10% em quantidade e em média), não há frase: a linha só existe se disser algo', () => {
    expect(yoy(twoYears(10, 9.5)).complement).toBeUndefined()
  })
})

describe('contagem por corrida e placar com dia feito em partes', () => {
  // Dia 10/03: 3 partes (5 + 6 + 7 = 18 km). Mais 3 corridas de 10 km em outros dias. Maior gravação: 10 km; maior dia: 18 km.
  const parts = [
    act({ date: '2025-03-10T07:00:00', km: 5, timer: 1500 }), act({ date: '2025-03-10T07:40:00', km: 6, timer: 1800 }), act({ date: '2025-03-10T08:30:00', km: 7, timer: 2100 }),
    act({ date: '2025-03-12T07:00:00', km: 10, timer: 3000 }), act({ date: '2025-03-14T07:00:00', km: 10, timer: 3000 }), act({ date: '2025-03-16T07:00:00', km: 10, timer: 3000 }),
  ]
  const res = selectDiscoveries({ activities: parts, year: 2025, range: range(parts), maxCore: 20 })
  const find = (id: string) => [...res.sequence, ...res.extras.map((e) => e.discovery)].find((d) => d.id === id)!

  it('6 linhas, 4 corridas (as 3 partes de 10/03 valem uma): o total diz isso sem esconder os registros', () => {
    expect(find('total-distance').explanation).toBe('Soma da distância de 4 corridas (6 registros do relógio; os do mesmo dia contam como uma corrida).')
    expect(find('total-distance').rawValue).toBe(48_000) // 18 + 30 km: a distância soma todas as linhas
  })
  it('placar: a maior gravação (10 km) e o maior dia somado (18 km, em 3 partes) aparecem juntos', () => {
    expect(find('closing').chart).toEqual({
      kind: 'scoreboard',
      cells: [
        { value: '48,0', unit: 'km', label: 'percorridos' },
        { value: '4', label: 'corridas' },
        { value: '18,00', unit: 'km', label: 'maior dia somado' },
        { value: '10,00', unit: 'km', label: 'maior numa só gravação' },
      ],
    })
    expect(find('closing').limitations.join(' ')).toContain('Maior numa só gravação')
  })
  it('se nenhum dia foi feito em partes que superem a maior gravação, não há "maior dia somado"', () => {
    const one = [act({ date: '2025-03-10T07:00:00', km: 20, timer: 6000 }), act({ date: '2025-03-10T09:00:00', km: 2, timer: 600 }), act({ date: '2025-03-12T07:00:00', km: 5, timer: 1500 })]
    const r2 = selectDiscoveries({ activities: one, year: 2025, range: range(one), maxCore: 20 })
    // o dia 10/03 soma 22 km, mais que a maior gravação (20 km): aparece.
    const labels = (r2.sequence.at(-1)!.chart as { cells: { label: string }[] }).cells.map((c) => c.label)
    expect(labels).toContain('maior dia somado')
    const flat = [act({ date: '2025-03-10T07:00:00', km: 20, timer: 6000 }), act({ date: '2025-03-12T07:00:00', km: 5, timer: 1500 })]
    const r3 = selectDiscoveries({ activities: flat, year: 2025, range: range(flat), maxCore: 20 })
    expect((r3.sequence.at(-1)!.chart as { cells: { label: string }[] }).cells.map((c) => c.label)).not.toContain('maior dia somado')
  })
  it('semana mais forte conta corridas, não linhas', () => {
    const w = evaluateAll({ activities: parts, year: 2025, range: range(parts) }).find((d) => d.id === 'biggest-week')
    // semana de 10/03: 18 + 10 + 10 + 10 = 48 km em 4 corridas (6 linhas)
    expect(w, 'a cena precisa existir para o teste valer').toBeDefined()
    expect(w!.explanation).toContain('em 4 corridas')
  })
})

describe('melhor ritmo: duas faixas no mesmo card', () => {
  const r = (km: number, pace: number, date: string, indoor = false) => act({ date: `${date}T07:00:00`, km, timer: Math.round(km * pace), pace, indoor })
  const base = [
    r(8, 300, '2025-03-02'), r(6, 290, '2025-03-10'), r(10, 310, '2025-03-17'), // faixa de 5 km ou mais: melhor 6 km a 4:50
    r(3, 270, '2025-03-05'), r(4.5, 280, '2025-03-12'), r(2.5, 275, '2025-03-19'), // faixa de 2 a 5 km: melhor 3 km a 4:30
    r(1.5, 200, '2025-03-21'), // abaixo de 2 km: ignorada
    r(10, 240, '2025-03-23', true), // esteira: ignorada
  ]
  const best = (acts: Activity[]) => evaluateAll({ activities: acts, year: 2025, range: range(acts) }).find((d) => d.id === 'best-pace')
  it('mostra o melhor ritmo de 5 km ou mais e o de 2 a 5 km, sem esteira e sem atividades menores que 2 km', () => {
    const d = best(base)!
    expect(d.chart).toEqual({
      kind: 'duo',
      rows: [
        { label: '5 km ou mais', value: '4:50', unit: '/km', detail: '6,00 km \u00B7 10/03' },
        { label: 'de 2 a 5 km', value: '4:30', unit: '/km', detail: '3,00 km \u00B7 05/03' },
      ],
    })
    expect(d.headline).toEqual({ value: '4:50', unit: '/km' }) // o destaque segue sendo a faixa longa
    expect(d.explanation).toContain('Em atividades de 5 km ou mais: 4:50/km em 6,00 km')
    expect(d.explanation).toContain('Em atividades de 2 a 5 km: 4:30/km em 3,00 km')
    expect(d.subjectActivityIds).toHaveLength(2)
    expect(d.limitations.join(' ')).toContain('Cada faixa é comparada à parte')
  })
  it('só há faixa longa: card simples com o número, sem gráfico duplo', () => {
    const d = best(base.filter((a) => a.distanceMeters! >= 5000))!
    expect(d.chart).toBeUndefined()
    expect(d.headline.value).toBe('4:50')
    expect(d.explanation).not.toContain('2 a 5 km')
  })
  it('só há faixa curta: o destaque é o melhor de 2 a 5 km', () => {
    const d = best(base.filter((a) => a.distanceMeters! < 5000 && a.distanceMeters! >= 2000))!
    expect(d.chart).toBeUndefined()
    expect(d.headline.value).toBe('4:30')
    expect(d.explanation).toContain('Em atividades de 2 a 5 km')
    expect(d.explanation).not.toContain('5 km ou mais')
  })
  it('só atividades abaixo de 2 km: a cena não existe', () => {
    expect(best([r(1.5, 200, '2025-03-21'), r(1.2, 210, '2025-03-22')])).toBeUndefined()
  })
})

describe('rodapé das métricas que nunca usam esteira', () => {
  const withTreadmill = [
    act({ date: '2025-03-02T07:00:00', km: 8, timer: 2400, pace: 300, up: 50 }), act({ date: '2025-03-09T07:00:00', km: 6, timer: 1800, pace: 300, up: 40 }),
    act({ date: '2025-03-12T07:00:00', km: 10, timer: 3000, pace: 300, indoor: true }), act({ date: '2025-03-16T07:00:00', km: 7, timer: 2100, pace: 300, up: 60 }),
    act({ date: '2025-03-19T07:00:00', km: 5, timer: 1500, pace: 300, up: 30 }), act({ date: '2025-03-23T07:00:00', km: 9, timer: 2700, pace: 300, up: 70 }),
  ]
  const all = evaluateAll({ activities: withTreadmill, year: 2025, range: range(withTreadmill) })
  it('ritmo mais rápido e subida dizem "sem esteira" (a métrica as exclui), enquanto o total diz "com esteira"', () => {
    expect(all.find((d) => d.id === 'best-pace')!.evidence.indoor).toBe('excluida')
    expect(all.find((d) => d.id === 'elevation-total')!.evidence.indoor).toBe('excluida')
    expect(all.find((d) => d.id === 'total-distance')!.evidence.indoor).toBe('incluida')
  })
  it('sem nenhuma esteira no arquivo, não há o que dizer sobre esteira', () => {
    const none = withTreadmill.filter((a) => !a.indoor)
    const r = evaluateAll({ activities: none, year: 2025, range: range(none) })
    expect(r.find((d) => d.id === 'best-pace')!.evidence.indoor).toBe('nenhuma')
  })
})


// ---------- Fase 13, etapa 2: descobertas novas (docs/VISUAL_SYSTEM.md §18, docs/DATA_CONTRACT.md §13) ----------
describe('O ano em fichas (mosaico)', () => {
  const all = (a: Activity[], extra: object = {}) => evaluateAll({ activities: a, year: 2025, range: range(a), ...extra })
  const mosaic = (a: Activity[], extra: object = {}) => all(a, extra).find((d) => d.id === 'year-in-numbers')

  it('usa os mesmos números das cenas avulsas: distância, dias ativos, tempo e subida (calculados à mão)', () => {
    const d = mosaic(REF)!
    if (d.chart?.kind !== 'mosaic') throw new Error('gráfico errado')
    expect(d.chart.cells.map((c) => c.label)).toEqual(['DISTÂNCIA TOTAL', 'DIAS ATIVOS', 'TEMPO TOTAL', 'SUBIDA TOTAL'])
    expect(d.chart.cells.map((c) => c.value)).toEqual(['1.768', '156', '172,5', '14.560']) // 52×34 km · 156 dias · 52×11.940 s = 620.880 s · 52×280 m
    expect(d.chart.cells.map((c) => c.unit)).toEqual(['km', undefined, 'h', 'm'])
    const time = all(REF).find((x) => x.id === 'time-total')!
    expect(`${d.chart.cells[2]!.value} h`).toBe(`${time.headline.value} h`)
    const up = all(REF).find((x) => x.id === 'elevation-total')!
    expect(d.chart.cells[3]!.value).toBe(up.headline.value)
  })

  it('substitui as cenas avulsas de distância, tempo e subida, que seguem disponíveis como extras (sem repetir números)', () => {
    const r = run(REF, 2025)
    expect(ids(r)).toContain('year-in-numbers')
    for (const id of ['total-distance', 'time-total', 'elevation-total']) {
      expect(ids(r), id).not.toContain(id)
      expect(r.extras.map((e) => e.discovery.id), id).toContain(id)
      expect(r.extras.find((e) => e.discovery.id === id)!.reason).toContain('O ano em fichas')
    }
  })

  it('sem tempo ou sem subida, a ficha não existe (nunca vira zero); com menos de 3 totais, volta a cena avulsa de distância', () => {
    const noUp = REF.map((a) => ({ ...a, elevationGainMeters: undefined }))
    const d = mosaic(noUp)!
    if (d.chart?.kind !== 'mosaic') throw new Error('gráfico errado')
    expect(d.chart.cells.map((c) => c.label)).toEqual(['DISTÂNCIA TOTAL', 'DIAS ATIVOS', 'TEMPO TOTAL'])
    const few = schedule('2025-03-03', '2025-03-09', { 1: { km: 5, timer: 1800 }, 3: { km: 6, timer: 2000 } }) // 2 atividades
    expect(mosaic(few)).toBeUndefined()
    const r = run(few, 2025)
    expect(reasonOf(r, 'year-in-numbers')).toContain('menos de 3 totais')
    expect(ids(r)).toContain('total-distance')
  })

  it('o mosaico mantém o complemento ilustrativo de maratonas, rotulado', () => {
    const d = mosaic(REF)!
    expect(d.complement).toMatchObject({ key: 'distance-eq', tag: 'ILUSTRATIVO' })
    expect(d.limitations.join(' ')).toContain('maratona = 42,195 km')
  })
})

describe('Dias ativos, mês a mês (consistência)', () => {
  const cons = (a: Activity[], extra: object = {}) => evaluateAll({ activities: a, year: 2025, range: range(a), ...extra }).find((d) => d.id === 'consistency')
  it('sem o intervalo do arquivo, o período vai da 1ª à última atividade: janeiro e dezembro aparecem como parciais', () => {
    const d = cons(REF)!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect([d.chart.months[0]!.partial, d.chart.months[11]!.partial]).toEqual(['a partir de 02/01', 'até 30/12'])
  })

  it('um ponto por dia: janeiro de 2025 tem 13 dias ativos (4 terças, 5 quintas e 4 domingos) e a soma dos meses fecha com o total', () => {
    // O arquivo cobre o ano inteiro (sem isso, janeiro e dezembro seriam parciais: a 1ª atividade é 02/01 e a última 30/12).
    const d = cons(REF, { range: { firstDate: '2025-01-01T00:00:00', lastDate: '2025-12-31T23:00:00' } })!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect(d.chart.months).toHaveLength(12)
    expect(d.chart.months[0]!.activeDays).toEqual([2, 5, 7, 9, 12, 14, 16, 19, 21, 23, 26, 28, 30])
    expect(d.chart.months.reduce((s, m) => s + m.activeDays.length, 0)).toBe(156)
    expect(d.rawValue).toBe(156)
    expect(d.chart.months.every((m) => m.status === 'ok' && !m.partial)).toBe(true)
    expect(d.cardText).toContain('156 dias com atividade')
  })

  it('arquivo que começa em 10/03 e termina em 24/12: janeiro e fevereiro são "sem dados", março e dezembro são parciais e nunca destacados', () => {
    const acts = REF.filter((a) => a.startDate >= '2025-03-10T00:00:00' && a.startDate <= '2025-12-24T23:59:59')
    const d = evaluateAll({ activities: acts, year: 2025, range: { firstDate: '2025-03-10T07:00:00', lastDate: '2025-12-24T07:00:00' } }).find((x) => x.id === 'consistency')!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect(d.chart.months.slice(0, 2).map((m) => [m.status, m.activeDays.length])).toEqual([['outside-coverage', 0], ['outside-coverage', 0]])
    expect(d.chart.months[2]!.partial).toBe('a partir de 10/03')
    expect(d.chart.months[11]!.partial).toBe('até 24/12')
    expect(d.chart.highlight).toBeDefined()
    for (const m of d.chart.highlight!) expect([3, 12]).not.toContain(m)
    expect(d.limitations.join(' ')).toContain('"sem dados", não como zero')
    expect(d.limitations.join(' ')).toContain('mês parcial')
  })

  it('mês coberto pelo arquivo e sem atividade é zero verdadeiro (status ok), diferente de mês fora do arquivo', () => {
    const acts = [...schedule('2025-01-01', '2025-01-31', { 1: { km: 5, timer: 1800 }, 3: { km: 5, timer: 1800 } }), ...schedule('2025-03-01', '2025-03-31', { 1: { km: 5, timer: 1800 }, 3: { km: 5, timer: 1800 } })]
    const d = cons(acts)!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect(d.chart.months[1]).toMatchObject({ status: 'ok', activeDays: [] }) // fevereiro: dentro do arquivo, sem treino
    expect(d.chart.months[3]!.status).toBe('outside-coverage') // abril: fora
  })

  it('empate no topo: os dois meses são destacados e a frase diz que empataram (nunca escolhe um em silêncio)', () => {
    // Janeiro e março com os mesmos 8 dias ativos; fevereiro com 4.
    const mk = (m: string, days: number[]) => days.map((d) => act({ date: `2025-${m}-${String(d).padStart(2, '0')}T07:00:00`, km: 6, timer: 2000 }))
    const acts = [...mk('01', [2, 4, 6, 8, 10, 12, 14, 16]), ...mk('02', [3, 6, 9, 12]), ...mk('03', [1, 3, 5, 7, 9, 11, 13, 15])]
    const d = cons(acts, { range: { firstDate: '2025-01-01T00:00:00', lastDate: '2025-03-31T23:00:00' } })!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect(d.chart.highlight).toEqual([1, 3])
    expect(d.cardText).toContain('Mais dias ativos: janeiro e março, com 8 cada.')
  })

  it('três ou mais meses empatados no topo: sem líder claro, sem destaque e sem frase de "mais dias"', () => {
    const mk = (m: string) => [2, 4, 6, 8, 10].map((d) => act({ date: `2025-${m}-${String(d).padStart(2, '0')}T07:00:00`, km: 6, timer: 2000 }))
    const acts = [...mk('01'), ...mk('02'), ...mk('03'), ...[3, 9].map((d) => act({ date: `2025-04-0${d}T07:00:00`, km: 6, timer: 2000 }))]
    const d = cons(acts, { range: { firstDate: '2025-01-01T00:00:00', lastDate: '2025-04-30T23:00:00' } })!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect(d.chart.highlight).toBeUndefined()
    expect(d.cardText).not.toContain('Mais dias ativos')
  })

  it('sem destaque quando só há um mês completo', () => {
    const acts = schedule('2025-03-01', '2025-03-31', { 1: { km: 5, timer: 1800 }, 3: { km: 5, timer: 1800 }, 6: { km: 8, timer: 2400 } })
    const d = cons(acts)!
    if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
    expect(d.chart.highlight).toBeUndefined()
  })
})

// ---------- Fase 13, etapa 4: histórias de relações ----------
describe('Duas corridas iguais (par mais parecido)', () => {
  const twin = (a: Activity[], extra: object = {}) => evaluateAll({ activities: a, year: 2025, range: range(a), ...extra }).find((d) => d.id === 'twin-runs')
  /** 20 corridas de 3 km ou mais, todas bem diferentes entre si (distâncias de 3,0 a 12,5 km, ritmos de 5:00 a 7:00). */
  const spread = Array.from({ length: 20 }, (_, i) => act({ date: `2025-03-${String(1 + i).padStart(2, '0')}T07:00:00`, km: 3 + i * 0.5, timer: Math.round((3 + i * 0.5) * (300 + i * 21)), pace: 300 + i * 21 }))

  it('acha o par de 15,01 km a 5:06/km em dias diferentes, calculado à mão (288 dias de diferença)', () => {
    const a = [...spread, act({ date: '2025-01-10T07:00:00', km: 15.01, timer: 4594, pace: 306 }), act({ date: '2025-10-24T07:00:00', km: 15.01, timer: 4594, pace: 306 })]
    const d = twin(a)!
    expect(d.title).toBe('Duas corridas iguais')
    expect(d.chart).toEqual({ kind: 'twins', a: { date: '10 de janeiro', distance: '15,01', pace: '5:06/km' }, b: { date: '24 de outubro', distance: '15,01', pace: '5:06/km' }, gapText: '287 dias entre as duas' })
    expect(d.rawValue).toBe(287) // 10/01 → 24/10: 21 + 28 + 31 + 30 + 31 + 30 + 31 + 31 + 30 + 24 = 287
    expect(d.explanation).toContain('15,01 km a 5:06/km nas duas')
    expect(d.subjectActivityIds).toHaveLength(2)
  })
  it('quase iguais (até 1% na distância e 3 s/km no ritmo) mudam o título e mostram os dois valores', () => {
    const a = [...spread, act({ date: '2025-01-10T07:00:00', km: 10.0, timer: 3000, pace: 300 }), act({ date: '2025-06-02T07:00:00', km: 10.05, timer: 3015, pace: 302 })]
    const d = twin(a)!
    expect(d.title).toBe('Duas corridas quase iguais')
    expect(d.explanation).toContain('10,00 km a 5:00/km')
    expect(d.explanation).toContain('10,05 km a 5:02/km')
    expect(d.score).toBeLessThan(80)
  })
  it('dois treinos no mesmo dia não formam par; sem par dentro dos limites a cena não existe, com motivo', () => {
    const sameDay = [...spread, act({ date: '2025-05-01T07:00:00', km: 10, timer: 3000, pace: 300 }), act({ date: '2025-05-01T18:00:00', km: 10, timer: 3000, pace: 300 })]
    expect(twin(sameDay)).toBeUndefined()
    const far = [...spread, act({ date: '2025-05-01T07:00:00', km: 10, timer: 3000, pace: 300 }), act({ date: '2025-05-08T07:00:00', km: 10.2, timer: 3060, pace: 306 })] // 2% e 6 s
    const r = selectDiscoveries({ activities: far, year: 2025, range: range(far), maxCore: 20 })
    expect(reasonOf(r, 'twin-runs')).toContain('nenhum par')
  })
  it('dados mínimos: menos de 20 corridas de 3 km ou mais, ou recorte multiesporte, não geram a cena', () => {
    const few = spread.slice(0, 12)
    expect(reasonOf(selectDiscoveries({ activities: few, year: 2025, range: range(few), maxCore: 20 }), 'twin-runs')).toContain('mínimo 20')
    const mixed = [...spread, act({ date: '2025-06-01T07:00:00', type: 'ride', km: 20, timer: 3000, pace: 150 })]
    expect(reasonOf(selectDiscoveries({ activities: mixed, year: 2025, range: range(mixed), scope: 'all', maxCore: 20 }), 'twin-runs')).toContain('mistura modalidades')
  })
  it('corridas curtas (menos de 3 km) e sem ritmo nunca entram no par', () => {
    const a = [...spread, act({ date: '2025-01-10T07:00:00', km: 2, timer: 600, pace: 300 }), act({ date: '2025-02-10T07:00:00', km: 2, timer: 600, pace: 300 }), act({ date: '2025-04-10T07:00:00', km: 8, timer: 2400 }), act({ date: '2025-05-10T07:00:00', km: 8, timer: 2400 })]
    expect(twin(a)).toBeUndefined()
  })
})

describe('De 100 em 100 corridas (régua de marcos)', () => {
  const ruler = (a: Activity[]) => evaluateAll({ activities: a, year: 2025, range: range(a) }).find((d) => d.id === 'count-ruler')
  /** Uma corrida por dia a partir de 2025-01-01: a n-ésima corrida cai no dia n do ano. */
  const daily = (n: number) => Array.from({ length: n }, (_, i) => act({ date: `${addDaysKey('2025-01-01', i)}T07:00:00`, km: 5, timer: 1800 }))

  it('314 corridas, uma por dia: marcos de 100 em 100 caem nos dias 100, 200 e 300 (10/04, 19/07 e 27/10)', () => {
    const d = ruler(daily(314).filter((a) => a.startDate < '2026'))!
    expect(d.chart).toMatchObject({ kind: 'ruler', marks: [{ label: '100ª', day: '2025-04-10' }, { label: '200ª', day: '2025-07-19' }, { label: '300ª', day: '2025-10-27' }] })
    expect(d.title).toBe('De 100 em 100 corridas')
    expect(d.explanation).toContain('100ª em 10 de abril')
    expect(d.explanation).toContain('passaram 100 dias') // 10/04 → 19/07 = 100 dias; 19/07 → 27/10 = 100 dias
    expect(d.rawValue).toBe(314)
  })
  it('o passo é o maior que dá pelo menos 3 marcos: 80 corridas → de 25 em 25; 35 corridas → de 10 em 10', () => {
    expect((ruler(daily(80))!.chart as { marks: { label: string }[] }).marks.map((m) => m.label)).toEqual(['25ª', '50ª', '75ª'])
    expect((ruler(daily(35))!.chart as { marks: { label: string }[] }).marks.map((m) => m.label)).toEqual(['10ª', '20ª', '30ª'])
  })
  it('corridas do mesmo dia contam como uma, e menos de 30 corridas não geram a régua', () => {
    const twoPerDay = daily(40).flatMap((a) => [a, act({ date: a.startDate.replace('T07', 'T18'), km: 3, timer: 1000 })])
    const d = ruler(twoPerDay)!
    expect(d.rawValue).toBe(40) // 80 atividades, 40 dias
    expect(ruler(daily(29))).toBeUndefined()
  })
})

describe('O longão e o dia da semana', () => {
  it('conta só gravações de 10 km ou mais (9,99 km fica de fora; 10,0 km entra); 6 km + 4 km no mesmo dia não formam um longão', () => {
    // 10 sábados com 10,0 km; 5 quartas com 9,99 km (não contam); 2 quintas com 6 + 4 km em gravações separadas (não contam)
    const sat = schedule('2025-03-01', '2025-05-03', { 5: { km: 10, timer: 3400 } })
    const wed = schedule('2025-03-05', '2025-04-02', { 2: { km: 9.99, timer: 3400 } })
    const thu = ['2025-03-06', '2025-03-13'].flatMap((d) => [act({ date: `${d}T07:00:00`, km: 6, timer: 2000 }), act({ date: `${d}T18:00:00`, km: 4, timer: 1400 })])
    const a = [...sat, ...wed, ...thu].sort((x, y) => x.startDate.localeCompare(y.startDate))
    const d = evaluateAll({ activities: a, year: 2025, range: range(a) }).find((x) => x.id === 'long-run-weekday')!
    expect(d.chart).toMatchObject({ kind: 'week', counts: [0, 0, 0, 0, 0, 10, 0], highlight: 5 })
    expect(d.rawValue).toBe(10)
    expect(d.limitations.join(' ')).toContain('numa só atividade')
  })
  it('cita o ritmo só quando o dia líder também é o de ritmo médio mais rápido (com 15 atividades ou mais por dia)', () => {
    const fast = [
      ...schedule('2025-02-01', '2025-06-14', { 5: { km: 12, timer: 3600 } }), // sábados a 5:00/km
      ...schedule('2025-02-04', '2025-06-10', { 1: { km: 5, timer: 1800 } }), // terças a 6:00/km
      ...schedule('2025-02-06', '2025-06-12', { 3: { km: 5, timer: 1900 } }), // quintas a 6:20/km
    ]
    const d = evaluateAll({ activities: fast, year: 2025, range: range(fast) }).find((x) => x.id === 'long-run-weekday')!
    expect(d.explanation).toContain('mais rápido (5:00/km)')
    const slow = [
      ...schedule('2025-02-01', '2025-06-14', { 5: { km: 12, timer: 4800 } }), // sábados a 6:40/km
      ...schedule('2025-02-04', '2025-06-10', { 1: { km: 5, timer: 1500 }, 3: { km: 5, timer: 1600 } }), // terças e quintas mais rápidas
    ]
    const d2 = evaluateAll({ activities: slow, year: 2025, range: range(slow) }).find((x) => x.id === 'long-run-weekday')!
    expect(d2.explanation).not.toContain('ritmo médio')
  })
  it('dados mínimos: menos de 10 corridas longas, nenhum dia com 40%, empate ou recorte multiesporte não geram a cena', () => {
    const r = (a: Activity[], scope?: 'all') => selectDiscoveries({ activities: a, year: 2025, range: range(a), scope, maxCore: 20 })
    expect(reasonOf(r(schedule('2025-03-01', '2025-04-12', { 5: { km: 12, timer: 4000 } })), 'long-run-weekday')).toContain('mínimo 10')
    const spreadOut = schedule('2025-03-03', '2025-05-30', { 0: { km: 12, timer: 4000 }, 1: { km: 12, timer: 4000 }, 2: { km: 12, timer: 4000 }, 3: { km: 12, timer: 4000 }, 4: { km: 12, timer: 4000 } })
    expect(reasonOf(r(spreadOut), 'long-run-weekday')).toMatch(/40%|empate/)
    const mixed = [...schedule('2025-03-01', '2025-06-01', { 5: { km: 12, timer: 4000 } }), act({ date: '2025-03-04T07:00:00', type: 'ride', km: 30, timer: 4000 })]
    expect(reasonOf(r(mixed, 'all'), 'long-run-weekday')).toContain('mistura modalidades')
  })
})

describe('Manhã ou tarde? (ritmo por período do dia)', () => {
  const at = (hour: string, n: number, km: number, timer: number, from: string) => Array.from({ length: n }, (_, i) => act({ date: `${addDaysKey(from, i * 2)}T${hour}`, km, timer }))
  const pace = (a: Activity[]) => evaluateAll({ activities: a, year: 2025, range: range(a) }).find((d) => d.id === 'day-period-pace')

  it('compara os dois períodos com mais corridas: manhã 20 × 5:40/km e noite 18 × 6:10/km (tempo ÷ distância, à mão)', () => {
    const a = [...at('06:30:00', 20, 10, 3400, '2025-02-01'), ...at('19:00:00', 18, 8, 2960, '2025-02-02')]
    const d = pace(a)!
    expect(d.title).toBe('Manhã ou noite?')
    expect(d.chart).toEqual({ kind: 'duo', rows: [{ label: 'MANHÃ', value: '5:40', unit: '/km', detail: '20 gravações' }, { label: 'NOITE', value: '6:10', unit: '/km', detail: '18 gravações' }] })
    expect(d.rawValue).toBe(30) // 6:10 − 5:40
    expect(d.explanation).toContain('De manhã o ritmo médio foi 5:40/km (20 gravações), 30 s/km mais rápido que à noite')
    expect(d.limitations.join(' ')).toContain('não mostra que o horário muda o ritmo')
  })
  it('diferença menor que 10 s/km é dita como "quase igual" (empate não vira vencedor)', () => {
    const a = [...at('06:30:00', 20, 10, 3400, '2025-02-01'), ...at('15:00:00', 20, 10, 3440, '2025-02-02')] // 5:40 × 5:44
    const d = pace(a)!
    expect(d.explanation).toContain('quase igual')
    expect(d.explanation).toContain('Diferença de 4 s/km')
  })
  it('só entram períodos com 15 corridas ou mais; com menos de 2 deles a cena não existe, com motivo', () => {
    const a = [...at('06:30:00', 20, 10, 3400, '2025-02-01'), ...at('19:00:00', 14, 8, 2960, '2025-02-02')]
    expect(pace(a)).toBeUndefined()
    expect(reasonOf(selectDiscoveries({ activities: a, year: 2025, range: range(a), maxCore: 20 }), 'day-period-pace')).toContain('menos de 2 períodos')
  })
  it('recorte multiesporte não compara ritmo entre esportes', () => {
    const a = [...at('06:30:00', 20, 10, 3400, '2025-02-01'), ...at('19:00:00', 18, 8, 2960, '2025-02-02'), act({ date: '2025-06-01T07:00:00', type: 'ride', km: 30, timer: 4000 })]
    expect(reasonOf(selectDiscoveries({ activities: a, year: 2025, range: range(a), scope: 'all', maxCore: 20 }), 'day-period-pace')).toContain('mistura modalidades')
  })
})

describe('As pontas do relógio', () => {
  const clock = (a: Activity[]) => evaluateAll({ activities: a, year: 2025, range: range(a) }).find((d) => d.id === 'clock-edges')
  const base = Array.from({ length: 24 }, (_, i) => act({ date: `2025-03-${String(1 + i).padStart(2, '0')}T07:30:00`, km: 8, timer: 2800 }))

  it('mais cedo 04:49 e mais tarde 21:23, com data e distância; empate no horário fica com a atividade mais antiga', () => {
    const a = [...base, act({ date: '2025-05-24T04:49:10', km: 1.5, timer: 600 }), act({ date: '2025-06-24T04:49:50', km: 9, timer: 3000 }), act({ date: '2025-04-05T21:23:00', km: 6, timer: 2000 })]
    const d = clock(a)!
    expect(d.headline).toEqual({ value: '04:49', unit: 'corrida mais cedo' })
    expect(d.chart).toEqual({ kind: 'clock', markers: [{ label: 'MAIS CEDO', time: '04:49', minutes: 289, detail: '24 de maio · 1,50 km' }, { label: 'MAIS TARDE', time: '21:23', minutes: 1283, detail: '5 de abril · 6,00 km' }] })
    expect(d.explanation).toContain('começou às 04:49, em 24 de maio (1,50 km)')
    expect(d.title).toBe('Às 04:49 você já estava correndo')
    expect(d.explanation).toContain('Antes das 6h houve 2 gravações, em 2 dias.')
  })
  it('sem horário real (tudo 00:00:00), com janela menor que 2 h ou com menos de 20 atividades a cena não existe', () => {
    const noTime = base.map((a) => ({ ...a, startDate: a.startDate.slice(0, 10) + 'T00:00:00' }))
    expect(clock(noTime)).toBeUndefined()
    expect(clock(base)).toBeUndefined() // todas às 07:30
    expect(clock([...base.slice(0, 10), act({ date: '2025-05-24T04:49:00', km: 5, timer: 1800 }), act({ date: '2025-06-01T21:00:00', km: 5, timer: 1800 })])).toBeUndefined() // 12 atividades
  })
})

describe('Corrida a corrida (distância × ritmo)', () => {
  const sc = (a: Activity[], extra: object = {}) => evaluateAll({ activities: a, year: 2025, range: range(a), ...extra }).find((d) => d.id === 'distance-pace-scatter')
  /** 40 corridas em que quanto mais longa, mais rápida: ritmo = 400 − 10 × km (correlação −1, à mão). */
  const rising = Array.from({ length: 40 }, (_, i) => { const km = 2 + i * 0.5; const p = 400 - 10 * km; return act({ date: `${addDaysKey('2025-02-01', i)}T07:00:00`, km, timer: Math.round(km * p), pace: p }) })

  it('correlação −1: "as mais longas tenderam a ser mais rápidas", com a mais rápida (21,5 km) e a mais longa nos realces', () => {
    const d = sc(rising)!
    expect(d.title).toBe('Corrida a corrida')
    expect(d.explanation).toContain('mais longas tenderam a ser mais rápidas (correlação −1,00)')
    expect(d.subjectActivityIds).toBeUndefined() // realces são só legenda: não disputam a atividade com outras cenas
    if (d.chart?.kind !== 'scatter') throw new Error('gráfico errado')
    expect(d.chart.points).toHaveLength(40)
    expect(d.chart.points[0]).toEqual({ km: 2, pace: 380 })
    // a corrida mais rápida (≥ 2 km) é a mais longa (21,5 km a 400 − 10 × 21,5 = 185 s/km): um só realce
    expect(d.chart.highlights).toHaveLength(1)
    expect(d.chart.highlights[0]!.label).toBe('mais rápida: 3:05/km em 21,50 km')
    expect(d.rawValue).toBe(40)
  })
  it('correlação +1 vira "mais lentas"; sem relação clara (|r| < 0,3) a frase diz exatamente isso', () => {
    const slower = rising.map((a) => { const km = a.distanceMeters! / 1000; const p = 200 + 10 * km; return { ...a, averagePaceSecondsPerKm: p, timerTimeSeconds: Math.round(km * p) } })
    expect(sc(slower)!.explanation).toContain('mais lentas (correlação 1,00)')
    // pares alternados que cancelam a relação: correlação exatamente 0
    const flat = rising.map((a, i) => ({ ...a, averagePaceSecondsPerKm: 300 + (i % 2 === 0 ? 20 : -20) * (Math.floor(i / 2) % 2 === 0 ? 1 : -1) }))
    expect(sc(flat)!.explanation).toContain('não mostraram relação clara')
  })
  it('dados mínimos: menos de 30 corridas, ritmo constante ou recorte multiesporte não geram o gráfico', () => {
    const r = (a: Activity[], scope?: 'all') => selectDiscoveries({ activities: a, year: 2025, range: range(a), scope, maxCore: 20 })
    expect(reasonOf(r(rising.slice(0, 20)), 'distance-pace-scatter')).toContain('mínimo 30')
    expect(reasonOf(r(rising.map((a) => ({ ...a, distanceMeters: 5000, averagePaceSecondsPerKm: 300 }))), 'distance-pace-scatter')).toContain('sem variação')
    expect(reasonOf(r([...rising, act({ date: '2025-08-01T07:00:00', type: 'ride', km: 30, timer: 4000, pace: 140 })], 'all'), 'distance-pace-scatter')).toContain('mistura modalidades')
  })
  it('o texto não explica a causa e as limitações dizem isso', () => {
    const d = sc(rising)!
    expect([d.title, d.explanation, d.cardText ?? ''].join(' ')).not.toMatch(/porque|devido|causa d|melhorou|piorou/i)
    expect(d.limitations.join(' ')).toContain('não explica o porquê')
  })
})

describe('Seu esporte principal (modalidades)', () => {
  const mk = (type: 'run' | 'ride' | 'walk', n: number, from = 0) => Array.from({ length: n }, (_, i) => act({ date: `2025-04-${String(1 + from + i).padStart(2, '0')}T07:00:00`, type, km: 8, timer: 2400 }))
  const sport = (a: Activity[], scope: 'all' | 'running' = 'all') => evaluateAll({ activities: a, year: 2025, range: range(a), scope }).find((d) => d.id === 'main-sport')

  it('mais de uma modalidade: conta dias com atividade em cada uma, com a principal em destaque', () => {
    const d = sport([...mk('run', 12), ...mk('ride', 8, 12)])!
    if (d.chart?.kind !== 'daypart') throw new Error('gráfico errado')
    expect(d.chart.labels).toEqual(['Corrida', 'Ciclismo'])
    expect(d.chart.counts).toEqual([12, 8])
    expect(d.chart.highlight).toBe(0)
    expect(d.headline.value).toBe('Corrida')
    expect(d.explanation).toContain('12 dos 20 dias com atividade (60%)')
    expect(d.evidence.scope).toBe('Todas as modalidades (total multiesportivo)')
    expect(d.limitations.join(' ')).toContain('não distância nem tempo')
  })

  it('um dia com duas modalidades conta em cada uma; o aviso diz que as barras não somam os dias', () => {
    const d = sport([...mk('run', 5), ...mk('ride', 5)])! // os mesmos 5 dias
    if (d.chart?.kind !== 'daypart') throw new Error('gráfico errado')
    expect(d.chart.counts).toEqual([5, 5])
    expect(d.explanation).toContain('5 dos 5 dias')
    expect(d.limitations.join(' ')).toContain('não somam o total de dias ativos')
  })

  it('só existe com 2 ou mais modalidades de verdade: uma só, ou menos de 3 dias na segunda, não geram a cena', () => {
    expect(sport(mk('run', 12), 'running')).toBeUndefined()
    const r = (a: Activity[]) => selectDiscoveries({ activities: a, year: 2025, range: range(a), scope: 'all', maxCore: 20 })
    expect(reasonOf(r(mk('run', 12)), 'main-sport')).toContain('uma só modalidade')
    expect(reasonOf(r([...mk('run', 12), ...mk('walk', 2, 12)]), 'main-sport')).toContain('menos de 3 dias')
  })

  it('o recorte padrão (só corrida) nunca mostra modalidade de outro esporte', () => {
    const a = [...mk('run', 12), ...mk('ride', 8, 12)]
    expect(ids(selectDiscoveries({ activities: a, year: 2025, range: range(a), maxCore: 20 }))).not.toContain('main-sport')
  })
})

describe('histórias humanas (docs/DATA_CONTRACT.md §13)', () => {
  const one = (a: Activity[], id: string, year = 2025) => evaluateAll({ activities: a, year, range: range(a) }).find((d) => d.id === id)
  const filler = (n = 24, from = '2025-03-01', extra: object = {}) => Array.from({ length: n }, (_, i) => act({ date: `${addDaysKey(from, i)}T07:30:00`, km: 8, timer: 2800, ...extra }))

  it('"Um sábado em três partes": o dia com mais gravações, horários e distâncias reais, soma de 28,5 km', () => {
    // 18/10/2025 é sábado: 2,5 + 16 + 10 = 28,5 km.
    const a = [...filler(), act({ date: '2025-10-18T06:46:00', km: 2.5, timer: 900 }), act({ date: '2025-10-18T07:03:00', km: 16, timer: 5400 }), act({ date: '2025-10-18T08:41:00', km: 10, timer: 3500 })]
    const d = one(a, 'busy-day')!
    expect(d.title).toBe('Um sábado em três partes')
    expect(d.headline).toEqual({ value: '28,5', unit: 'km no dia' })
    expect(d.chart).toMatchObject({ kind: 'parts', total: '28,5 km', rows: [{ time: '06:46', km: '2,5' }, { time: '07:03', km: '16,0' }, { time: '08:41', km: '10,0' }] })
    expect(d.explanation).toContain('às 06:46 (2,5 km), às 07:03 (16,0 km) e às 08:41 (10,0 km)')
    expect(d.limitations.join(' ')).toContain('em partes')
    expect(d.subjectActivityIds).toHaveLength(3)
  })
  it('"Uma terça-feira…" no feminino; com só 2 gravações no dia, sem horário real ou com mais de 6, não existe', () => {
    const tue = [...filler(), ...['06:00:00', '12:00:00', '18:00:00'].map((h) => act({ date: `2025-10-21T${h}`, km: 5, timer: 1800 }))]
    expect(one(tue, 'busy-day')!.title).toBe('Uma terça-feira em três partes')
    expect(one([...filler(), act({ date: '2025-10-18T06:00:00', km: 5, timer: 1800 }), act({ date: '2025-10-18T12:00:00', km: 5, timer: 1800 })], 'busy-day')).toBeUndefined()
    expect(one(tue.map((x) => ({ ...x, startDate: x.startDate.slice(0, 10) + 'T00:00:00' })), 'busy-day')).toBeUndefined()
  })

  it('"O ano começou com 20,0 km": primeira e última corrida, 346 dias entre as duas', () => {
    const a = [act({ date: '2025-01-03T06:56:00', km: 20, timer: 7000 }), ...filler(10, '2025-03-01'), act({ date: '2025-12-15T19:59:00', km: 5.2, timer: 1800 })]
    const d = one(a, 'year-bookends')!
    expect(d.title).toBe('O ano começou com 20,0 km')
    expect(d.chart).toMatchObject({ kind: 'bookends', gapText: '346 dias entre as duas' })
    const m = (d.chart as any).markers
    expect(m[0]).toMatchObject({ label: 'PRIMEIRA', big: '20,0 km', detail: '3 de janeiro · 06:56' })
    expect(m[1]).toMatchObject({ label: 'ÚLTIMA ATÉ AGORA', big: '5,2 km', detail: '15 de dezembro · 19:59' })
    expect(m[0].pos).toBeCloseTo(2 / 364, 5)
    expect(m[1].pos).toBeCloseTo(348 / 364, 5)
    // arquivo que começa depois de 7 de janeiro: a primeira do ano pode estar fora dos dados
    expect(one([...filler(10, '2025-03-01'), act({ date: '2025-12-15T19:59:00', km: 5.2, timer: 1800 })], 'year-bookends')).toBeUndefined()
  })

  it('"Feriado também é dia de correr": só feriados nacionais de data fixa, soma por dia, mínimo de 2', () => {
    const a = [...filler(), act({ date: '2025-04-21T08:00:00', km: 13, timer: 4300 }), act({ date: '2025-05-01T09:00:00', km: 5, timer: 1800 }), act({ date: '2025-05-01T18:00:00', km: 2, timer: 700 })]
    const d = one(a, 'holidays')!
    expect(d.headline).toEqual({ value: '2', unit: 'feriados com corrida' })
    expect(d.chart).toMatchObject({ kind: 'holidays', rows: [{ name: 'Tiradentes', date: '21 de abril', km: '13,0 km' }, { name: 'Dia do Trabalho', date: '1 de maio', km: '7,0 km' }] })
    expect(d.limitations.join(' ')).toContain('Carnaval')
    expect(one([...filler(), act({ date: '2025-04-21T08:00:00', km: 13, timer: 4300 })], 'holidays')).toBeUndefined()
    // Consciência Negra só vale a partir de 2024
    const b = [...filler(24, '2023-03-01'), act({ date: '2023-11-20T08:00:00', km: 6, timer: 2000 }), act({ date: '2023-12-25T08:00:00', km: 6, timer: 2000 })]
    expect(one(b, 'holidays', 2023)).toBeUndefined()
  })

  it('passos estimados: cadência média × tempo cronometrado, rotulados como estimativa', () => {
    // 24 corridas de 3.000 s a 160 passos/min = 8.000 passos cada = 192.000.
    const a = filler(24, '2025-03-01', { cad: 160 }).map((x) => ({ ...x, timerTimeSeconds: 3000 }))
    const d = one(a, 'steps-estimate')!
    expect(d.headline).toEqual({ value: '192.000', unit: 'passos, estimados' })
    expect(d.rawValue).toBe(192000)
    expect(d.explanation).toContain('Não é a contagem do relógio')
    // acima de 1 milhão: 24 × (170 × 30.000 / 60 = 85.000) = 2.040.000
    const big = filler(24, '2025-03-01', { cad: 170 }).map((x) => ({ ...x, timerTimeSeconds: 30000 }))
    expect(one(big, 'steps-estimate')!.headline).toEqual({ value: '2,04', unit: 'milhão de passos, estimados' })
    // sem cadência em mais da metade, ou poucas atividades: não existe; nunca vira zero
    expect(one(filler(24), 'steps-estimate')).toBeUndefined()
    expect(one(filler(10, '2025-03-01', { cad: 160 }), 'steps-estimate')).toBeUndefined()
  })

  it('"Em 3 de cada 10 dias, mais de uma gravação": 10 de 40 dias, abaixo de 20% ou com menos de 30 dias não existe', () => {
    const days = filler(40)
    const withSecond = (n: number) => [...days, ...days.slice(0, n).map((x) => act({ date: `${x.startDate.slice(0, 10)}T18:00:00`, km: 3, timer: 1100 }))]
    const d = one(withSecond(10), 'split-days')!
    expect(d.title).toBe('Em 3 de cada 10 dias, mais de uma gravação') // 25% → arredonda 2,5 para 3
    expect(d.headline).toEqual({ value: '25%', unit: 'dos dias com mais de uma gravação' })
    expect(d.chart).toMatchObject({ kind: 'splitdays', total: 40, rows: [{ label: '1 gravação', days: 30, multi: false }, { label: '2 gravações', days: 10, multi: true }] })
    expect(one(withSecond(4), 'split-days')).toBeUndefined() // 10%
    expect(one(filler(20), 'split-days')).toBeUndefined()
  })
})

describe('marco de 2.000 km (uma casa por quilômetro)', () => {
  const find = (r: DiscoveryResult, id: string) => r.sequence.find((d) => d.id === id)
  // Uma corrida de 30 km a cada 2 dias a partir de 01/01/2025. Dia do ano da corrida i = 2(i-1)+1.
  const every2 = (count: number, km: number): Activity[] =>
    Array.from({ length: count }, (_, i) => act({ date: `${addDays('2025-01-01', i * 2)}T07:00:00`, km, timer: km * 360 }))

  it('70 corridas de 30 km: o marco cai na 67ª (66 × 30 = 1.980; 67 × 30 = 2.010) e os meses somam exatamente 2.000', () => {
    const acts = every2(70, 30)
    const d = find(run(acts, 2025), 'km-grid')!
    expect(d).toBeDefined()
    expect(d.rawValue).toBe(2_000_000)
    expect(d.headline.value).toBe('2.000')
    if (d.chart?.kind !== 'kmgrid') throw new Error('gráfico esperado: kmgrid')
    // Jan: corridas 1–16 (480 km); fev: 17–30 (420); mar: 31–45 (450); abr: 46–60 (450); mai: 61–66 (180) + 20 km da 67ª.
    expect(d.chart.months).toEqual([
      { label: 'jan', km: 480 }, { label: 'fev', km: 420 }, { label: 'mar', km: 450 }, { label: 'abr', km: 450 }, { label: 'mai', km: 200 },
    ])
    expect(d.chart.cells).toBe(2000)
    expect(d.explanation).toContain('67ª')
    expect(d.subjectActivityIds).toEqual([acts[66]!.id])
  })

  it('exatamente 2.000 km na última corrida (40 × 50 km) conta o marco e a casa final', () => {
    const d = find(run(every2(40, 50), 2025), 'km-grid')!
    expect(d.rawValue).toBe(2_000_000)
    expect(d.explanation).toContain('40ª')
  })

  it('1.995 km (399 × 5 km) não gera o marco: nada de arredondar para 2.000', () => {
    const r = run(every2(399, 5), 2025)
    expect(find(r, 'km-grid')).toBeUndefined()
    expect(reasonOf(r, 'km-grid')).toContain('abaixo de 2.000 km')
  })

  it('o marco usa só o recorte escolhido: corrida de 1.990 km mais 20 km de bicicleta não conta', () => {
    const runs = every2(199, 10)
    const ride = act({ date: '2025-12-30T08:00:00', km: 20, timer: 3600, type: 'ride' })
    const r = run([...runs, ride], 2025, { scope: 'run' })
    expect(find(r, 'km-grid')).toBeUndefined()
  })
})
