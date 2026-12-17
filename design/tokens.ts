/**
 * Tokens de design (docs/VISUAL_SYSTEM.md §11–13). Fonte única de verdade para as cenas SVG
 * exportáveis; assets/css/tokens.css espelha as cores para a interface.
 * Coordenadas em px da arte final (largura 1080).
 */
export type FormatId = 'story' | 'feed' | 'square'

export type Format = {
  id: FormatId
  label: string
  width: number
  height: number
  /** Margens de segurança. No Stories, topo e base livres da interface do Instagram. */
  safe: { top: number; bottom: number; left: number; right: number }
}

export const FORMATS: Record<FormatId, Format> = {
  story: { id: 'story', label: 'Stories 1080×1920', width: 1080, height: 1920, safe: { top: 250, bottom: 340, left: 96, right: 96 } },
  feed: { id: 'feed', label: 'Feed 1080×1350', width: 1080, height: 1350, safe: { top: 96, bottom: 96, left: 96, right: 96 } },
  square: { id: 'square', label: 'Quadrado 1080×1080', width: 1080, height: 1080, safe: { top: 96, bottom: 96, left: 96, right: 96 } },
}

export type PaletteId = 'noite-lima' | 'papel-e-tinta' | 'asfalto' | 'mare'

export type Palette = {
  id: PaletteId
  name: string
  bg: string
  ink: string
  muted: string
  accent: string
  /** Trilhos e linhas de grade (elementos gráficos, não texto). */
  line: string
  /** Se o destaque tem contraste ≥ 4,5:1 sobre o fundo e serve a texto pequeno. */
  accentTextSafe: boolean
}

/** Contrastes (texto/apoio/destaque sobre o fundo) documentados em docs/VISUAL_SYSTEM.md §13. */
export const PALETTES: Record<PaletteId, Palette> = {
  'noite-lima': { id: 'noite-lima', name: 'Noite Lima', bg: '#0B0F0C', ink: '#F1F5EF', muted: '#A7B5A9', accent: '#C6F432', line: '#2A362D', accentTextSafe: true },
  'papel-e-tinta': { id: 'papel-e-tinta', name: 'Papel e Tinta', bg: '#F4EFE6', ink: '#14110F', muted: '#5E564D', accent: '#E4400F', line: '#D3CABA', accentTextSafe: false },
  asfalto: { id: 'asfalto', name: 'Asfalto', bg: '#17191C', ink: '#F2F0EA', muted: '#A9ADB3', accent: '#FF8A1F', line: '#363A40', accentTextSafe: true },
  mare: { id: 'mare', name: 'Maré', bg: '#0A2540', ink: '#F3F7FB', muted: '#A9BCD0', accent: '#5BE0C3', line: '#1E4468', accentTextSafe: true },
}
export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[]

export type FontRole = 'display' | 'text'

/** Nomes próprios das famílias embutidas, para não colidir com fontes do sistema. */
export const FONT_STACK: Record<FontRole, string> = {
  display: "'RW Display', 'Barlow Condensed', 'Arial Narrow', sans-serif",
  text: "'RW Text', 'Inter Variable', Inter, 'Helvetica Neue', Arial, sans-serif",
}

/** Tamanhos mínimos (px na arte de 1080): texto essencial nunca abaixo de 30. */
export const TYPE = {
  essentialMin: 30,
  eyebrow: 30,
  signature: 26,
  footnote: 28,
  explanation: { max: 38, min: 30 },
  title: { story: 132, feed: 112, square: 96, min: 64 },
} as const

export const LAYOUT = { gap: 44, lineHeight: 1.32 } as const
