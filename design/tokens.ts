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

// ---------- Blocos de cor por cena (direção de arte v2, docs/VISUAL_SYSTEM.md §18) ----------
/**
 * Tom do fundo de uma cena, sempre derivado das cores da paleta escolhida (nunca gerado):
 * - base: o fundo da paleta (o padrão atual);
 * - destaque: o fundo vira a cor de destaque, com o texto na cor escura da paleta;
 * - claro: fundo e texto trocados (fundo claro nas paletas escuras e o inverso nas claras).
 * Todos os pares de texto têm pelo menos 4,5:1 (tests/unit/tones.test.ts calcula isso).
 */
export type ToneId = 'base' | 'destaque' | 'claro'
export const TONE_IDS: readonly ToneId[] = ['base', 'destaque', 'claro']

type ToneColors = Pick<Palette, 'bg' | 'ink' | 'muted' | 'accent' | 'line' | 'accentTextSafe'>

/**
 * Cores calculadas uma vez (contraste verificado nos testes) e fixas aqui, sem opacidade.
 * Papel e Tinta não tem tom "destaque": o laranja-vermelho dá só 4,5:1 com o texto escuro, sem margem
 * para um texto de apoio distinguível. Nessa paleta o tom pedido cai para "base".
 */
export const TONES: Record<PaletteId, Partial<Record<Exclude<ToneId, 'base'>, ToneColors>>> = {
  'noite-lima': {
    destaque: { bg: '#C6F432', ink: '#0B0F0C', muted: '#586D1C', accent: '#0B0F0C', line: '#A4CB2B', accentTextSafe: true },
    claro: { bg: '#F1F5EF', ink: '#0B0F0C', muted: '#6C706B', accent: '#0B0F0C', line: '#D1D5CF', accentTextSafe: true },
  },
  'papel-e-tinta': {
    claro: { bg: '#14110F', ink: '#F4EFE6', muted: '#807C76', accent: '#E4400F', line: '#33302D', accentTextSafe: true },
  },
  asfalto: {
    destaque: { bg: '#FF8A1F', ink: '#17191C', muted: '#56381D', accent: '#17191C', line: '#D5761E', accentTextSafe: true },
    claro: { bg: '#F2F0EA', ink: '#17191C', muted: '#6C6D6C', accent: '#17191C', line: '#D3D2CD', accentTextSafe: true },
  },
  mare: {
    destaque: { bg: '#5BE0C3', ink: '#0A2540', muted: '#225D67', accent: '#0A2540', line: '#4CBEAB', accentTextSafe: true },
    claro: { bg: '#F3F7FB', ink: '#0A2540', muted: '#607385', accent: '#0A2540', line: '#D2DAE1', accentTextSafe: true },
  },
}

/** Paleta efetiva de uma cena num tom. Tom indisponível na paleta cai para o base. */
export function tonePalette(pal: Palette, tone: ToneId): Palette {
  if (tone === 'base') return pal
  const t = TONES[pal.id][tone]
  return t ? { ...pal, ...t } : pal
}

/**
 * Tom automático, estável por cena (não depende da ordem nem do que o usuário ativou):
 * a abertura e o encerramento carregam a cor do destaque, as cenas de números e de recorde alternam
 * com o fundo claro, e o resto fica no fundo base para descansar o olhar.
 */
const AUTO_TONE: Record<string, ToneId> = {
  opening: 'destaque', closing: 'destaque',
  'total-distance': 'claro', 'monthly-rhythm': 'base', consistency: 'claro', 'longest-run': 'destaque',
  'best-pace': 'claro', equivalence: 'base', 'time-total': 'claro', 'elevation-total': 'base',
  // Histórias de relações: o par de corridas é a cena mais compartilhável (destaque); a régua e a nuvem de pontos leem melhor no claro.
  'twin-runs': 'destaque', 'count-ruler': 'claro', 'distance-pace-scatter': 'claro', 'busy-day': 'claro', 'year-bookends': 'destaque', holidays: 'claro', 'steps-estimate': 'destaque', 'split-days': 'claro', 'km-grid': 'destaque',
}
export function autoTone(sceneId: string): ToneId {
  return AUTO_TONE[sceneId] ?? 'base'
}

/** Raio único dos blocos e fichas (direção de arte v2). */
export const RADIUS = 28
