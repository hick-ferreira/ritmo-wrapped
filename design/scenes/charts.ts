import type { ChartData } from '../../domain/discoveries/types'
import { dayNumber, formatDayMonth } from '../../utils/dates'
import { formatInteger, formatKm } from '../../utils/formatters'
import { fitOneLine, fitWrapped, esc, type Measurer } from '../text'
import { FONT_STACK, type FontRole, type Palette } from '../tokens'

export type Rect = { x: number; y: number; w: number; h: number }
export type HeroCtx = { rect: Rect; pal: Palette; measure: Measurer; anchorBottom: boolean; center?: boolean }

type TextOpts = { size: number; role?: FontRole; weight?: number; fill: string; anchor?: 'start' | 'middle' | 'end'; ls?: number }

export function txt(x: number, y: number, s: string, o: TextOpts): string {
  const role = o.role ?? 'text'
  return `<text x="${r(x)}" y="${r(y)}" font-family="${FONT_STACK[role]}" font-size="${r(o.size)}" font-weight="${o.weight ?? (role === 'display' ? 700 : 400)}" fill="${o.fill}"${o.anchor && o.anchor !== 'start' ? ` text-anchor="${o.anchor}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(s)}</text>`
}
export const r = (n: number) => Math.round(n * 10) / 10
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  w <= 0 || h <= 0 ? '' : `<rect x="${r(x)}" y="${r(y)}" width="${r(Math.max(w, 0))}" height="${r(Math.max(h, 0))}" fill="${fill}"${rx ? ` rx="${rx}"` : ''}/>`

/** Altura mínima que cada composição precisa para ficar legível. */
export const MIN_HERO: Record<string, number> = {
  'big-number': 240, 'monthly-bars': 380, 'calendar-grid': 400, 'streak-strip': 420, 'week-profile': 380,
  'hour-profile': 340, 'milestone-line': 400, 'comparison-bars': 300, 'progress-ring': 440,
}

// ---------- número monumental ----------
export function bigNumber(c: HeroCtx, value: string, unit: string | undefined, maxSize: number): string {
  const { rect: R, pal, measure } = c
  const barH = 12, gap = 28
  const unitLines = unit ? 1 : 0
  let size = Math.min(maxSize, fitOneLine(value, R.w, maxSize, 'display', 700, measure))
  const unitSize = (s: number) => Math.max(44, Math.min(72, s * 0.2))
  const need = (s: number) => barH + gap + s * 0.74 + (unitLines ? gap + unitSize(s) * 1.1 : 0)
  while (need(size) > R.h && size > 90) size -= 6
  let us = unitSize(size)
  let uLines: string[] = []
  if (unit) {
    const f = fitWrapped(unit, R.w, us, 40, 2, 'display', 600, measure, 1)
    us = f.size; uLines = f.lines
  }
  const total = barH + gap + size * 0.74 + (uLines.length ? gap * 0.8 + uLines.length * us * 1.05 : 0)
  const top = c.anchorBottom ? R.y + R.h - total : c.center ? R.y + Math.max(0, (R.h - total) / 2) : R.y
  const base = top + barH + gap + size * 0.74
  let out = rect(R.x, top, 96, barH, pal.accent)
  out += txt(R.x, base, value, { size, role: 'display', weight: 700, fill: pal.ink })
  uLines.forEach((l, i) => { out += txt(R.x, base + gap * 0.8 + us * 0.8 + i * us * 1.05, l, { size: us, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.ink, ls: 1 }) })
  return out
}

