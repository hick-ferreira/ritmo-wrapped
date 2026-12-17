/**
 * Ano SINTÉTICO determinístico para os testes e2e (não representa ninguém).
 * 2025: toda terça (5 km, 25 min), quinta (8 km, 40 min) e domingo (12 km, 60 min), todos a 5:00/km,
 * mais um passeio de bicicleta de 30 km em 14/06/2025. Valores esperados, calculados à mão:
 *   corridas: 52 terças + 52 quintas + 52 domingos = 156 | distância: 52 × (5 + 8 + 12) = 1.300 km
 *   tempo: 52 × (25 + 40 + 60) min = 6.500 min = 108,3 h | ritmo agregado: 5:00/km | maior corrida: 12 km
 */
import { csv, row } from '../fixtures/synthetic-garmin-csv'

const pad = (n: number) => String(n).padStart(2, '0')
export function syntheticYear(): string {
  const rows: string[] = []
  for (let d = Date.UTC(2025, 0, 1); d < Date.UTC(2026, 0, 1); d += 86_400_000) {
    const dt = new Date(d)
    const wd = dt.getUTCDay() // 0 dom … 6 sáb
    const date = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())} 07:00:00`
    if (wd === 2) rows.push(row({ type: 'Corrida', date, dist: '5.00', time: '00:25:00', moving: '00:25:00', speed: '5:00' }))
    if (wd === 4) rows.push(row({ type: 'Corrida', date, dist: '8.00', time: '00:40:00', moving: '00:40:00', speed: '5:00' }))
    if (wd === 0) rows.push(row({ type: 'Corrida', date, dist: '12.00', time: '01:00:00', moving: '01:00:00', speed: '5:00' }))
  }
  rows.push(row({ type: 'Ciclismo', date: '2025-06-14 08:00:00', dist: '30.00', time: '01:00:00', moving: '01:00:00', speed: '30.0' }))
  return csv(...rows)
}
export const EXPECTED = { runs: 156, km: 1300, hours: '108,3', rideKm: 30, allKm: 1330 }
export const file = (text = syntheticYear(), name = 'atividades-sinteticas.csv') => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf-8') })
