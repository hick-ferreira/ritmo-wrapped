// Entrada do pacote de QA visual (rodado no navegador pelo Playwright).
import { evaluateAll } from '../../domain/discoveries'
import { qaDatasets, QA_LONG_PHRASE, QA_LONG_TITLE } from '../../dev/qaFixtures'
import { renderScene } from '../../design/scenes'
import { FONT_FACE_CSS, loadFonts } from '../../design/fonts'
import { canvasMeasurer } from '../../design/text'
import { FORMATS, PALETTE_IDS, type FormatId, type PaletteId } from '../../design/tokens'

declare global { interface Window { QA: unknown } }

type Item = { key: string; dataset: string; id: string; format: FormatId; palette: PaletteId; variant: string; svg: string; overflow: boolean }

async function build(): Promise<Item[]> {
  await loadFonts()
  const measure = canvasMeasurer()
  const items: Item[] = []
  for (const set of qaDatasets()) {
    for (const d of evaluateAll({ activities: set.activities, year: set.year, range: set.range, scope: set.scope })) {
      for (const format of Object.keys(FORMATS) as FormatId[]) {
        for (const palette of PALETTE_IDS) {
          const base = { format, palette, measure, fontCss: FONT_FACE_CSS }
          const variants: [string, Parameters<typeof renderScene>[1]][] = [['padrao', base]]
          if (d.id === 'opening' || d.id === 'closing') variants.push(['texto-longo', { ...base, title: d.id === 'closing' ? QA_LONG_PHRASE : QA_LONG_TITLE }])
          if (d.id === 'longest-run' || d.id === 'total-distance') variants.push(['sem-assinatura', { ...base, signature: false }])
          // Direção de arte v2: bloco de cor automático em todas as cenas; as composições novas em todos os tons.
          variants.push(['bloco-auto', { ...base, tone: 'auto' }])
          if (['year-in-numbers', 'consistency', 'main-sport', 'twin-runs', 'count-ruler', 'long-run-weekday', 'day-period-pace', 'clock-edges', 'distance-pace-scatter','busy-day','year-bookends','holidays','steps-estimate','split-days'].includes(d.id)) variants.push(['bloco-destaque', { ...base, tone: 'destaque' }], ['bloco-claro', { ...base, tone: 'claro' }])
          for (const [variant, opts] of variants) {
            const s = renderScene(d, opts)
            items.push({ key: `${set.id}/${d.id}/${format}/${palette}/${variant}`, dataset: set.id, id: d.id, format, palette, variant, svg: s.svg, overflow: s.overflow })
          }
        }
      }
    }
  }
  return items
}

window.QA = { build, FORMATS }
