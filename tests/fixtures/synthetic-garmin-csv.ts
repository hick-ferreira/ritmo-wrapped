/**
 * CSV SINTÉTICO no mesmo formato do export pt-BR do Garmin Connect (inspecionado em
 * amostra real, que NÃO é usada em testes). Valores inventados só para teste.
 */
export const HEADER =
  'Tipo de atividade,Data,Favorito,Título,Distância,Calorias,Tempo,FC Média,FC máxima,Cadência bicicleta média,Velocidade média,Subida total,Tempo em movimento,Tempo transcorrido'

const q = (cells: string[]) => cells.map((c) => `"${c}"`).join(',')
export const row = (c: {
  type: string; date: string; title?: string; dist: string; cal?: string; time: string;
  hr?: string; maxHr?: string; cad?: string; speed?: string; up?: string; moving: string; elapsed?: string
}) =>
  q([c.type, c.date, 'false', c.title ?? 'Sintética', c.dist, c.cal ?? '100', c.time, c.hr ?? '--',
    c.maxHr ?? '--', c.cad ?? '--', c.speed ?? '--', c.up ?? '--', c.moving, c.elapsed ?? c.time])

export const RUN_A = row({ type: 'Corrida', date: '2025-01-10 07:00:00', title: 'Sintética A', dist: '10.00', cal: '700', time: '00:50:30', hr: '150', maxHr: '170', cad: '160', speed: '5:00', up: '20', moving: '00:50:00' })
export const RUN_B = row({ type: 'Corrida', date: '2025-01-12 07:00:00', dist: '5.00', cal: '350', time: '00:26:00', speed: '5:00', moving: '00:25:00' })
export const RUN_C = row({ type: 'Corrida', date: '2025-01-14 07:00:00', dist: '21.10', cal: '1,500', time: '01:45:00', speed: '4:56', moving: '01:44:00' })
export const STRENGTH = row({ type: 'Treino de força', date: '2025-01-15 18:00:00', dist: '0.00', cal: '250', time: '00:45:00', hr: '100', moving: '00:45:00' })
export const WALK = row({ type: 'Caminhada', date: '2025-01-16 18:00:00', dist: '3.00', cal: '150', time: '00:36:00', cad: '110', speed: '12:00', moving: '00:36:00' })
export const RIDE = row({ type: 'Ciclismo', date: '2025-01-17 08:00:00', dist: '30.00', cal: '800', time: '01:00:00', cad: '85', speed: '30.0', moving: '01:00:00' })
export const BAD_DATE = row({ type: 'Corrida', date: '2025-02-30 07:00:00', dist: '4.00', time: '00:20:00', speed: '5:00', moving: '00:20:00' })
export const YOGA = row({ type: 'Yoga Sintético', date: '2025-01-18 09:00:00', dist: '0.00', time: '00:30:00', moving: '00:30:00' })
/** Sobrepõe-se a RUN_A (07:00–07:50:30), mesma modalidade. */
export const RUN_OVERLAP = row({ type: 'Corrida', date: '2025-01-10 07:20:00', dist: '2.00', time: '00:12:00', speed: '6:00', moving: '00:12:00' })

export const csv = (...rows: string[]) => [HEADER, ...rows].join('\n')
export const BASE_CSV = csv(RUN_A, RUN_B, RUN_C, STRENGTH, WALK, RIDE)
