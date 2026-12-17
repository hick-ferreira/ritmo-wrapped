/** Perfis sintéticos (docs/DATA_CONTRACT.md §14). Valores de referência derivados à mão nos comentários. */
import { describe, it, expect } from 'vitest'
import type { Activity } from '../../domain/activities/types'
import { act } from '../fixtures/make'
import { selectDiscoveries, ROLE_ORDER, type DiscoveryResult } from '../../domain/discoveries'
import { addDays, weekdayIndex, dayKey } from '../../utils/dates'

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
    const total = get('total-distance')!
    expect(total.rawValue).toBe(1_768_000) // 52 × (8 + 10 + 16) = 1768 km
    expect(total.headline).toEqual({ value: '1.768', unit: 'km' })
    expect(total.evidence).toMatchObject({ activitiesUsed: 156, activitiesExcluded: 0 })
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
    expect(reasonOf(r, 'weekday-habit')).toContain('empate') // 3 dias com 52 cada
    expect(reasonOf(r, 'day-streak')).toBeDefined() // nenhum dia seguido
    expect(reasonOf(r, 'pace-evolution')).toContain('pequena demais') // ritmo constante: sem "melhora" inventada
    expect(reasonOf(r, 'year-over-year')).toContain('não comparável') // sem 2024
  })
  it('equivalência: 1.768 km ÷ 42,195 = 41,9 maratonas, rotulada como ilustrativa', () => {
    const e = get('equivalence')!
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
    expect(reasonOf(r, 'weekday-habit')).toContain('menos de 20')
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
  it('hábito real: 12 de 20 corridas às segundas → "segunda-feira é o seu dia" com 60%', () => {
    const a = [
      ...schedule('2025-02-03', '2025-04-21', { 0: { km: 8, timer: 2880 } }), // 12 segundas (03/02 … 21/04)
      ...['2025-02-05', '2025-02-12', '2025-02-19', '2025-02-26', '2025-03-05', '2025-03-12', '2025-03-19', '2025-03-26'].map((d) => act({ date: `${d}T07:00:00`, km: 8, timer: 2880 })), // 8 quartas
    ]
    const r = run(a.sort((x, y) => x.startDate.localeCompare(y.startDate)), 2025)
    const w = r.sequence.find((d) => d.id === 'weekday-habit')
    expect(w?.title).toBe('Segunda-feira é o seu dia')
    expect(w?.explanation).toContain('60%')
    expect(r.sequence.length).toBeGreaterThan(0)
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
    // Evolução de ritmo válida (300 → 285) em um ano que já tem as 2 cenas de "ritmo": mês e comparação anual.
    const before = [act({ date: '2023-12-15T07:00:00', km: 5, timer: 1800 })]
    const y24 = schedule('2024-01-01', '2024-12-31', { 2: { km: 10, timer: 3000 } })
    const y25 = [...schedule('2025-01-01', '2025-06-30', { 2: { km: 10, timer: 3000 } }), ...schedule('2025-07-01', '2025-12-31', { 2: { km: 10, timer: 2850 } })]
    const r = selectDiscoveries({ activities: [...before, ...y24, ...y25], year: 2025, range: { firstDate: '2023-12-15T07:00:00', lastDate: '2025-12-31T07:00:00' } })
    const extra = r.extras.find((e) => e.discovery.id === 'pace-evolution')
    expect(r.sequence.map((d) => d.id), 'o cenário precisa deixar a evolução de ritmo de fora para o teste valer').not.toContain('pace-evolution')
    expect(extra).toBeDefined()
    expect(extra!.reason).toMatch(/limite|pontuação/)
    expect(r.sequence.map((d) => d.id)).not.toContain(extra!.discovery.id)
    for (const e of r.extras) expect(r.discarded.some((x) => x.id === e.discovery.id && x.reason === e.reason)).toBe(true)
    expect(r.extras.every((e) => !/redundante|mesma atividade/.test(e.reason))).toBe(true)
  })
  it('esteira: incluída por padrão com ressalva; excluir muda totais e some a ressalva', () => {
    const a = [
      ...schedule('2025-01-01', '2025-03-31', { 1: { km: 10, timer: 3300 }, 4: { km: 8, timer: 2640, indoor: true } }),
    ]
    const withI = run(a, 2025).sequence.find((d) => d.id === 'total-distance')!
    const noI = run(a, 2025, { includeIndoor: false }).sequence.find((d) => d.id === 'total-distance')!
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
      const plan: Plan = Object.fromEntries([weekday, ...others].map((w) => [w, { km: 5, timer: 1800 }]))
      // mais corridas no dia líder: duas semanas por uma nas demais
      const lead = schedule('2025-02-03', '2025-06-30', { [weekday]: { km: 5, timer: 1800 } })
      const rest = schedule('2025-02-03', '2025-06-30', Object.fromEntries(others.map((w) => [w, { km: 5, timer: 1800 }])))
      void plan
      return [...lead, ...rest.filter((_, i) => i % 3 === 0)].sort((x, y) => x.startDate.localeCompare(y.startDate))
    }
    const thu = run(mk(3, [1, 5]), 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'weekday-habit')!
    expect(thu.explanation).toContain('na quinta-feira')
    const sat = run(mk(5, [1, 3]), 2025, { maxCore: 20 }).sequence.find((d) => d.id === 'weekday-habit')!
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
