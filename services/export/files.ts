import type { FormatId } from '../../design/tokens'

/** Remove acentos e tudo que não seja a-z, 0-9 ou hífen: nomes seguros em qualquer sistema. */
export function slug(s: string): string {
  return s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** Ex.: ritmo-wrapped-2026-03-longest-run-story.png (a posição mantém a ordem da sequência ao ordenar por nome). */
export function pngName(o: { year: number; position: number; total: number; sceneId: string; format: FormatId }): string {
  const width = Math.max(2, String(o.total).length)
  return `ritmo-wrapped-${o.year}-${String(o.position).padStart(width, '0')}-${slug(o.sceneId) || 'cena'}-${o.format}.png`
}

export const zipName = (year: number, format: FormatId) => `ritmo-wrapped-${year}-${format}.zip`

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Lê largura e altura do cabeçalho IHDR; `undefined` se os bytes não forem um PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes.length < 24 || SIGNATURE.some((b, i) => bytes[i] !== b)) return undefined
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (v.getUint32(12) !== 0x49484452) return undefined // "IHDR"
  return { width: v.getUint32(16), height: v.getUint32(20) }
}