// ---------- placar de encerramento ----------
/** Ano em destaque e, abaixo, 2 a 4 números do ano em duas colunas. Os textos vêm prontos da descoberta. */
function scoreboard(c: HeroCtx, year: string, cells: { value: string; unit?: string; label: string }[]): string {
  const { rect: R, pal, measure } = c
  const compact = R.h < 560
  const yearH = Math.min(compact ? 150 : 260, R.h * (compact ? 0.3 : 0.28))
  let out = bigNumber({ ...c, rect: { ...R, h: yearH }, anchorBottom: false, center: false }, year, undefined, 300)
  const rows = Math.ceil(cells.length / 2)
  const colGap = 48, rowGap = compact ? 18 : 36
  const gridTop = R.y + yearH + (compact ? 34 : 72)
  const cellH = (R.y + R.h - gridTop - (rows - 1) * rowGap) / rows
  const colW = (R.w - colGap) / 2
  const labelSize = compact ? 28 : 32
  const valueMax = Math.max(40, Math.min(190, (cellH - 22 - 16 - labelSize * 1.3) / 0.74))
  // Um só tamanho de número para o placar inteiro: o maior em que TODAS as células cabem na coluna (alinhamento limpo).
  const widthAt = (cell: { value: string; unit?: string }, s: number) =>
    measure(cell.value, s, 'display', 700) + (cell.unit ? s * 0.12 + measure(cell.unit, s * 0.34, 'display', 600) : 0)
  let size = valueMax
  while (size > 40 && cells.some((cell) => widthAt(cell, size) > colW)) size -= 4
  cells.forEach((cell, i) => {
    const col = i % 2, row = Math.floor(i / 2)
    const x = R.x + col * (colW + colGap)
    const y = gridTop + row * (cellH + rowGap)
    out += rect(x, y, colW, i === 0 ? 6 : 3, i === 0 ? pal.accent : pal.line)
    const base = y + 22 + size * 0.74
    out += txt(x, base, cell.value, { size, role: 'display', weight: 700, fill: pal.ink })
    if (cell.unit) out += txt(x + measure(cell.value, size, 'display', 700) + size * 0.12, base, cell.unit, { size: size * 0.34, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.ink })
    out += txt(x, base + 16 + labelSize, cell.label, { size: labelSize, weight: 400, fill: pal.muted })
  })
  return out
}

// ---------- duas faixas lado a lado (ex.: melhor ritmo por distância) ----------
/** Linhas empilhadas: rótulo da faixa, número grande com unidade e um detalhe curto (distância e data). */
function duo(c: HeroCtx, rows: { label: string; value: string; unit: string; detail: string }[]): string {
  const { rect: R, pal, measure } = c
  const n = rows.length
  const rowGap = 30, labelSize = 32, detailSize = 32, pad = 20
  const rowH = (R.h - (n - 1) * rowGap) / n
  const avail = rowH - pad - labelSize * 1.3 - 14 - detailSize * 1.5
  // Um só tamanho de número para todas as linhas (alinhamento limpo), o maior em que a mais larga cabe.
  let size = Math.max(60, Math.min(190, avail / 0.74))
  const widthAt = (r: { value: string; unit: string }, s: number) => measure(r.value, s, 'display', 700) + s * 0.12 + measure(r.unit, s * 0.34, 'display', 600)
  while (size > 60 && rows.some((r) => widthAt(r, size) > R.w)) size -= 4
  let out = ''
  rows.forEach((row, i) => {
    const y = R.y + i * (rowH + rowGap)
    out += rect(R.x, y, R.w, i === 0 ? 6 : 3, i === 0 ? pal.accent : pal.line)
    out += txt(R.x, y + pad + labelSize * 0.85, row.label, { size: labelSize, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.muted, ls: 2 })
    const base = y + pad + labelSize * 1.3 + 14 + size * 0.74
    out += txt(R.x, base, row.value, { size, role: 'display', weight: 700, fill: pal.ink })
    out += txt(R.x + measure(row.value, size, 'display', 700) + size * 0.12, base, row.unit, { size: size * 0.34, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.ink })
    out += txt(R.x, base + detailSize * 1.3, row.detail, { size: detailSize, weight: 400, fill: pal.muted })
  })
  return out
}

/** Linha de complemento (equivalência, conversão ou diferença observada) + selo da sua natureza. */
export function complementBlock(x: number, y: number, lines: string[], size: number, tag: string, pal: Palette): string {
  let out = ''
  lines.forEach((l, i) => { out += txt(x, y + size * 0.84 + i * size * 1.12, l, { size, role: 'display', weight: 600, fill: pal.ink }) })
  const tagY = y + lines.length * size * 1.12 + 10
  out += txt(x, tagY + 22, tag, { size: 24, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.muted, ls: 3 })
  return out
}

