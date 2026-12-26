import { describe, expect, it } from 'vitest'
import { PALETTES, PALETTE_IDS, TONES, TONE_IDS, autoTone, tonePalette } from '../../design/tokens'

const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }

describe('tons de bloco de cor (direção de arte v2)', () => {
  for (const id of PALETTE_IDS) for (const tone of TONE_IDS) {
    it(`${id} / ${tone}: texto, apoio e destaque legíveis sobre o fundo`, () => {
      const p = tonePalette(PALETTES[id], tone)
      expect(contrast(p.ink, p.bg), 'texto').toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.muted, p.bg), 'apoio').toBeGreaterThanOrEqual(4.5)
      // O destaque é usado em texto pequeno só quando accentTextSafe; nos gráficos basta distinguir do fundo (3:1).
      expect(contrast(p.accent, p.bg), 'destaque').toBeGreaterThanOrEqual(p.accentTextSafe ? 4.5 : 3)
      // Fichas (tile em "line"): o texto principal precisa de 4,5:1 sobre elas. O apoio (muted) não é usado em fichas.
      expect(contrast(p.ink, p.line), 'texto sobre ficha').toBeGreaterThanOrEqual(4.5)
      // A ficha precisa se distinguir do fundo (bloco dentro do bloco).
      expect(p.line.toLowerCase()).not.toBe(p.bg.toLowerCase())
    })
  }

  it('tom que não existe na paleta cai para o base (nunca inventa cor)', () => {
    expect(tonePalette(PALETTES['papel-e-tinta'], 'destaque')).toBe(PALETTES['papel-e-tinta'])
    expect(TONES['papel-e-tinta'].destaque).toBeUndefined()
  })

  it('o tom automático é estável por cena e desconhecidas ficam no base', () => {
    expect(autoTone('opening')).toBe(autoTone('opening'))
    expect(autoTone('cena-que-nao-existe')).toBe('base')
  })
})
