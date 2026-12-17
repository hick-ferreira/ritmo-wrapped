import type { FieldKey } from './types'

/** minúsculas, sem acentos, sem ®/™ e pontuação → espaços simples. */
export function normalizeHeader(h: string): string {
  return h
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[®™]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Sinônimos exatos (já normalizados). Sem correspondência aproximada: o que não casa é listado. */
export const HEADER_SYNONYMS: Record<FieldKey, string[]> = {
  type: ['tipo de atividade', 'activity type'],
  date: ['data', 'date'],
  title: ['titulo', 'title'],
  distance: ['distancia', 'distance'],
  calories: ['calorias', 'calories'],
  time: ['tempo', 'time'],
  elapsedTime: ['tempo transcorrido', 'elapsed time'],
  movingTime: ['tempo em movimento', 'moving time'],
  avgHr: ['fc media', 'avg hr', 'average hr', 'frequencia cardiaca media'],
  maxHr: ['fc maxima', 'max hr', 'frequencia cardiaca maxima'],
  avgCadence: ['cadencia de corrida media', 'avg run cadence', 'cadencia bicicleta media', 'avg bike cadence'],
  avgSpeed: ['velocidade media', 'avg speed', 'avg pace', 'ritmo medio'],
  elevationGain: ['subida total', 'total ascent', 'elev gain'],
}

export type HeaderMapping = {
  mapping: Partial<Record<FieldKey, number>>
  unused: string[]
  duplicates: string[]
}

export function mapHeaders(headers: string[]): HeaderMapping {
  const lookup = new Map<string, FieldKey>()
  for (const [field, syns] of Object.entries(HEADER_SYNONYMS) as [FieldKey, string[]][]) {
    for (const s of syns) lookup.set(s, field)
  }
  const mapping: Partial<Record<FieldKey, number>> = {}
  const unused: string[] = []
  const duplicates: string[] = []
  headers.forEach((h, i) => {
    const field = lookup.get(normalizeHeader(h))
    if (!field) unused.push(h)
    else if (mapping[field] !== undefined) duplicates.push(h)
    else mapping[field] = i
  })
  return { mapping, unused, duplicates }
}
