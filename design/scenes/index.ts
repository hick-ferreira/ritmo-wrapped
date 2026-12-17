import type { Discovery, NarrativeRole } from '../../domain/discoveries/types'
import { formatDayMonth } from '../../utils/dates'
import { esc, fitWrapped, heuristicMeasurer, type Measurer } from '../text'
import { FORMATS, LAYOUT, PALETTES, TYPE, FONT_STACK, type FormatId, type PaletteId } from '../tokens'
import { MIN_HERO, bigNumber, r, renderChartHero, txt, type HeroCtx } from './charts'

export type SceneOptions = {
  format: FormatId
  palette: PaletteId
  signature?: boolean
  /** Substituições editáveis de texto (nunca de números). */
  title?: string
  subtitle?: string
  measure?: Measurer
  /** CSS com @font-face embutido, para o SVG ser autocontido. */
  fontCss?: string
}

export type Scene = {
  svg: string
  width: number
  height: number
  /** true se algum bloco não coube nos mínimos de tamanho (não deve ocorrer; usado nos testes). */
  overflow: boolean
  alt: string
}

const EYEBROW: Record<NarrativeRole, string> = {
  abertura: 'ABERTURA', escala: 'O ANO EM NÚMEROS', ritmo: 'O RITMO DO ANO', destaque: 'EM DESTAQUE',
  descoberta: 'DESCOBERTA', consistencia: 'CONSISTÊNCIA', encerramento: 'ENCERRAMENTO',
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

/** Uma cena = um SVG autocontido, na dimensão final. A prévia e o PNG exportado usam exatamente este SVG. */
export function renderScene(d: Discovery, o: SceneOptions): Scene {
  const fmt = FORMATS[o.format]
  const pal = PALETTES[o.palette]
  const measure = o.measure ?? heuristicMeasurer
  const { width: W, height: H, safe } = fmt
  const L = safe.left, innerW = W - safe.left - safe.right
  const top = safe.top, bottom = H - safe.bottom
  const gap = o.format === 'story' ? LAYOUT.gap : 34
  const special = d.id === 'opening' || d.id === 'closing'
  // Variação de composição: título antes ou depois do herói (estável por descoberta).
  const heroFirst = d.id === 'closing' ? false : d.id === 'opening' ? true : hash(d.id) % 2 === 1

  // ----- textos -----
  const title = o.title ?? d.title
  const explanation = o.subtitle ?? d.explanation
  const period = `${formatDayMonth(d.evidence.period.from)} a ${formatDayMonth(d.evidence.period.to)} de ${d.evidence.period.to.slice(0, 4)}`
  const indoor = d.limitations.some((l) => l.includes('esteira')) ? ' · esteira inclusa' : ''
  const foot = fitWrapped(`${period}${indoor} · ${d.evidence.metric}`, innerW, TYPE.footnote, TYPE.footnote, 3, 'text', 400, measure)
  const footH = foot.lines.length * TYPE.footnote * 1.35

  const maxTitle = special ? TYPE.title[o.format] * 1.1 : TYPE.title[o.format]
  const maxExplLines = o.format === 'story' ? 8 : o.format === 'feed' ? 6 : 5
  const minHero = MIN_HERO[d.visual === 'big-number' && special ? 'big-number' : d.visual] ?? 300
  const headerH = 70

  // Reduz título e explicação até o herói ter altura mínima (nunca corta texto).
  let tSize = maxTitle, eSize = TYPE.explanation.max
  let tFit = fitWrapped(title, innerW, tSize, TYPE.title.min, 3, 'display', 700, measure)
  let eFit = fitWrapped(explanation, innerW, eSize, TYPE.explanation.min, maxExplLines, 'text', 400, measure)
  const heightsFor = () => ({ t: tFit.lines.length * tFit.size * 1.0, e: eFit.lines.length * eFit.size * LAYOUT.lineHeight })
  const avail = () => bottom - top - headerH - footH - gap * 3 - heightsFor().t - heightsFor().e
  let overflow = false
  while (avail() < minHero) {
    if (tSize > TYPE.title.min + 8) { tSize -= 8; tFit = fitWrapped(title, innerW, tSize, TYPE.title.min, 3, 'display', 700, measure) }
    else if (eSize > TYPE.explanation.min) { eSize -= 2; eFit = fitWrapped(explanation, innerW, eSize, TYPE.explanation.min, maxExplLines, 'text', 400, measure) }
    else { overflow = true; break }
  }
  if (tFit.width > innerW + 0.5 || eFit.width > innerW + 0.5 || foot.width > innerW + 0.5) overflow = true
  const { t: tH, e: eH } = heightsFor()
  const heroH = Math.max(avail(), 120)

  // ----- posições (de cima para baixo) -----
  const yHeader = top
  let y = top + headerH
  const heroRect = { x: L, y: 0, w: innerW, h: heroH }
  const titleTop = heroFirst ? y + heroH + gap : y
  const heroTop = heroFirst ? y : y + tH + gap
  heroRect.y = heroTop
  const explTop = (heroFirst ? titleTop + tH : heroTop + heroH) + gap
  const footTop = bottom - footH

  // ----- desenho -----
  let body = `<rect width="${W}" height="${H}" fill="${pal.bg}"/>`
  body += txt(L, yHeader + 28, EYEBROW[d.role], { size: TYPE.eyebrow, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.ink, ls: 4 })
  if (o.signature !== false) body += txt(L + innerW, yHeader + 28, 'RITMO WRAPPED', { size: TYPE.signature, role: 'display', weight: 600, fill: pal.muted, anchor: 'end', ls: 3 })

  tFit.lines.forEach((l, i) => {
    body += txt(L, titleTop + tFit.size * 0.82 + i * tFit.size, l, { size: tFit.size, role: 'display', weight: 700, fill: pal.ink })
  })
  const hctx: HeroCtx = { rect: heroRect, pal, measure, anchorBottom: heroFirst === false && special }
  body += d.id === 'opening' || d.id === 'closing'
    ? bigNumber({ ...hctx, anchorBottom: false, center: true }, d.headline.value, d.headline.unit, o.format === 'story' ? 520 : 400)
    : renderChartHero(hctx, d.chart, d.headline)
  eFit.lines.forEach((l, i) => {
    body += txt(L, explTop + eFit.size * 1.0 + i * eFit.size * LAYOUT.lineHeight, l, { size: eFit.size, weight: 400, fill: pal.ink })
  })
  foot.lines.forEach((l, i) => {
    body += txt(L, footTop + TYPE.footnote * 1.05 + i * TYPE.footnote * 1.35, l, { size: TYPE.footnote, weight: 400, fill: pal.muted })
  })

  const alt = `${title}: ${d.headline.value}${d.headline.unit ? ' ' + d.headline.unit : ''}. ${explanation}`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}" data-overflow="${overflow}" data-scene="${esc(d.id)}">`
    + `<title>${esc(title)}</title>`
    + (o.fontCss ? `<style>${o.fontCss}</style>` : '')
    + body + '</svg>'
  void r
  void FONT_STACK
  return { svg, width: W, height: H, overflow, alt }
}
