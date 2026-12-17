import type { DateOrder, NumberStyle } from './types'

const MISSING = new Set(['', '--', '-', 'n/a', 'na', 'null'])
export const isMissing = (v: string | undefined): boolean =>
  v === undefined || MISSING.has(v.trim().toLowerCase())

// ---------- números ----------
const US_THOUSANDS = /^\d{1,3}(,\d{3})+(\.\d+)?$/
const BR_THOUSANDS = /^\d{1,3}(\.\d{3})+(,\d+)?$/
const COMMA_DEC = /^\d+,\d+$/
const DOT_DEC = /^\d+\.\d+$/

/**
 * Infere o estilo numérico de uma coluna pelas evidências, sem adivinhar:
 * 'ambiguous' quando só há evidência fraca ou conflitante.
 * Em colunas inteiras (calorias, passos), "1,315" é milhar (integerOnly).
 */
export function inferNumberStyle(
  values: string[],
  integerOnly = false,
): NumberStyle | 'plain' | 'ambiguous' {
  let us = 0, br = 0, weak = 0
  for (const raw of values) {
    const v = raw.trim()
    if (isMissing(v)) continue
    if (US_THOUSANDS.test(v)) {
      if (v.includes('.') || (v.match(/,/g)?.length ?? 0) > 1) us++
      else integerOnly ? us++ : weak++
    } else if (BR_THOUSANDS.test(v)) {
      if (v.includes(',') || (v.match(/\./g)?.length ?? 0) > 1) br++
      else integerOnly ? br++ : weak++
    } else if (COMMA_DEC.test(v)) br++
    else if (DOT_DEC.test(v)) us++
  }
  if (us && br) return 'ambiguous'
  if (us) return 'us'
  if (br) return 'br'
  if (weak) return 'ambiguous'
  return 'plain'
}

/** NaN quando o texto não é um número válido no estilo informado. */
export function parseNumber(raw: string, style: NumberStyle | 'plain'): number {
  const v = raw.trim()
  if (isMissing(v)) return NaN
  let s: string
  if (style === 'br') s = v.replace(/\./g, '').replace(',', '.')
  else if (style === 'us') s = v.replace(/,/g, '')
  else s = v
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
}

// ---------- tempos ----------
/** "HH:MM:SS(.f)" → segundos; com 2 partes, "MM:SS(.f)". NaN se inválido. */
export function parseClock(raw: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(raw.trim())
  if (!m) return NaN
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])]
  if (min > 59 || s >= 60) return NaN
  return h * 3600 + min * 60 + s
}

// ---------- datas ----------
const pad = (n: number | string, w = 2) => String(n).padStart(w, '0')

/** Descobre a ordem dia/mês de datas com barras; 'ambiguous' se não houver evidência. */
export function inferDateOrder(values: string[]): DateOrder | 'ambiguous' | undefined {
  let ymd = 0, dmy = 0, mdy = 0, slash = 0
  for (const raw of values) {
    const v = raw.trim()
    if (isMissing(v)) continue
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) { ymd++; continue }
    const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}/.exec(v)
    if (!m) continue
    slash++
    if (Number(m[1]) > 12) dmy++
    else if (Number(m[2]) > 12) mdy++
  }
  if (ymd && !slash) return 'ymd'
  if (!slash) return undefined
  if (dmy && !mdy) return 'dmy'
  if (mdy && !dmy) return 'mdy'
  return 'ambiguous'
}

/** Converte para "YYYY-MM-DDTHH:mm:ss" (horário local, sem fuso). undefined se inválida. */
export function parseDateTime(raw: string, order: DateOrder): string | undefined {
  const v = raw.trim()
  let y: number, mo: number, d: number
  let rest: string
  if (order === 'ymd') {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](.+))?$/.exec(v)
    if (!m) return undefined
    ;[y, mo, d, rest] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ?? '']
  } else {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](.+))?$/.exec(v)
    if (!m) return undefined
    const [a, b] = [Number(m[1]), Number(m[2])]
    ;[d, mo] = order === 'dmy' ? [a, b] : [b, a]
    ;[y, rest] = [Number(m[3]), m[4] ?? '']
  }
  let time = [0, 0, 0]
  if (rest) {
    const t = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(rest.trim())
    if (!t) return undefined
    time = [Number(t[1]), Number(t[2]), Number(t[3] ?? 0)]
  }
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  if (mo < 1 || mo > 12 || d < 1 || d > dim) return undefined
  if (time[0]! > 23 || time[1]! > 59 || time[2]! > 59) return undefined
  return `${pad(y, 4)}-${pad(mo)}-${pad(d)}T${pad(time[0]!)}:${pad(time[1]!)}:${pad(time[2]!)}`
}