// ---------- barras (meses e dias da semana) ----------
type BarOpts = {
  /** Texto de mês parcial por barra (ex.: "até 16/12"); a barra vira contorno tracejado e ganha nota de rodapé. */
  partial?: (string | undefined)[]
  /** Linha de média (mesma unidade dos valores) e seu texto. */
  average?: { value: number; text: string }
  /** Rótulo de valor em todas as barras (dias da semana) ou só na menor barra completa (meses). */
  labelAll?: (v: number) => string
  labelMin?: (v: number) => string
}
function bars(c: HeroCtx, items: { label: string; value?: number; state?: 'ok' | 'empty' | 'outside' }[], highlight: number | undefined, valueText: string, opts: BarOpts = {}): string {
  const { rect: R, pal, measure } = c
  const labelSize = 30, topPad = 64
  const notes = items.map((it, i) => (opts.partial?.[i] ? `${it.label}: dados só ${opts.partial[i]}` : undefined)).filter((n): n is string => !!n)
  const noteSize = 26
  const labelH = 50 + (notes.length ? 46 : 0)
  const maxV = Math.max(...items.map((i) => i.value ?? 0), 1)
  const minIdx = opts.labelMin
    ? items.reduce((best, it, i) => (it.state !== 'outside' && !opts.partial?.[i] && (it.value ?? 0) > 0 && i !== highlight && (best < 0 || it.value! < items[best]!.value!) ? i : best), -1)
    : -1
  const colW = R.w / items.length
  const bw = colW * 0.62
  const baseY = R.y + R.h - labelH
  const maxH = baseY - (R.y + topPad)
  let out = rect(R.x, baseY, R.w, 3, pal.line)
  /** Caixas dos textos já desenhados, para o rótulo do menor valor nunca encostar neles. */
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = []
  items.forEach((it, i) => {
    const cx = R.x + colW * i + colW / 2
    const hi = i === highlight
    if (it.value !== undefined && it.value > 0) {
      const h = Math.max(6, (it.value / maxV) * maxH)
      if (opts.partial?.[i]) out += `<rect x="${r(cx - bw / 2 + 1.5)}" y="${r(baseY - h + 1.5)}" width="${r(bw - 3)}" height="${r(h - 3)}" fill="none" stroke="${hi ? pal.accent : pal.muted}" stroke-width="3" stroke-dasharray="9 7"/>`
      else out += rect(cx - bw / 2, baseY - h, bw, h, hi ? pal.accent : pal.muted)
      if (!hi && opts.labelAll) out += txt(cx, baseY - h - 12, opts.labelAll(it.value), { size: 28, role: 'display', weight: 600, fill: pal.muted, anchor: 'middle' })
      if (hi) {
        const sz = Math.min(40, fitOneLine(valueText, colW * 2.4, 40, 'display', 700, measure))
        const x = Math.min(Math.max(cx, R.x + measure(valueText, sz, 'display', 700) / 2), R.x + R.w - measure(valueText, sz, 'display', 700) / 2)
        out += txt(x, baseY - h - 14, valueText, { size: sz, role: 'display', weight: 700, fill: pal.ink, anchor: 'middle' })
        const vw = measure(valueText, sz, 'display', 700)
        taken.push({ x0: x - vw / 2, x1: x + vw / 2, y0: baseY - h - 14 - sz, y1: baseY - h - 14 })
      }
    } else if (it.state === 'outside') out += `<rect x="${r(cx - bw / 2)}" y="${r(baseY - 22)}" width="${r(bw)}" height="22" fill="none" stroke="${pal.muted}" stroke-width="2" stroke-dasharray="6 5"/>`
    else {
      out += rect(cx - bw / 2, baseY - 6, bw, 6, pal.line)
      // Contagem zero é um dado verdadeiro (nenhuma atividade neste dia): aparece escrita, não some.
      if (opts.labelAll && it.value === 0) out += txt(cx, baseY - 18, opts.labelAll(0), { size: 28, role: 'display', weight: 600, fill: pal.muted, anchor: 'middle' })
    }
    out += txt(cx, baseY + 38, opts.partial?.[i] ? `${it.label}*` : it.label, { size: labelSize, fill: hi ? pal.ink : pal.muted, anchor: 'middle', weight: hi ? 600 : 400 })
  })
  if (opts.average && opts.average.value > 0) {
    const ay = baseY - (opts.average.value / maxV) * maxH
    const label = `média ${opts.average.text}`
    const lw = measure(label, 28, 'display', 600) + 20
    out += `<line x1="${r(R.x)}" y1="${r(ay)}" x2="${r(R.x + R.w)}" y2="${r(ay)}" stroke="${pal.ink}" stroke-width="3" stroke-dasharray="12 9"/>`
    out += rect(R.x + R.w - lw, ay - 38, lw, 34, pal.bg)
    out += txt(R.x + R.w - 10, ay - 12, label, { size: 28, role: 'display', weight: 600, fill: pal.ink, anchor: 'end' })
    taken.push({ x0: R.x + R.w - lw, x1: R.x + R.w, y0: ay - 38, y1: ay - 4 })
  }
  // Rótulo do menor valor: por último, e só se não encostar em outro texto (em históricos curtos os vizinhos têm alturas parecidas).
  if (minIdx >= 0) {
    const v = items[minIdx]!.value!
    const text = opts.labelMin!(v)
    const tw = measure(text, 28, 'display', 600)
    const cx = R.x + colW * minIdx + colW / 2
    const h = Math.max(6, (v / maxV) * maxH)
    const box = { x0: cx - tw / 2 - 6, x1: cx + tw / 2 + 6, y0: baseY - h - 12 - 28, y1: baseY - h - 12 + 6 }
    const clash = taken.some((t) => box.x0 < t.x1 && box.x1 > t.x0 && box.y0 < t.y1 && box.y1 > t.y0)
    if (!clash && box.x0 >= R.x && box.x1 <= R.x + R.w) out += txt(cx, baseY - h - 12, text, { size: 28, role: 'display', weight: 600, fill: pal.muted, anchor: 'middle' })
  }
  if (notes.length) {
    const nt = `* ${notes.join(' · ')}`
    const size = Math.min(noteSize, fitOneLine(nt, R.w, noteSize, 'text', 400, measure))
    out += txt(R.x, baseY + 38 + 50, nt, { size, fill: pal.muted })
  }
  return out
}

