import { describe, it, expect } from 'vitest'
import { inferNumberStyle, parseNumber, parseClock, parseDateTime, inferDateOrder, isMissing } from '../../services/importers/values'
import { decodeCsvBytes, detectDelimiter } from '../../services/importers/decode'
import { normalizeHeader, mapHeaders } from '../../services/importers/headers'
import { lenientSplit } from '../../services/importers/lenient'
import { normalizeActivityType } from '../../services/importers/activityType'

describe('valores', () => {
  it('ausentes', () => {
    for (const v of ['', '--', ' -- ', 'N/A', undefined]) expect(isMissing(v as string)).toBe(true)
    expect(isMissing('0')).toBe(false)
  })
  it('estilo numérico por evidência', () => {
    expect(inferNumberStyle(['0.00', '5.21', '22.01'])).toBe('us')
    expect(inferNumberStyle(['5,21', '10,5'])).toBe('br')
    expect(inferNumberStyle(['256', '1,315'], true)).toBe('us')
    expect(inferNumberStyle(['1,315', '2,100'])).toBe('ambiguous') // km? milhar? não adivinhar
    expect(inferNumberStyle(['1.234,56'])).toBe('br')
    expect(inferNumberStyle(['1,234.56'])).toBe('us')
    expect(inferNumberStyle(['5.21', '5,21'])).toBe('ambiguous')
    expect(inferNumberStyle(['10', '20', '--'])).toBe('plain')
  })
  it('parseNumber', () => {
    expect(parseNumber('1,315', 'us')).toBe(1315)
    expect(parseNumber('5,21', 'br')).toBe(5.21)
    expect(parseNumber('1.234,5', 'br')).toBe(1234.5)
    expect(parseNumber('abc', 'plain')).toBeNaN()
    expect(parseNumber('--', 'plain')).toBeNaN()
  })
  it('relógio', () => {
    expect(parseClock('01:08:41')).toBe(4121)
    expect(parseClock('00:06:27.5')).toBe(387.5)
    expect(parseClock('6:21')).toBe(381)
    expect(parseClock('00:61:00')).toBeNaN()
    expect(parseClock('--')).toBeNaN()
  })
  it('datas', () => {
    expect(parseDateTime('2026-12-16 18:25:57', 'ymd')).toBe('2026-12-16T18:25:57')
    expect(parseDateTime('14/03/2025 06:30', 'dmy')).toBe('2025-03-14T06:30:00')
    expect(parseDateTime('03/14/2025 06:30', 'mdy')).toBe('2025-03-14T06:30:00')
    expect(parseDateTime('2025-02-30 07:00:00', 'ymd')).toBeUndefined()
    expect(inferDateOrder(['2025-01-01 10:00:00'])).toBe('ymd')
    expect(inferDateOrder(['14/03/2025'])).toBe('dmy')
    expect(inferDateOrder(['03/14/2025'])).toBe('mdy')
    expect(inferDateOrder(['03/04/2025'])).toBe('ambiguous')
  })
})

describe('separador tolerante a aspas', () => {
  it('aspa só fecha o campo antes do separador/fim', () => {
    expect(lenientSplit('a,"x 4\'34" - 4\'40"","9.7",b', ',')).toEqual(['a', 'x 4\'34" - 4\'40"', '9.7', 'b'])
    expect(lenientSplit('"50\': 30"x30"","9.74"', ',')).toEqual(['50\': 30"x30"', '9.74'])
    expect(lenientSplit('a,b,', ',')).toEqual(['a', 'b', ''])
    expect(lenientSplit('"a","b"', ',')).toEqual(['a', 'b'])
  })
})

describe('decodificação e separador', () => {
  it('UTF-8 com e sem BOM', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Distância')])
    expect(decodeCsvBytes(bom)).toMatchObject({ text: 'Distância', encoding: 'utf-8', hadBom: true })
    expect(decodeCsvBytes(new TextEncoder().encode('Distância'))).toMatchObject({ text: 'Distância', hadBom: false })
  })
  it('recai para Windows-1252 explicitamente', () => {
    const latin1 = new Uint8Array([0x44, 0x69, 0x73, 0x74, 0xe2, 0x6e, 0x63, 0x69, 0x61]) // "Distância" (â) inválido em UTF-8
    expect(decodeCsvBytes(latin1)).toMatchObject({ text: 'Distância', encoding: 'windows-1252' })
  })
  it('separadores fora de aspas', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toEqual({ delimiter: ';', confident: true })
    expect(detectDelimiter('"a,b",c,d')).toEqual({ delimiter: ',', confident: true })
    expect(detectDelimiter('abc')).toEqual({ delimiter: ',', confident: false })
  })
})

describe('cabeçalhos e modalidades', () => {
  it('normaliza acentos e símbolos', () => {
    expect(normalizeHeader('Normalized Power® (NP®)')).toBe('normalized power np')
    expect(normalizeHeader('FC máxima')).toBe('fc maxima')
  })
  it('mapeia reconhecidos e lista os demais', () => {
    const m = mapHeaders(['Tipo de atividade', 'Data', 'Coluna X', 'Distância'])
    expect(m.mapping).toEqual({ type: 0, date: 1, distance: 3 })
    expect(m.unused).toEqual(['Coluna X'])
  })
  it('modalidades', () => {
    expect(normalizeActivityType('Corrida').type).toBe('run')
    expect(normalizeActivityType('Treino de força').type).toBe('strength')
    expect(normalizeActivityType('Yoga')).toEqual({ type: 'other', recognized: false })
    expect(normalizeActivityType('')).toEqual({ type: 'unknown', recognized: false })
  })
})
