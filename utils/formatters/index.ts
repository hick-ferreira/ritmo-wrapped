/** Formatadores puros (pt-BR). Entradas em unidades internas: metros e segundos. */

export const UNAVAILABLE = '—'

function valid(n: number | undefined | null): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0
}

const nf = (min: number, max: number) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max })

/** "12,35" a partir de metros → quilômetros. Sem unidade. */
export function formatKmValue(meters: number | undefined | null, decimals = 2): string {
  if (!valid(meters)) return UNAVAILABLE
  return nf(decimals, decimals).format(meters / 1000)
}

/** "12,35 km". */
export function formatKm(meters: number | undefined | null, decimals = 2): string {
  const v = formatKmValue(meters, decimals)
  return v === UNAVAILABLE ? v : `${v} km`
}

/** Automático: abaixo de 1 km usa metros ("850 m"), senão quilômetros. */
export function formatDistance(meters: number | undefined | null, decimals = 2): string {
  if (!valid(meters)) return UNAVAILABLE
  if (meters < 1000) return `${nf(0, 0).format(meters)} m`
  return formatKm(meters, decimals)
}

/** Relógio: "42:05" (< 1 h) ou "1:05:30". Arredonda para o segundo mais próximo. */
export function formatDuration(seconds: number | undefined | null): string {
  if (!valid(seconds)) return UNAVAILABLE
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`
  return `${m}:${ss}`
}

/** Legível: "1 h 05 min", "42 min", "45 s". Arredonda para o minuto quando ≥ 1 h. */
export function formatDurationLong(seconds: number | undefined | null): string {
  if (!valid(seconds)) return UNAVAILABLE
  const total = Math.round(seconds)
  if (total < 60) return `${total} s`
  const totalMin = Math.round(total / 60)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m} min`
  return `${nf(0, 0).format(h)} h ${String(m).padStart(2, '0')} min`
}

/** Horas totais para KPI: "123,5 h". */
export function formatHours(seconds: number | undefined | null, decimals = 1): string {
  if (!valid(seconds)) return UNAVAILABLE
  return `${nf(decimals, decimals).format(seconds / 3600)} h`
}

/**
 * Ritmo em s/km → "m:ss/km". Arredonda o total de segundos ANTES de separar
 * minutos, evitando "5:60". Ritmo ≤ 0 é inválido.
 */
export function formatPace(secondsPerKm: number | undefined | null): string {
  if (!valid(secondsPerKm) || secondsPerKm <= 0) return UNAVAILABLE
  const total = Math.round(secondsPerKm)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}/km`
}

/** Inteiro com separador de milhar pt-BR: "1.234". */
export function formatInteger(n: number | undefined | null): string {
  if (!valid(n)) return UNAVAILABLE
  return nf(0, 0).format(n)
}

/** Variação percentual com sinal: "+12,5%". Retorna indisponível se anterior ≤ 0/ausente. */
export function formatPercentChange(
  current: number | undefined | null,
  previous: number | undefined | null,
  decimals = 1,
): string {
  if (!valid(current) || !valid(previous) || previous === 0) return UNAVAILABLE
  const pct = ((current - previous) / previous) * 100
  const sign = pct > 0 ? '+' : ''
  // Sinal de menos tipográfico (U+2212): o hífen parece traço curto em tipografia condensada.
  return `${sign}${nf(decimals, decimals).format(pct).replace('-', '\u2212')}%`
}