// ---------- legenda ----------
type LegendItem = { fill: string; label: string }
const LEGEND_SIZE = 28
/** Legenda horizontal; se não couber numa linha, empilha. Devolve o desenho e a altura ocupada. */
function legend(c: HeroCtx, x: number, y: number, w: number, items: LegendItem[]): { svg: string; h: number } {
  const { measure, pal } = c
  const sw = 24, gapIn = 12, gapItem = 36, lineH = 40
  const widths = items.map((it) => sw + gapIn + measure(it.label, LEGEND_SIZE, 'text', 400))
  const oneRow = widths.reduce((a, b) => a + b, 0) + gapItem * (items.length - 1) <= w
  let svg = ''
  let cx = x, cy = y
  items.forEach((it, i) => {
    if (!oneRow && i > 0) { cx = x; cy += lineH }
    svg += rect(cx, cy + 4, sw, sw, it.fill)
    svg += txt(cx + sw + gapIn, cy + 26, it.label, { size: LEGEND_SIZE, fill: pal.muted })
    cx += widths[i]! + gapItem
  })
  return { svg, h: (oneRow ? 1 : items.length) * lineH + 8 }
}
const legendHeight = (c: HeroCtx, w: number, items: LegendItem[]) => legend(c, 0, 0, w, items).h

// ---------- grade de células (calendário e sequências) ----------
function cellGrid(c: HeroCtx, area: Rect, flags: ('on' | 'hi' | 'off')[], cols: number): string {
  const { pal } = c
  const rows = Math.ceil(flags.length / cols)
  const cell = Math.min(area.w / cols, area.h / rows)
  const pad = cell * 0.16
  const gridW = cell * cols
  let out = ''
  flags.forEach((f, i) => {
    const col = i % cols, row = Math.floor(i / cols)
    const fill = f === 'hi' ? pal.accent : f === 'on' ? pal.muted : pal.line
    out += rect(area.x + (area.w - gridW) / 2 + col * cell + pad / 2, area.y + row * cell + pad / 2, cell - pad, cell - pad, fill)
  })
  return out
}

