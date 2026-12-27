import type { Discovery, NarrativeRole } from '../../domain/discoveries/types'
import { formatShortRange } from '../../utils/dates'
import { esc, fitWrapped, heuristicMeasurer, type Measurer } from '../text'
import { FORMATS, LAYOUT, PALETTES, TYPE, FONT_STACK, autoTone, tonePalette, type FormatId, type PaletteId, type ToneId } from '../tokens'
import { MIN_HERO, bigNumber, complementBlock, r, renderChartHero, txt, type HeroCtx } from './charts'
import { PHOTO_SCENES, isUsablePhoto, photoMarkup, type ScenePhoto } from './photo'

export type SceneOptions = {
  format: FormatId
  palette: PaletteId
  /** Bloco de cor do fundo (docs/VISUAL_SYSTEM.md §18). 'off' (padrão) mantém o fundo da paleta; 'auto' escolhe por cena. */
  tone?: 'off' | 'auto' | ToneId
  signature?: boolean
  /** Substituições editáveis de texto (nunca de números). */
  title?: string
  subtitle?: string
  /** Foto do usuário (só nas cenas de `PHOTO_SCENES`); some em silêncio se a cena ou o formato não comportar (ver `Scene.photoShown`). */
  photo?: ScenePhoto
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
  /** true quando a foto pedida foi desenhada. */
  photoShown: boolean
}

