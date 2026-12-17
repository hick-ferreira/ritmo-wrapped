import { describe, it, expect } from 'vitest'
import {
  parseLocalIso, getYear, monthKey, dayKey, monthName, formatDateBR, formatMonthYear,
} from '../../utils/dates'

describe('datas locais', () => {
  it('interpreta ISO sem fuso', () => {
    expect(parseLocalIso('2025-03-14T06:30:00')).toEqual({
      year: 2025, month: 3, day: 14, hour: 6, minute: 30, second: 0,
    })
    expect(parseLocalIso('2025-03-14 06:30')?.minute).toBe(30)
    expect(parseLocalIso('2025-03-14')?.hour).toBe(0)
  })
  it('rejeita datas e formatos inválidos', () => {
    for (const v of ['2025-02-30', '2025-13-01', '2025-00-10', '2025-03-14T24:00:00', 'ontem', '', undefined, null]) {
      expect(parseLocalIso(v as string)).toBeUndefined()
    }
  })
  it('respeita ano bissexto', () => {
    expect(parseLocalIso('2024-02-29')).toBeDefined()
    expect(parseLocalIso('2025-02-29')).toBeUndefined()
  })
  it('chaves de dia/mês/ano não mudam por fuso (23:59:59 do último dia)', () => {
    const iso = '2025-12-31T23:59:59'
    expect(dayKey(iso)).toBe('2025-12-31')
    expect(monthKey(iso)).toBe('2025-12')
    expect(getYear(iso)).toBe(2025)
    expect(dayKey('2026-01-01T00:00:00')).toBe('2026-01-01')
  })
  it('formatação pt-BR', () => {
    expect(formatDateBR('2025-03-04T10:00:00')).toBe('04/03/2025')
    expect(formatDateBR('lixo')).toBe('—')
    expect(monthName(3)).toBe('março')
    expect(monthName(0)).toBeUndefined()
    expect(formatMonthYear('2025-03')).toBe('março de 2025')
    expect(formatMonthYear('2025-99')).toBe('—')
  })
})
