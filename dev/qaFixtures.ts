/**
 * DADOS SINTÉTICOS DE QA VISUAL — somente desenvolvimento. Nunca misturar com dados importados
 * e nunca exibir na experiência real (CLAUDE.md, regra 2). Valores inventados para forçar
 * composições, textos longos e números extremos.
 */
import type { Activity } from '../domain/activities/types'
import { addDays, weekdayIndex } from '../utils/dates'

let seq = 0
type Spec = { km: number; timer: number; pace?: number; up?: number; hour?: string; indoor?: boolean; cad?: number; type?: Activity['normalizedType'] }

function mk(date: string, s: Spec): Activity {
  seq++
  return {
    id: `qa-${seq}`, source: 'garmin-csv', normalizedType: s.type ?? 'run', startDate: `${date}T${s.hour ?? '07:00:00'}`,
    distanceMeters: s.km * 1000, timerTimeSeconds: s.timer, averagePaceSecondsPerKm: s.pace, elevationGainMeters: s.up, averageCadenceSpm: s.cad,
    indoor: s.indoor, availableMetrics: ['distance'], warnings: [], rawRowIndex: seq,
  }
}

/** Uma atividade por dia da semana do plano (0 = segunda). `skip` retorna true para pular o dia. */
function schedule(from: string, to: string, plan: Record<number, Spec | ((d: string) => Spec)>, skip?: (d: string) => boolean): Activity[] {
  const out: Activity[] = []
  for (let d = from; d <= to; d = addDays(d, 1)!) {
    if (skip?.(d)) continue
    const p = plan[weekdayIndex(d)!]
    if (p) out.push(mk(d, typeof p === 'function' ? p(d) : p))
  }
  return out
}

export type QaDataset = { id: string; label: string; year: number; activities: Activity[]; range: { firstDate: string; lastDate: string }; scope?: 'all' }
const ds = (id: string, label: string, year: number, activities: Activity[], scope?: 'all'): QaDataset => {
  const sorted = [...activities].sort((a, b) => a.startDate.localeCompare(b.startDate))
  return { id, label, year, activities: sorted, range: { firstDate: sorted[0]!.startDate, lastDate: sorted.at(-1)!.startDate }, ...(scope ? { scope } : {}) }
}

