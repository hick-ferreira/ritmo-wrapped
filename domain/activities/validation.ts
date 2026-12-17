/** Número finito e estritamente positivo (distância/tempo utilizáveis em cálculos). */
export function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/**
 * Ritmo derivado em s/km: tempo / (distância em km).
 * Retorna undefined se distância ou tempo forem ausentes, zero ou inválidos
 * (dado ausente não vira zero nem Infinity).
 */
export function derivePaceSecondsPerKm(
  timeSeconds: number | undefined,
  distanceMeters: number | undefined,
): number | undefined {
  if (!isPositiveFinite(timeSeconds) || !isPositiveFinite(distanceMeters)) return undefined
  return timeSeconds / (distanceMeters / 1000)
}
