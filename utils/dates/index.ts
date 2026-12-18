/**
 * Datas locais. Política (docs/DATA_CONTRACT.md §3): o CSV traz horário local sem fuso.
 * Armazenamos "YYYY-MM-DDTHH:mm:ss" e extraímos partes por texto, sem passar por
 * Date/UTC, para que dia/mês/ano nunca mudem por fuso do navegador.
 */

const LOCAL_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/

export type LocalDateParts = {
  year: number
  month: number // 1–12
  day: number
  hour: number
  minute: number
  second: number
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Interpreta ISO local; undefined se o formato ou o calendário forem inválidos (ex.: 30/02). */
export function parseLocalIso(value: string | undefined | null): LocalDateParts | undefined {
  if (typeof value !== 'string') return undefined
  const m = LOCAL_ISO.exec(value.trim())
  if (!m) return undefined
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const [hour, minute, second] = [Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)]
  if (month < 1 || month > 12) return undefined
  if (day < 1 || day > daysInMonth(year, month)) return undefined
  if (hour > 23 || minute > 59 || second > 59) return undefined
  return { year, month, day, hour, minute, second }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

export function getYear(iso: string): number | undefined {
  return parseLocalIso(iso)?.year
}

/** "2025-03" */
export function monthKey(iso: string): string | undefined {
  const p = parseLocalIso(iso)
  return p ? `${p.year}-${pad(p.month)}` : undefined
}

/** "2025-03-14" (dia local, usado para dias ativos). */
export function dayKey(iso: string): string | undefined {
  const p = parseLocalIso(iso)
  return p ? `${p.year}-${pad(p.month)}-${pad(p.day)}` : undefined
}

/** Segunda-feira da semana (YYYY-MM-DD) da data local. Aritmética em UTC apenas sobre o calendário. */
export function weekStartKey(iso: string): string | undefined {
  const p = parseLocalIso(iso)
  if (!p) return undefined
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** Nome do mês em pt-BR (1–12), minúsculo. */
export function monthName(month: number): string | undefined {
  return Number.isInteger(month) && month >= 1 && month <= 12 ? MONTHS[month - 1] : undefined
}

/** "14/03/2025" */
export function formatDateBR(iso: string | undefined | null): string {
  const p = parseLocalIso(iso)
  return p ? `${pad(p.day)}/${pad(p.month)}/${p.year}` : '—'
}

/** "março de 2025" */
export function formatMonthYear(key: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(key)
  const name = m ? monthName(Number(m[2])) : undefined
  return m && name ? `${name} de ${m[1]}` : '—'
}

// ---------- aritmética de calendário (chaves "YYYY-MM-DD", sempre em UTC puro: sem fuso) ----------
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Dias desde 1970-01-01 para uma chave de dia válida; undefined se inválida. */
export function dayNumber(key: string): number | undefined {
  const m = DAY_RE.exec(key)
  if (!m || !parseLocalIso(key)) return undefined
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000)
}

export function addDays(key: string, n: number): string | undefined {
  const d = dayNumber(key)
  return d === undefined ? undefined : new Date((d + n) * 86_400_000).toISOString().slice(0, 10)
}

/** b − a em dias (positivo se b é depois de a). */
export function daysBetween(a: string, b: string): number | undefined {
  const [x, y] = [dayNumber(a), dayNumber(b)]
  return x === undefined || y === undefined ? undefined : y - x
}

/** 0 = segunda … 6 = domingo. */
export function weekdayIndex(key: string): number | undefined {
  const d = dayNumber(key)
  return d === undefined ? undefined : (((d + 3) % 7) + 7) % 7 // 1970-01-01 foi quinta (índice 3)
}

const WEEKDAYS = ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo']
export function weekdayName(index: number): string | undefined {
  return WEEKDAYS[index]
}

/** "3 de março" */
export function formatDayMonth(key: string): string {
  const p = parseLocalIso(key)
  return p ? `${p.day} de ${monthName(p.month)}` : '—'
}

/** Hora local (0–23) do início. */
export function hourOf(iso: string): number | undefined {
  return parseLocalIso(iso)?.hour
}

const MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "1 jan a 16 dez 2026" (mesmo ano) ou "11 jun 2024 a 16 dez 2026". Entradas: chaves de dia "AAAA-MM-DD". */
export function formatShortRange(from: string, to: string): string {
  const f = parseLocalIso(`${from}T00:00:00`), t = parseLocalIso(`${to}T00:00:00`)
  if (!f || !t) return ''
  const a = `${f.day} ${MONTH_ABBR[f.month - 1]}`, b = `${t.day} ${MONTH_ABBR[t.month - 1]}`
  return f.year === t.year ? `${a} a ${b} ${t.year}` : `${a} ${f.year} a ${b} ${t.year}`
}
/** "16/12" a partir de uma chave de dia. */
export const formatDayMonthShort = (key: string): string => `${key.slice(8, 10)}/${key.slice(5, 7)}`