/** Colunas que maximizam o tamanho da célula numa área. */
function bestCols(n: number, w: number, h: number): number {
  let best = 1, bestCell = 0
  for (let cols = 1; cols <= n; cols++) {
    const cell = Math.min(w / cols, h / Math.ceil(n / cols))
    if (cell > bestCell) { bestCell = cell; best = cols }
  }
  return best
}

/** Calendário com uma linha por mês e uma coluna por dia do mês (nunca parece "zero" fora do período: célula omitida). */
function calendar(c: HeroCtx, area: Rect, from: string, to: string, active: Set<string>): string {
  const labelW = 78
  const months: { y: number; m: number }[] = []
  for (let y = +from.slice(0, 4), m = +from.slice(5, 7); y * 12 + m <= +to.slice(0, 4) * 12 + +to.slice(5, 7); m === 12 ? (y++, (m = 1)) : m++) months.push({ y, m })
  const gridW = area.w - labelW
  const cellW = gridW / 31
  // A grade nunca passa da área recebida (a legenda fica logo abaixo); o rótulo do mês acompanha a altura da linha.
  const rowH = Math.min(area.h / months.length, 46)
  const monthSize = Math.min(30, Math.max(20, rowH * 0.92))
  const pad = Math.min(cellW, rowH) * 0.18
  const rowsH = rowH * months.length
  const y0 = area.y + Math.max(0, (area.h - rowsH) / 2)
  let out = ''
  months.forEach(({ y, m }, row) => {
    const key = (d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
    out += txt(area.x, y0 + row * rowH + rowH * 0.74, MONTH_SHORT[m - 1]!, { size: monthSize, fill: c.pal.muted })
    for (let d = 1; d <= last; d++) {
      const k = key(d)
      if (k < from || k > to) continue
      out += rect(area.x + labelW + (d - 1) * cellW + pad / 2, y0 + row * rowH + pad / 2, cellW - pad, rowH - pad, active.has(k) ? c.pal.accent : c.pal.line)
    }
  })
  return out
}

const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

// ---------- composições por tipo de gráfico ----------
export function renderChartHero(c: HeroCtx, chart: ChartData | undefined, headline: { value: string; unit?: string }): string {
  const R = c.rect
  const { pal, measure } = c
  switch (chart?.kind) {
    case 'months': {
      const hl = chart.months.findIndex((m) => m.month === chart.highlight)
      return bars(c, chart.months.map((m) => ({ label: m.label, value: m.meters, state: m.status === 'outside-coverage' ? 'outside' : m.status === 'no-activities' ? 'empty' : 'ok' })), hl, `${headline.value} ${headline.unit ?? ''}`.trim(), {
        partial: chart.months.map((m) => m.partial),
        average: chart.averageMeters ? { value: chart.averageMeters, text: `${formatInteger(Math.round(chart.averageMeters / 1000))} km` } : undefined,
        labelMin: (v) => `${formatInteger(Math.round(v / 1000))} km`,
      })
    }
    case 'duo':
      return duo(c, chart.rows)
    case 'scoreboard':
      return scoreboard(c, headline.value, chart.cells)
    case 'week':
      return bars(c, chart.labels.map((l, i) => ({ label: l, value: chart.counts[i] })), chart.highlight, formatInteger(chart.counts[chart.highlight]!), { labelAll: (v) => formatInteger(v) })
    case 'calendar': {
      // Sem espaço para número + 12 linhas legíveis (ex.: quadrado), o número fica a cargo do título e da explicação.
      const showNum = R.h >= 640
      // Número enxuto: a grade de 12 meses precisa de altura para as linhas ficarem legíveis.
      const numH = showNum ? Math.min(R.h * 0.3, 210) : 0
      const num = showNum ? bigNumber({ ...c, rect: { ...R, h: numH }, anchorBottom: false }, headline.value, headline.unit, 320) : ''
      const items: LegendItem[] = [{ fill: pal.accent, label: 'dia com atividade' }, { fill: pal.line, label: 'dia sem atividade' }]
      const lg = legendHeight(c, R.w, items)
      const area = { x: R.x, y: R.y + (showNum ? numH + 36 : 0), w: R.w, h: R.h - (showNum ? numH + 36 : 0) - lg - 16 }
      return num + calendar(c, area, chart.from, chart.to, new Set(chart.activeDays)) + legend(c, R.x, R.y + R.h - lg, R.w, items).svg
    }
    case 'streak': {
      const numH = Math.min(R.h * 0.5, 300)
      const num = bigNumber({ ...c, rect: { ...R, h: numH }, anchorBottom: false }, headline.value, headline.unit, 320)
      const flags = chart.flags.map((f, i): 'on' | 'hi' | 'off' => (i >= chart.start && i < chart.start + chart.length ? 'hi' : f ? 'on' : 'off'))
      const un = chart.unit === 'semana' ? 'semanas' : 'dias'
      const items: LegendItem[] = [{ fill: pal.accent, label: `maior sequência: ${chart.length} ${un}` }]
      if (flags.includes('on')) items.push({ fill: pal.muted, label: `outras ${un} com atividade` })
      if (flags.includes('off')) items.push({ fill: pal.line, label: `${un} sem atividade` })
      const lg = legendHeight(c, R.w, items)
      const area = { x: R.x, y: R.y + numH + 36, w: R.w, h: R.h - numH - 36 - lg - 16 }
      return num + cellGrid(c, area, flags, bestCols(flags.length, area.w, area.h)) + legend(c, R.x, R.y + R.h - lg, R.w, items).svg
    }
    case 'daypart': {
      const rowH = Math.min(120, R.h / chart.labels.length)
      const max = Math.max(...chart.counts, 1)
      const labelW = 250
      let out = ''
      chart.labels.forEach((l, i) => {
        const y = R.y + i * rowH
        const hi = i === chart.highlight
        const bw = ((R.w - labelW - 150) * chart.counts[i]!) / max
        out += txt(R.x, y + rowH * 0.62, l, { size: 38, role: 'display', weight: hi ? 700 : 500, fill: hi ? pal.ink : pal.muted })
        out += rect(R.x + labelW, y + rowH * 0.22, R.w - labelW - 150, rowH * 0.5, pal.line)
        out += rect(R.x + labelW, y + rowH * 0.22, Math.max(bw, chart.counts[i]! > 0 ? 6 : 0), rowH * 0.5, hi ? pal.accent : pal.muted)
        out += txt(R.x + R.w, y + rowH * 0.62, formatInteger(chart.counts[i]!), { size: 38, role: 'display', weight: 700, fill: pal.ink, anchor: 'end' })
      })
      return out
    }
    case 'milestone': {
      const padL = 130, padB = 60, padT = 50
      const plot = { x: R.x + padL, y: R.y + padT, w: R.w - padL - 20, h: R.h - padT - padB }
      const pts = chart.points
      const x0 = dayNumber(pts[0]!.day)!, x1 = dayNumber(pts.at(-1)!.day)!
      const maxM = pts.at(-1)!.cumulativeMeters
      const px = (d: string) => plot.x + (x1 === x0 ? plot.w : ((dayNumber(d)! - x0) / (x1 - x0)) * plot.w)
      const py = (m: number) => plot.y + plot.h - (m / maxM) * plot.h
      let out = ''
      const step = maxM / 1000 >= 1500 ? 1_000_000 : 500_000
      for (let t = step; t <= maxM; t += step) {
        out += rect(plot.x, py(t), plot.w, 2, pal.line)
        out += txt(R.x, py(t) + 11, formatInteger(t / 1000), { size: 30, fill: pal.muted })
      }
      out += rect(plot.x, plot.y + plot.h, plot.w, 3, pal.line)
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${r(px(p.day))} ${r(py(p.cumulativeMeters))}`).join(' ')
      out += `<path d="${d}" fill="none" stroke="${pal.accent}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>`
      const top = chart.marks.at(-1)
      if (top) {
        const mx = px(top.day), my = py(top.thresholdMeters)
        out += `<circle cx="${r(mx)}" cy="${r(my)}" r="18" fill="${pal.ink}" stroke="${pal.accent}" stroke-width="8"/>`
        const label = `${formatInteger(top.thresholdMeters / 1000)} km · ${formatDayMonth(top.day)}`
        const lw = measure(label, 34, 'display', 700)
        const lx = mx + lw + 30 > R.x + R.w ? mx - 30 : mx + 30
        out += txt(lx, my - 28, label, { size: 34, role: 'display', weight: 700, fill: pal.ink, anchor: lx < mx ? 'end' : 'start' })
      }
      out += txt(plot.x, plot.y + plot.h + 44, 'km acumulados', { size: 30, fill: pal.muted })
      return out
    }
    case 'compare': {
      const rows = [chart.a, chart.b, ...(chart.reference ? [chart.reference] : [])]
      const max = Math.max(...rows.map((x) => x.value))
      const sumH = R.h >= 400 ? 120 : 0
      const rowH = Math.min(230, (R.h - sumH) / rows.length)
      const oy = R.y + Math.max(0, (R.h - rows.length * rowH - sumH) / 2)
      const fs = Math.min(44, rowH * 0.2), vs = Math.min(52, rowH * 0.24), th = Math.min(64, rowH * 0.28)
      let out = ''
      for (const [i, it] of rows.entries()) {
        const y = oy + i * rowH
        const bw = (it.value / max) * R.w
        const hi = i === 1
        const isRef = i === 2
        out += txt(R.x, y + vs * 0.95, it.label, { size: fs, role: 'display', weight: 600, fill: hi ? pal.ink : pal.muted })
        out += txt(R.x + R.w, y + vs * 0.95, it.text, { size: vs, role: 'display', weight: 700, fill: isRef ? pal.muted : pal.ink, anchor: 'end' })
        const by = y + vs * 0.95 + 16
        out += rect(R.x, by, R.w, th, pal.line)
        // Referência (ano anterior inteiro): só contorno tracejado, para não competir com a comparação do mesmo período.
        out += isRef
          ? `<rect x="${r(R.x + 1.5)}" y="${r(by + 1.5)}" width="${r(Math.max(bw - 3, 0))}" height="${r(th - 3)}" fill="none" stroke="${pal.muted}" stroke-width="3" stroke-dasharray="10 8"/>`
          : rect(R.x, by, bw, th, hi ? pal.accent : pal.muted)
      }
      if (sumH) {
        const text = `${headline.value}${headline.unit ? ' ' + headline.unit : ''}`
        const size = Math.min(96, fitOneLine(text, R.w, 96, 'display', 700, measure))
        out += txt(R.x, oy + rows.length * rowH + 24 + size * 0.8, text, { size, role: 'display', weight: 700, fill: pal.accentTextSafe ? pal.accent : pal.ink })
      }
      return out
    }
    case 'ring': {
      const rad = Math.min(R.w, R.h) / 2 - 30
      const cx = R.x + R.w / 2, cy = R.y + R.h / 2
      const frac = chart.value >= 1 ? chart.value % 1 || 1 : chart.value
      const a = frac * Math.PI * 2 - Math.PI / 2
      const [ex, ey] = [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]
      const large = frac > 0.5 ? 1 : 0
      let out = `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}" fill="none" stroke="${pal.line}" stroke-width="44"/>`
      out += frac >= 0.999
        ? `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}" fill="none" stroke="${pal.accent}" stroke-width="44"/>`
        : `<path d="M${r(cx)} ${r(cy - rad)} A${r(rad)} ${r(rad)} 0 ${large} 1 ${r(ex)} ${r(ey)}" fill="none" stroke="${pal.accent}" stroke-width="44"/>`
      const inner = rad * 1.5
      const size = fitOneLine(headline.value, inner, rad * 0.9, 'display', 700, measure)
      out += txt(cx, cy + size * 0.28, headline.value, { size, role: 'display', weight: 700, fill: pal.ink, anchor: 'middle' })
      const lab = chart.label
      const ls = Math.min(46, fitOneLine(lab, inner, 46, 'display', 600, measure))
      out += txt(cx, cy + size * 0.28 + ls * 1.4, lab, { size: ls, role: 'display', weight: 600, fill: pal.muted, anchor: 'middle' })
      return out
    }
    default:
      return bigNumber({ ...c, center: true }, headline.value, headline.unit, 460)
  }
}

export { formatKm }