export function qaDatasets(): QaDataset[] {
  seq = 0
  const pace = (s: number) => s
  const rich = [
    mk('2023-12-15', { km: 5, timer: 1700 }),
    ...schedule('2024-01-01', '2024-12-31', { 1: { km: 8, timer: 2800, pace: pace(350), up: 60 }, 3: { km: 10, timer: 3300, pace: pace(330), up: 90 }, 6: { km: 14, timer: 5000, pace: pace(357), up: 120 } }),
    ...schedule('2025-01-01', '2025-12-31', {
      1: { km: 8, timer: 2760, pace: pace(345), up: 70, hour: '06:10:00' },
      3: (d) => ({ km: 10, timer: d < '2025-07-03' ? 3300 : 3150, pace: d < '2025-07-03' ? 330 : 315, up: 100, hour: '06:00:00' }),
      6: { km: 14, timer: 4900, pace: pace(350), up: 140, hour: '07:30:00' },
    }, (d) => d >= '2025-05-10' && d <= '2025-06-20'),
    // Corridas de 2 a 5 km (às sextas, só em fevereiro): alimentam a faixa curta do "ritmo mais rápido".
    ...schedule('2025-02-01', '2025-02-28', { 4: { km: 3.4, timer: 901, pace: 265, hour: '12:30:00' } }),
    ...schedule('2025-01-01', '2025-12-31', { 3: { km: 8, timer: 2800, pace: 350, hour: '18:30:00' } }, (d) => d >= '2025-05-10' && d <= '2025-06-20'),
  ]
  const ultra = schedule('2025-01-01', '2025-12-31', { 0: { km: 20.37, timer: 6000, pace: 295, up: 300 }, 1: { km: 20.37, timer: 6000, pace: 295, up: 300 }, 2: { km: 20.37, timer: 6000, pace: 295, up: 300 }, 3: { km: 20.37, timer: 6000, pace: 295, up: 300 }, 4: { km: 20.37, timer: 6000, pace: 295, up: 300 }, 5: { km: 20.37, timer: 6000, pace: 295, up: 300 }, 6: { km: 20.37, timer: 6000, pace: 295, up: 300 } })
  const curtas = schedule('2025-03-03', '2025-05-30', { 0: { km: 1.2, timer: 560, pace: 467 }, 2: { km: 0.9, timer: 430, pace: 478 }, 4: { km: 1.05, timer: 500, pace: 476 } })
  const poucas = [mk('2025-04-02', { km: 5.2, timer: 1800 }), mk('2025-04-09', { km: 6, timer: 2050 }), mk('2025-04-16', { km: 6.4, timer: 2200 }), mk('2025-04-23', { km: 7, timer: 2400 })]
  const parcial = schedule('2026-02-01', '2026-06-30', { 1: { km: 7, timer: 2500, pace: 357 }, 4: { km: 9, timer: 3150, pace: 350 }, 5: { km: 12, timer: 4300, pace: 358 } }, (d) => d >= '2026-04-01' && d <= '2026-04-30')
  // Multiesporte: corrida, trilha e ciclismo no mesmo ano (recorte "todas as modalidades").
  const multi = [
    ...schedule('2025-03-01', '2025-09-30', { 1: { km: 8, timer: 2800, pace: 350 }, 3: { km: 10, timer: 3300, pace: 330 } }),
    ...schedule('2025-03-01', '2025-09-30', { 5: { km: 35, timer: 5400, type: 'ride' } }),
    ...schedule('2025-04-01', '2025-08-31', { 6: { km: 12, timer: 4600, type: 'trail_run' } }),
    ...schedule('2025-05-01', '2025-07-31', { 2: { km: 4, timer: 2900, type: 'walk' } }),
  ]
  // Relações: manhãs cedo, noites e longões de sábado, com distâncias variadas (ritmo, horário e dia da semana contam histórias).
  const km = (base: number, d: string) => base + (Number(d.slice(8, 10)) % 5) * 0.6
  const ritmos = schedule('2025-02-03', '2025-09-28', {
    1: (d) => ({ km: km(5, d), timer: Math.round(km(5, d) * 352), pace: 352, hour: '05:10:00', up: 40 }),
    3: (d) => ({ km: km(7, d), timer: Math.round(km(7, d) * 372), pace: 372, hour: '20:30:00', up: 70 }),
    5: (d) => ({ km: km(11, d), timer: Math.round(km(11, d) * 335), pace: 335, hour: '07:00:00', up: 120 }),
  })
  // Histórias humanas: começa em 1º de janeiro às 04:49, tem feriados, um sábado em 3 partes, terças com 2 gravações e cadência.
  const humano = [
    mk('2025-01-01', { km: 10, timer: 3600, pace: 360, hour: '04:49:00', cad: 160 }),
    ...schedule('2025-01-02', '2025-11-30', { 1: { km: 6, timer: 2200, pace: 366, hour: '06:10:00', cad: 168 }, 3: { km: 8, timer: 2900, pace: 362, hour: '19:00:00', cad: 166 } }),
    ...schedule('2025-02-04', '2025-06-30', { 1: { km: 2, timer: 800, pace: 400, hour: '18:00:00', cad: 170 } }),
    mk('2025-04-21', { km: 13, timer: 4300, pace: 331, hour: '08:00:00', cad: 164 }), mk('2025-05-01', { km: 5, timer: 1800, pace: 360, hour: '09:00:00', cad: 165 }),
    mk('2025-09-07', { km: 7, timer: 2500, pace: 357, hour: '08:30:00', cad: 166 }), mk('2025-11-15', { km: 9, timer: 3100, pace: 344, hour: '07:30:00', cad: 167 }),
    mk('2025-10-18', { km: 2.5, timer: 900, pace: 360, hour: '06:46:00', cad: 165 }), mk('2025-10-18', { km: 16, timer: 5400, pace: 337, hour: '07:03:00', cad: 166 }), mk('2025-10-18', { km: 10, timer: 3500, pace: 350, hour: '08:41:00', cad: 166 }),
  ]
  // Marco de 2.000 km (docs/VISUAL_SYSTEM.md §21): 6 saídas por semana de 7,2 km, com agosto inteiro sem atividade.
  const marco = schedule('2025-01-01', '2025-12-31', { 0: { km: 7.2, timer: 2592, pace: 360 }, 1: { km: 7.2, timer: 2592, pace: 360 }, 2: { km: 7.2, timer: 2592, pace: 360 }, 3: { km: 7.2, timer: 2592, pace: 360 }, 4: { km: 7.2, timer: 2592, pace: 360 }, 5: { km: 7.2, timer: 2592, pace: 360 } }, (d) => d.startsWith('2025-08'))
  return [
    ds('rica', 'Ano rico (2025 com 2024 comparável)', 2025, rich),
    ds('ultra', 'Extremo alto (7 corridas por semana, 20,37 km)', 2025, ultra),
    ds('curtas', 'Extremo baixo (corridas de ~1 km)', 2025, curtas),
    ds('poucas', 'Poucas corridas (4)', 2025, poucas),
    ds('parcial', 'Ano parcial com mês vazio', 2026, parcial),
    ds('ritmos', 'Relações (manhã, noite e longão de sábado)', 2025, ritmos),
    ds('marco', 'Marco de 2.000 km (agosto sem atividade)', 2025, marco),
    ds('humano', 'Histórias humanas (feriados, sábado em partes, 04:49)', 2025, humano),
    ds('multi', 'Multiesporte (corrida, trilha, ciclismo e caminhada)', 2025, multi, 'all'),
  ]
}

/** Títulos e textos longos para testar quebra, redução de fonte e margens. */
export const QA_LONG_TITLE = 'Uma retrospectiva com um título extraordinariamente longo para testar a quebra controlada de linhas'
export const QA_LONG_PHRASE = 'Esse foi o meu ano correndo: cada quilômetro contou, cada madrugada valeu, e o ano que vem já começou.'
