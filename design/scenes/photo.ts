/**
 * Foto do usuário nos cards (docs/VISUAL_SYSTEM.md §19). A foto entra no MESMO SVG da prévia e do PNG:
 * um retângulo de cantos arredondados (raio dos blocos) com a imagem recortada em "cobrir", sem filtro, sem gradiente.
 * A foto fica só na memória da aba; nunca é gravada nem enviada.
 */
import { RADIUS } from '../tokens'

/** Cenas com lugar para foto: as de número grande (e o placar de encerramento). */
export const PHOTO_SCENES: ReadonlySet<string> = new Set(['opening', 'closing', 'longest-run', 'biggest-day', 'biggest-week', 'first-long-run', 'total-distance'])

export type ScenePhoto = {
  /** Sempre "data:image/jpeg;base64,…" gerado por `preparePhoto` (reencodado, sem metadados). */
  dataUrl: string
  /** Dimensões em pixels da imagem de `dataUrl`. */
  width: number
  height: number
  /** 1 (a foto cobre a caixa) a 3 (recorte de um terço). */
  zoom: number
  /** Ponto focal, de 0 (esquerda/topo) a 1 (direita/base). */
  x: number
  y: number
}

export const PHOTO_ZOOM = { min: 1, max: 3 } as const
const SAFE_DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const r1 = (n: number) => Math.round(n * 10) / 10

export const isUsablePhoto = (p: ScenePhoto | undefined): p is ScenePhoto =>
  !!p && SAFE_DATA_URL.test(p.dataUrl) && Number.isFinite(p.width) && Number.isFinite(p.height) && p.width > 0 && p.height > 0

/**
 * Posição e tamanho da imagem inteira dentro do SVG para que ela COBRA a caixa (como "object-fit: cover") com zoom
 * e ponto focal. O que passa da caixa é cortado pelo clipPath.
 */
export function photoLayout(p: Pick<ScenePhoto, 'width' | 'height' | 'zoom' | 'x' | 'y'>, box: { x: number; y: number; w: number; h: number }) {
  const zoom = clamp(p.zoom, PHOTO_ZOOM.min, PHOTO_ZOOM.max)
  const scale = Math.max(box.w / p.width, box.h / p.height) * zoom
  const w = p.width * scale, h = p.height * scale
  return {
    x: box.x - (w - box.w) * clamp(p.x, 0, 1),
    y: box.y - (h - box.h) * clamp(p.y, 0, 1),
    w, h,
  }
}

/** Marcação SVG da foto na caixa. `id` precisa ser único dentro do SVG. */
export function photoMarkup(p: ScenePhoto, box: { x: number; y: number; w: number; h: number }, id: string): string {
  const img = photoLayout(p, box)
  return `<clipPath id="${id}"><rect x="${r1(box.x)}" y="${r1(box.y)}" width="${r1(box.w)}" height="${r1(box.h)}" rx="${Math.min(RADIUS, box.w / 2, box.h / 2)}"/></clipPath>`
    + `<image href="${p.dataUrl}" x="${r1(img.x)}" y="${r1(img.y)}" width="${r1(img.w)}" height="${r1(img.h)}" preserveAspectRatio="none" clip-path="url(#${id})"/>`
}