const EYEBROW: Record<NarrativeRole, string> = {
  abertura: 'ABERTURA', escala: 'O ANO EM NÚMEROS', ritmo: 'O RITMO DO ANO', destaque: 'EM DESTAQUE',
  descoberta: 'DESCOBERTA', consistencia: 'CONSISTÊNCIA', encerramento: 'ENCERRAMENTO',
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

/**
 * Uma cena = um SVG autocontido, na dimensão final. A prévia e o PNG exportado usam exatamente este SVG.
 * Itens opcionais (linha de complemento e barra de referência) saem, nessa ordem, se não couberem no formato;
 * o texto continua informando os valores, então nada essencial se perde.
 */
export function renderScene(d: Discovery, o: SceneOptions): Scene {
  const full = renderSceneOnce(d, o)
  if (!full.overflow) return full
  const variants: Discovery[] = []
  if (d.complement) variants.push({ ...d, complement: undefined })
  if (d.chart?.kind === 'compare' && d.chart.reference) variants.push({ ...d, complement: undefined, chart: { ...d.chart, reference: undefined } })
  for (const v of variants) {
    const s = renderSceneOnce(v, o)
    if (!s.overflow) return s
  }
  return variants.length ? renderSceneOnce(variants.at(-1)!, o) : full
}

function renderSceneOnce(d: Discovery, o: SceneOptions): Scene {
  const fmt = FORMATS[o.format]
  const tone: ToneId = !o.tone || o.tone === 'off' ? 'base' : o.tone === 'auto' ? autoTone(d.id) : o.tone
  const pal = tonePalette(PALETTES[o.palette], tone)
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
  const explanation = o.subtitle ?? d.cardText ?? d.explanation
  // Rodapé do card: só o que situa o número (recorte, período, esteira). A definição técnica da métrica fica no painel ("Origem e limitações").
  const indoor = d.evidence.indoor === 'incluida' ? ' · com esteira' : d.evidence.indoor === 'excluida' ? ' · sem esteira' : ''
  const foot = fitWrapped(`${d.evidence.scope} · ${formatShortRange(d.evidence.period.from, d.evidence.period.to)}${indoor}`, innerW, TYPE.footnote, TYPE.footnote, 3, 'text', 400, measure)
  const footH = foot.lines.length * TYPE.footnote * 1.35

  const maxTitle = special ? TYPE.title[o.format] * 1.1 : TYPE.title[o.format]
  const maxExplLines = o.format === 'story' ? 8 : o.format === 'feed' ? 6 : 5
  const minHero = d.chart?.kind === 'duo' ? 480 : d.chart?.kind === 'scoreboard' ? 440 : d.chart?.kind === 'compare' && d.chart.reference ? 520 : MIN_HERO[d.visual === 'big-number' && special ? 'big-number' : d.visual] ?? 300
  const headerH = 70
  // O placar já é a explicação do encerramento (a frase repetiria os mesmos números); se o usuário editar o subtítulo, ele aparece.
  const drawExpl = !(d.chart?.kind === 'scoreboard' && o.subtitle === undefined)
  const compSize = o.format === 'story' ? 46 : o.format === 'feed' ? 42 : 38
  const comp = d.complement ? fitWrapped(d.complement.text, innerW, compSize, 30, 2, 'display', 600, measure) : undefined
  const compH = comp ? comp.lines.length * comp.size * 1.12 + 10 + 30 : 0
  const gaps = 2 + (drawExpl ? 1 : 0) + (comp ? 1 : 0)

  // Reduz título e explicação até o herói ter altura mínima (nunca corta texto).
  let tSize = maxTitle, eSize = TYPE.explanation.max
  let tFit = fitWrapped(title, innerW, tSize, TYPE.title.min, 3, 'display', 700, measure)
  let eFit = fitWrapped(explanation, innerW, eSize, TYPE.explanation.min, maxExplLines, 'text', 400, measure)
  const heightsFor = () => ({ t: tFit.lines.length * tFit.size * 1.0, e: drawExpl ? eFit.lines.length * eFit.size * LAYOUT.lineHeight : 0 })
  const avail = () => bottom - top - headerH - footH - gap * gaps - heightsFor().t - heightsFor().e - compH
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
  const heroRect = { x: L, y: 0, w: innerW, h: heroH }
  // Ordem vertical: [título] herói [complemento] [título] explicação. O complemento fica colado ao número que ele comenta.
  let cursor = top + headerH
  const place = (h: number) => { const at = cursor; cursor += h + gap; return at }
  let titleTop = 0, heroTop = 0, compTop = 0, explTop = 0
  if (heroFirst) { heroTop = place(heroH); if (comp) compTop = place(compH); titleTop = place(tH) }
  else { titleTop = place(tH); heroTop = place(heroH); if (comp) compTop = place(compH) }
  explTop = cursor
  heroRect.y = heroTop
  const footTop = bottom - footH

  // ----- desenho -----
  let body = `<rect width="${W}" height="${H}" fill="${pal.bg}"/>`
  body += txt(L, yHeader + 28, EYEBROW[d.role], { size: TYPE.eyebrow, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.ink, ls: 4 })
  if (o.signature !== false) body += txt(L + innerW, yHeader + 28, 'RITMO WRAPPED', { size: TYPE.signature, role: 'display', weight: 600, fill: pal.muted, anchor: 'end', ls: 3 })

  tFit.lines.forEach((l, i) => {
    body += txt(L, titleTop + tFit.size * 0.82 + i * tFit.size, l, { size: tFit.size, role: 'display', weight: 700, fill: pal.ink })
  })
  // Foto: no alto do herói (cena alta) ou ao lado do número (cena larga e baixa); sem lugar para as duas coisas, não aparece.
  let numRect = heroRect
  let photoShown = false
  if (o.photo && PHOTO_SCENES.has(d.id) && isUsablePhoto(o.photo)) {
    const g = 24
    const minNum = d.chart?.kind === 'scoreboard' ? 440 : 250
    let box: { x: number; y: number; w: number; h: number } | undefined
    if (heroH - minNum - g >= 280) {
      const ph = Math.min(heroH * 0.6, heroH - minNum - g)
      box = { x: L, y: heroRect.y, w: innerW, h: ph }
      numRect = { x: L, y: heroRect.y + ph + g, w: innerW, h: heroH - ph - g }
    } else if (d.chart?.kind !== 'scoreboard' && heroH >= 300 && innerW >= 800) {
      const pw = Math.round(innerW * 0.46)
      box = { x: L, y: heroRect.y, w: pw, h: heroH }
      numRect = { x: L + pw + g, y: heroRect.y, w: innerW - pw - g, h: heroH }
    }
    if (box) { body += photoMarkup(o.photo, box, 'foto'); photoShown = true }
  }
  const hctx: HeroCtx = { rect: numRect, pal, measure, anchorBottom: heroFirst === false && special }
  body += d.id === 'opening' || (d.id === 'closing' && !d.chart)
    ? bigNumber({ ...hctx, anchorBottom: false, center: true }, d.headline.value, d.headline.unit, o.format === 'story' ? 520 : 400)
    : renderChartHero(hctx, d.chart, d.headline)
  if (comp && d.complement) body += complementBlock(L, compTop, comp.lines, comp.size, d.complement.tag, pal)
  if (drawExpl) eFit.lines.forEach((l, i) => {
    body += txt(L, explTop + eFit.size * 1.0 + i * eFit.size * LAYOUT.lineHeight, l, { size: eFit.size, weight: 400, fill: pal.ink })
  })
  foot.lines.forEach((l, i) => {
    body += txt(L, footTop + TYPE.footnote * 1.05 + i * TYPE.footnote * 1.35, l, { size: TYPE.footnote, weight: 400, fill: pal.muted })
  })

  const alt = `${title}: ${d.headline.value}${d.headline.unit ? ' ' + d.headline.unit : ''}. ${explanation}${photoShown ? ' Com foto escolhida por você.' : ''}`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}" data-overflow="${overflow}" data-scene="${esc(d.id)}">`
    + `<title>${esc(title)}</title>`
    + (o.fontCss ? `<style>${o.fontCss}</style>` : '')
    + body + '</svg>'
  void r
  void FONT_STACK
  return { svg, width: W, height: H, overflow, alt, photoShown }
}
