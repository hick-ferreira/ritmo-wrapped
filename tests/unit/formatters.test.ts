import { describe, it, expect } from 'vitest'
import {
  formatKm, formatKmValue, formatDistance, formatDuration, formatDurationLong,
  formatHours, formatPace, formatInteger, formatPercentChange, UNAVAILABLE,
} from '../../utils/formatters'

describe('distância', () => {
  it('converte metros em km com vírgula decimal', () => {
    expect(formatKm(10500)).toBe('10,50 km')
    expect(formatKmValue(10500, 1)).toBe('10,5')
  })
  it('usa separador de milhar', () => {
    expect(formatKm(1234567)).toBe('1.234,57 km')
  })
  it('formatDistance usa metros abaixo de 1 km', () => {
    expect(formatDistance(850)).toBe('850 m')
    expect(formatDistance(1000)).toBe('1,00 km')
  })
  it('dado ausente/ inválido não vira zero', () => {
    for (const v of [undefined, null, NaN, Infinity, -5]) {
      expect(formatKm(v as number)).toBe(UNAVAILABLE)
      expect(formatDistance(v as number)).toBe(UNAVAILABLE)
    }
  })
  it('zero real é exibido como zero', () => {
    expect(formatKm(0)).toBe('0,00 km')
  })
})

describe('duração', () => {
  it('formata m:ss e h:mm:ss', () => {
    expect(formatDuration(2525)).toBe('42:05')
    expect(formatDuration(3930)).toBe('1:05:30')
  })
  it('arredonda sem gerar 60 segundos', () => {
    expect(formatDuration(59.6)).toBe('1:00')
    expect(formatDuration(3599.6)).toBe('1:00:00')
  })
  it('formato longo', () => {
    expect(formatDurationLong(45)).toBe('45 s')
    expect(formatDurationLong(2520)).toBe('42 min')
    expect(formatDurationLong(3900)).toBe('1 h 05 min')
    expect(formatDurationLong(3570 + 40)).toBe('1 h 00 min') // 3610 s ≈ 60,2 min
  })
  it('horas para KPI', () => {
    expect(formatHours(5400)).toBe('1,5 h')
  })
  it('ausente', () => {
    expect(formatDuration(undefined)).toBe(UNAVAILABLE)
    expect(formatDurationLong(NaN)).toBe(UNAVAILABLE)
    expect(formatHours(null)).toBe(UNAVAILABLE)
  })
})

describe('ritmo', () => {
  it('formata s/km como m:ss/km', () => {
    expect(formatPace(330)).toBe('5:30/km')
    expect(formatPace(305)).toBe('5:05/km')
  })
  it('arredonda sem produzir "5:60"', () => {
    expect(formatPace(359.6)).toBe('6:00/km')
    expect(formatPace(359.4)).toBe('5:59/km')
  })
  it('ritmo zero, negativo ou ausente é indisponível', () => {
    for (const v of [0, -1, undefined, NaN]) expect(formatPace(v as number)).toBe(UNAVAILABLE)
  })
})

describe('inteiros e variação percentual', () => {
  it('inteiro com milhar', () => {
    expect(formatInteger(1234)).toBe('1.234')
  })
  it('percentual com sinal', () => {
    expect(formatPercentChange(120, 100)).toBe('+20,0%')
    expect(formatPercentChange(80, 100)).toBe('\u221220,0%') // sinal de menos tipográfico, não hífen
  })
  it('sem percentual quando o anterior é zero ou ausente', () => {
    expect(formatPercentChange(50, 0)).toBe(UNAVAILABLE)
    expect(formatPercentChange(50, undefined)).toBe(UNAVAILABLE)
    expect(formatPercentChange(undefined, 50)).toBe(UNAVAILABLE)
  })
})
