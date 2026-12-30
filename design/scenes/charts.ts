import type { ChartData } from '../../domain/discoveries/types'
import { dayNumber, formatDayMonth } from '../../utils/dates'
import { formatInteger, formatKm } from '../../utils/formatters'
import { fitOneLine, fitWrapped, esc, type Measurer } from '../text'
import { FONT_STACK, RADIUS, type FontRole, type Palette } from '../tokens'

export type Rect = { x: number; y: number; w: number; h: number }
export type HeroCtx = { rect: Rect; pal: Palette; measure: Measurer; anchorBottom: boolean; center?: boolean; /** Prévia animada (docs/VISUAL_SYSTEM.md §20). O PNG nunca anima: sempre o quadro final. */ motion?: boolean }

/** Envolve um trecho numa animação de entrada (só na prévia). mu = sobe e aparece, mf = aparece, mx = cresce da esquerda, mp = surge de pequeno. */
export const mo = (c: { motion?: boolean }, cls: 'mu' | 'mf' | 'mx' | 'mp', i: number, inner: string, base = 150): string =>
  c.motion && inner ? `<g class="m ${cls}" style="--d:${base + i * 140}ms">${inner}</g>` : inner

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
  // month-dots: 2 linhas de meses (6 colunas no quadrado) + legenda + até 2 notas de mês parcial ≈ 440 px.
  mosaic: 520, 'month-dots': 440,
  // Relações (docs/VISUAL_SYSTEM.md §18.4): dois painéis, régua com marcos, relógio de 24 h e nuvem de pontos.
  twins: 460, ruler: 360, 'clock-line': 420, scatter: 520,
  // Histórias humanas (§20)
  parts: 460, bookends: 420, holidays: 420, splitdays: 440,
  // Marco: número + grade de casas (legível a partir de ~12 px por casa) + legenda de 2 linhas.
  'km-grid': 440,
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
  const valueTxt = txt(R.x, base, value, { size, role: 'display', weight: 700, fill: pal.ink })
  out += c.motion ? valueTxt.replace('<text ', '<text data-count="1" ') : valueTxt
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

// ---------- direção de arte v2: mosaico de fichas ----------
const crect = (x: number, y: number, w: number, h: number, fill: string, rx = RADIUS) =>
  w <= 0 || h <= 0 ? '' : `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="${r(Math.min(rx, w / 2, h / 2))}" fill="${fill}"/>`

/**
 * Mosaico: a ficha principal ocupa a coluna da esquerda inteira (alta) e as demais empilham à direita.
 * Em área larga e baixa (quadrado), vira uma grade com a principal em cima. A ficha principal usa a cor de
 * destaque como fundo; as outras usam o tom de "linha". Nas fichas só se usa o texto principal (nunca o de apoio).
 */
function mosaic(c: HeroCtx, cells: { label: string; value: string; unit?: string }[]): string {
  const { rect: R, pal, measure } = c
  const n = cells.length
  const gap = 20, padX = 32, padY = 26
  const tall = R.h >= R.w * 0.78 && n >= 3
  type Box = { x: number; y: number; w: number; h: number; main: boolean }
  const boxes: Box[] = []
  if (tall) {
    const leftW = Math.round((R.w - gap) * 0.56)
    boxes.push({ x: R.x, y: R.y, w: leftW, h: R.h, main: true })
    const rest = n - 1, rh = (R.h - gap * (rest - 1)) / rest
    for (let i = 0; i < rest; i++) boxes.push({ x: R.x + leftW + gap, y: R.y + i * (rh + gap), w: R.w - leftW - gap, h: rh, main: false })
  } else {
    const topH = Math.round((R.h - gap) * 0.5)
    boxes.push({ x: R.x, y: R.y, w: R.w, h: topH, main: true })
    const rest = n - 1, cols = rest <= 3 ? rest : 2
    const rows = Math.ceil(rest / cols), rh = (R.h - topH - gap - gap * (rows - 1)) / rows
    const cw = (R.w - gap * (cols - 1)) / cols
    for (let i = 0; i < rest; i++) boxes.push({ x: R.x + (i % cols) * (cw + gap), y: R.y + topH + gap + Math.floor(i / cols) * (rh + gap), w: cw, h: rh, main: false })
  }
  let out = ''
  cells.forEach((cell, i) => {
    const b = boxes[i]!
    const fill = b.main ? pal.accent : pal.line
    const ink = b.main ? pal.bg : pal.ink
    out += crect(b.x, b.y, b.w, b.h, fill)
    const labelSize = b.main ? 34 : 30
    out += txt(b.x + padX, b.y + padY + labelSize * 0.8, cell.label, { size: labelSize, role: 'display', weight: 600, fill: ink, ls: 2 })
    const maxW = b.w - padX * 2
    // Ficha principal: a unidade vai numa linha própria, abaixo do número, para o número usar a largura toda.
    const stackUnit = tall && b.main && !!cell.unit
    const unitSize = stackUnit ? 56 : 0
    const avail = b.h - padY - labelSize * 1.5 - padY - (stackUnit ? unitSize + 14 : 0)
    const widthAt = (s: number) => measure(cell.value, s, 'display', 700) + (cell.unit && !stackUnit ? s * 0.14 + measure(cell.unit, s * 0.3, 'display', 600) : 0)
    let size = Math.max(48, Math.min(b.main ? 360 : 170, avail / 0.74))
    while (size > 48 && widthAt(size) > maxW) size -= 4
    // Número encostado na base da ficha (o rótulo fica no topo): composição editorial, sem miolo vazio.
    const bottom = b.y + b.h - padY
    const base = stackUnit ? bottom - unitSize - 14 : bottom - 6
    out += txt(b.x + padX, base, cell.value, { size, role: 'display', weight: 700, fill: ink })
    if (cell.unit) out += stackUnit
      ? txt(b.x + padX, bottom - 4, cell.unit, { size: unitSize, role: 'display', weight: 600, fill: ink })
      : txt(b.x + padX + measure(cell.value, size, 'display', 700) + size * 0.14, base, cell.unit, { size: size * 0.3, role: 'display', weight: 600, fill: ink })
  })
  return out
}

// ---------- direção de arte v2: dias ativos por mês (um ponto por dia) ----------
/** Escolhe o número de colunas de meses que dá o maior passo entre pontos. */
function monthDotsLayout(R: Rect, n: number): { cols: number; rows: number; pitch: number; bw: number; bh: number; labelH: number; gx: number; gy: number } {
  const labelH = 52, gx = 24, gy = 26
  let best: ReturnType<typeof monthDotsLayout> | undefined
  for (const cols of [1, 2, 3, 4, 6]) {
    if (cols > n) continue
    const rows = Math.ceil(n / cols)
    const bw = (R.w - gx * (cols - 1)) / cols
    const pitch = Math.min(bw / 7, (R.h - gy * (rows - 1) - rows * labelH) / (rows * 5))
    if (!best || pitch > best.pitch) best = { cols, rows, pitch, bw, bh: labelH + pitch * 5, labelH, gx, gy }
  }
  return best!
}

function monthDots(c: HeroCtx, chart: Extract<ChartData, { kind: 'month-dots' }>, legendItems: LegendItem[], notes: string[]): string {
  const { rect: R, pal, measure } = c
  const lg = legend(c, R.x, 0, R.w, legendItems)
  // Uma nota por mês parcial, cada uma numa linha própria (nunca quebrada no meio).
  const noteH = notes.length ? notes.length * 36 + 6 : 0
  const area = { x: R.x, y: R.y, w: R.w, h: R.h - lg.h - noteH - 20 }
  const L = monthDotsLayout(area, chart.months.length)
  const gridW = L.cols * L.bw + (L.cols - 1) * L.gx
  const gridH = L.rows * L.bh + (L.rows - 1) * L.gy
  const y0 = area.y + Math.max(0, (area.h - gridH) / 2)
  const labelSize = 30, countSize = Math.min(48, Math.max(34, L.bw * 0.22))
  let out = ''
  chart.months.forEach((m, i) => {
    const col = i % L.cols, row = Math.floor(i / L.cols)
    const x = R.x + (R.w - gridW) / 2 + col * (L.bw + L.gx)
    const y = y0 + row * (L.bh + L.gy)
    const hi = !!chart.highlight?.includes(m.month)
    const active = new Set(m.activeDays)
    if (hi) out += crect(x - 10, y - 8, L.bw + 20, L.bh + 16, pal.line, 18)
    out += txt(x, y + labelSize * 0.9, m.label.toUpperCase() + (m.partial ? '*' : ''), { size: labelSize, role: 'display', weight: 600, fill: hi ? pal.ink : pal.muted, ls: 1 })
    if (m.status === 'outside-coverage') {
      // Coluna estreita (quadrado, 6 colunas): "sem dados" quebra em duas linhas em vez de invadir a margem.
      const fits = measure('sem dados', 28, 'text', 400) <= L.bw
      if (fits) out += txt(x, y + L.labelH + 36, 'sem dados', { size: 28, fill: pal.muted })
      else { out += txt(x, y + L.labelH + 32, 'sem', { size: 28, fill: pal.muted }); out += txt(x, y + L.labelH + 66, 'dados', { size: 28, fill: pal.muted }) }
      return
    }
    out += txt(x + L.bw, y + countSize * 0.82, String(m.activeDays.length), { size: countSize, role: 'display', weight: 700, fill: hi && pal.accentTextSafe ? pal.accent : pal.ink, anchor: 'end' })
    const gridX = x + (L.bw - L.pitch * 7) / 2
    for (let d = 1; d <= m.daysInMonth; d++) {
      const cx = gridX + ((d - 1) % 7) * L.pitch + L.pitch / 2
      const cy = y + L.labelH + Math.floor((d - 1) / 7) * L.pitch + L.pitch / 2
      out += active.has(d)
        ? `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(L.pitch * 0.38)}" fill="${pal.accent}"/>`
        : `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(Math.max(L.pitch * 0.14, 2.5))}" fill="${pal.muted}"/>`
    }
  })
  const legendTop = R.y + R.h - lg.h - noteH
  out += legend(c, R.x, legendTop, R.w, legendItems).svg
  notes.forEach((l, k) => { out += txt(R.x, legendTop + lg.h + 28 + k * 36, l, { size: 28, fill: pal.muted }) })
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

// ---------- histórias de relações (docs/VISUAL_SYSTEM.md §18.4) ----------
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/**
 * Duas corridas quase iguais: dois painéis (empilhados em área alta, lado a lado em área larga) com data, distância e ritmo,
 * e uma linha com o intervalo entre elas. Primeiro painel na cor de destaque; segundo no tom de "linha".
 */
function twins(c: HeroCtx, chart: Extract<ChartData, { kind: 'twins' }>): string {
  const { rect: R, pal, measure } = c
  const gap = 20, padX = 32, padY = 26, noteH = 70
  const stacked = R.h >= R.w * 0.62
  const areaH = R.h - noteH
  const bw = stacked ? R.w : (R.w - gap) / 2
  const bh = stacked ? (areaH - gap) / 2 : areaH
  let out = ''
  ;[chart.a, chart.b].forEach((it, i) => {
    const x = R.x + (stacked ? 0 : i * (bw + gap)), y = R.y + (stacked ? i * (bh + gap) : 0)
    const ink = i === 0 ? pal.bg : pal.ink
    out += crect(x, y, bw, bh, i === 0 ? pal.accent : pal.line)
    const date = it.date.toUpperCase()
    const labelSize = fitOneLine(date, bw - padX * 2 - date.length * 2, 32, 'display', 600, measure)
    out += txt(x + padX, y + padY + labelSize * 0.8, date, { size: labelSize, role: 'display', weight: 600, fill: ink, ls: 2 })
    const paceSize = Math.min(60, bh * 0.2)
    const paceBase = y + bh - padY
    const paceText = fitOneLine(it.pace, bw - padX * 2, paceSize, 'display', 600, measure)
    out += txt(x + padX, paceBase, it.pace, { size: paceText, role: 'display', weight: 600, fill: ink })
    const avail = bh - padY - 32 * 1.5 - padY - paceSize * 1.5
    const maxW = bw - padX * 2
    const widthAt = (s: number) => measure(it.distance, s, 'display', 700) + s * 0.14 + measure('km', s * 0.3, 'display', 600)
    let size = Math.max(48, Math.min(stacked ? 190 : 150, avail / 0.74))
    while (size > 48 && widthAt(size) > maxW) size -= 4
    const base = paceBase - paceSize * 1.35
    out += txt(x + padX, base, it.distance, { size, role: 'display', weight: 700, fill: ink })
    out += txt(x + padX + measure(it.distance, size, 'display', 700) + size * 0.14, base, 'km', { size: size * 0.3, role: 'display', weight: 600, fill: ink })
  })
  const note = fitOneLine(chart.gapText, R.w, 44, 'display', 600, measure)
  out += txt(R.x, R.y + R.h - 14, chart.gapText, { size: note, role: 'display', weight: 600, fill: pal.ink })
  return out
}

/** Régua do período com marcos de contagem, alternando rótulos acima e abaixo do eixo para nunca se encostarem. */
function ruler(c: HeroCtx, chart: Extract<ChartData, { kind: 'ruler' }>): string {
  const { rect: R, pal, measure } = c
  const x0 = dayNumber(chart.from)!, x1 = dayNumber(chart.to)!
  const span = Math.max(x1 - x0, 1)
  const px = (d: string) => R.x + 24 + clamp((dayNumber(d)! - x0) / span, 0, 1) * (R.w - 48)
  const numSize = Math.min(96, R.h * 0.2), dateSize = 34
  // O conjunto (rótulos acima e abaixo do eixo) fica centrado na área; o eixo nunca sobe além do que os rótulos de cima pedem.
  const aboveExt = 44 + dateSize * 1.25 + numSize * 0.74 + 8
  const belowExt = 68 + numSize * 0.74 + dateSize * 1.35 + 8
  const axisY = R.y + Math.max(aboveExt, (R.h - (aboveExt + belowExt)) / 2 + aboveExt)
  const xs = chart.marks.map((m) => px(m.day))
  let out = rect(R.x, axisY - 4, R.w, 8, pal.line)
  out += rect(Math.min(...xs), axisY - 4, Math.max(...xs) - Math.min(...xs), 8, pal.accent)
  // As pontas do período não levam data: o rodapé da cena já diz de quando a quando, e uma data de ponta quase igual à de um marco só confunde.
  chart.marks.forEach((m, i) => {
    const above = i % 2 === 0
    const date = formatDayMonth(m.day)
    const w = Math.max(measure(m.label, numSize, 'display', 700), measure(date, dateSize, 'text', 400))
    const lx = clamp(xs[i]!, R.x + w / 2, R.x + R.w - w / 2)
    if (above) {
      const dateBase = axisY - 44
      out += rect(xs[i]! - 2, axisY - 36, 4, 32, pal.line)
      out += txt(lx, dateBase, date, { size: dateSize, fill: pal.muted, anchor: 'middle' })
      out += txt(lx, dateBase - dateSize * 1.25, m.label, { size: numSize, role: 'display', weight: 700, fill: pal.ink, anchor: 'middle' })
    } else {
      const numBase = axisY + 68 + numSize * 0.74
      out += txt(lx, numBase, m.label, { size: numSize, role: 'display', weight: 700, fill: pal.ink, anchor: 'middle' })
      out += txt(lx, numBase + dateSize * 1.35, date, { size: dateSize, fill: pal.muted, anchor: 'middle' })
    }
    out += `<circle cx="${r(xs[i]!)}" cy="${r(axisY)}" r="20" fill="${pal.ink}" stroke="${pal.accent}" stroke-width="8"/>`
  })
  return out
}

/** Linha de 24 h com a janela entre o horário mais cedo (bloco acima) e o mais tarde (bloco abaixo). */
type EdgeMarker = { label: string; big: string; detail: string; pos: number }
/** Linha com a janela entre dois marcadores (o primeiro em cima, o último embaixo). Serve ao relógio de 24 h e ao ano. */
function edges(c: HeroCtx, markers: EdgeMarker[], ticks: { pos: number; label: string }[]): string {
  const { rect: R, pal, measure } = c
  const trackH = 44
  const trackY = R.y + R.h * 0.5 - trackH / 2
  const midY = trackY + trackH / 2
  // Recuo nas pontas: o círculo de um marcador no começo ou no fim não passa da margem de segurança.
  const pad = 36
  const px = (pos: number) => R.x + pad + clamp(pos, 0, 1) * (R.w - 2 * pad)
  const ms = [...markers].sort((a, b) => a.pos - b.pos)
  const first = ms[0]!, last = ms.at(-1)!
  let out = crect(R.x, trackY, R.w, trackH, pal.line, trackH / 2)
  out += mo(c, 'mx', 1, rect(px(first.pos), trackY, px(last.pos) - px(first.pos), trackH, pal.accent), 350)
  for (const t of ticks) {
    const x = px(t.pos)
    out += rect(x - 1.5, trackY, 3, trackH, pal.bg)
    // O rótulo sai se o conector de um marcador passar por cima dele.
    if (!ms.some((m) => Math.abs(px(m.pos) - x) < 44)) out += txt(x, trackY + trackH + 34, t.label, { size: 28, fill: pal.muted, anchor: 'middle' })
  }
  const topH = trackY - R.y - 24
  const detailSize = 30, labelSize = 28
  const size = clamp((topH - labelSize * 1.3 - detailSize * 1.4 - 16) / 0.8, 56, 120)
  const block = (m: EdgeMarker, top: boolean, i: number) => {
    const x = px(m.pos)
    const w = Math.max(measure(m.big, size, 'display', 700), measure(m.detail, detailSize, 'text', 400), measure(m.label, labelSize, 'display', 600) + 12)
    const lx = clamp(x, R.x + w / 2, R.x + R.w - w / 2)
    const labelBase = top ? R.y + labelSize * 0.9 : trackY + trackH + 70 + labelSize * 0.9
    const timeBase = labelBase + 12 + size * 0.8
    const detailBase = timeBase + detailSize * 1.5
    let b = top ? rect(x - 2, detailBase + 12, 4, midY - detailBase - 12, pal.line) : rect(x - 2, midY, 4, labelBase - labelSize - midY - 4, pal.line)
    b += txt(lx, labelBase, m.label, { size: labelSize, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.muted, anchor: 'middle', ls: 2 })
    b += txt(lx, timeBase, m.big, { size, role: 'display', weight: 700, fill: pal.ink, anchor: 'middle' })
    b += txt(lx, detailBase, m.detail, { size: detailSize, fill: pal.muted, anchor: 'middle' })
    out += mo(c, 'mu', i, b, 200)
  }
  block(first, true, 0)
  if (last !== first) block(last, false, 3)
  ms.forEach((m, i) => { out += mo(c, 'mp', i * 3, `<circle cx="${r(px(m.pos))}" cy="${r(midY)}" r="26" fill="${pal.bg}" stroke="${pal.ink}" stroke-width="8"/>`, 100) })
  return out
}

function clock(c: HeroCtx, chart: Extract<ChartData, { kind: 'clock' }>): string {
  return edges(c, chart.markers.map((m) => ({ label: m.label, big: m.time, detail: m.detail, pos: m.minutes / 1440 })), [6, 12, 18].map((h) => ({ pos: h / 24, label: `${h}h` })))
}

/** Dia em partes: o total no topo e uma linha por gravação (horário, barra proporcional à distância, quilômetros). */
function parts(c: HeroCtx, chart: Extract<ChartData, { kind: 'parts' }>, headline: { value: string; unit?: string }): string {
  const { rect: R, pal, measure } = c
  const numH = Math.min(R.h * 0.36, 300)
  let out = bigNumber({ ...c, rect: { ...R, h: numH }, anchorBottom: false }, headline.value, headline.unit, 300)
  const n = chart.rows.length
  const top = R.y + numH + 40
  const rowH = Math.min(120, (R.y + R.h - top) / n)
  const tSize = clamp(rowH * 0.5, 34, 58)
  const timeW = measure('00:00', tSize, 'display', 700) + 30
  const kmW = Math.max(...chart.rows.map((x) => measure(`${x.km} km`, tSize * 0.8, 'display', 700))) + 20
  const barX = R.x + timeW, barMax = R.w - timeW - kmW
  const maxM = Math.max(...chart.rows.map((x) => x.meters))
  chart.rows.forEach((row, i) => {
    const y = top + i * rowH
    const bh = Math.min(rowH * 0.44, 46)
    const w = Math.max(14, (row.meters / maxM) * barMax)
    let g = txt(R.x, y + rowH / 2 + tSize * 0.34, row.time, { size: tSize, role: 'display', weight: 700, fill: pal.ink })
    g += mo(c, 'mx', 1, crect(barX, y + rowH / 2 - bh / 2, w, bh, pal.accent, Math.min(RADIUS, bh / 2)), 0)
    g += txt(barX + w + 16, y + rowH / 2 + tSize * 0.27, `${row.km} km`, { size: tSize * 0.8, role: 'display', weight: 700, fill: pal.ink })
    out += mo(c, 'mu', i, g, 250)
  })
  return out
}

/** Feriados com corrida: uma linha por feriado (data, nome, quilômetros do dia). */
function holidays(c: HeroCtx, chart: Extract<ChartData, { kind: 'holidays' }>): string {
  const { rect: R, pal, measure } = c
  const noteH = chart.note ? 44 : 0
  const n = chart.rows.length
  const rowH = Math.min(170, (R.h - noteH) / n)
  const nameSize = clamp(rowH * 0.36, 30, 60), dateSize = clamp(rowH * 0.2, 24, 32)
  const kmSize = nameSize * 1.1
  const kmW = Math.max(...chart.rows.map((x) => measure(x.km, kmSize, 'display', 700))) + 10
  let out = ''
  chart.rows.forEach((row, i) => {
    const y = R.y + i * rowH
    let g = rect(R.x, y, R.w, 3, pal.line)
    g += txt(R.x, y + 14 + dateSize * 0.95, row.date.toUpperCase(), { size: dateSize, role: 'display', weight: 600, fill: pal.accentTextSafe ? pal.accent : pal.muted, ls: 2 })
    const name = fitOneLine(row.name, R.w - kmW - 24, nameSize, 'display', 700, measure)
    g += txt(R.x, y + 14 + dateSize * 1.3 + Math.min(name, nameSize) * 0.85, row.name, { size: Math.min(name, nameSize), role: 'display', weight: 700, fill: pal.ink })
    g += txt(R.x + R.w, y + 14 + dateSize * 1.3 + nameSize * 0.85, row.km, { size: kmSize, role: 'display', weight: 700, fill: pal.ink, anchor: 'end' })
    out += mo(c, 'mu', i, g, 150)
  })
  if (chart.note) out += txt(R.x, R.y + R.h - 8, chart.note, { size: 26, fill: pal.muted })
  return out
}

/** Dias com 1, 2 e 3 ou mais gravações: barras de dias, as de "mais de uma" em destaque. */
function splitDays(c: HeroCtx, chart: Extract<ChartData, { kind: 'splitdays' }>, headline: { value: string; unit?: string }): string {
  const { rect: R, pal, measure } = c
  const numH = Math.min(R.h * 0.36, 300)
  let out = bigNumber({ ...c, rect: { ...R, h: numH }, anchorBottom: false }, headline.value, headline.unit, 300)
  const n = chart.rows.length
  const top = R.y + numH + 40
  const rowH = Math.min(120, (R.y + R.h - top) / n)
  const lSize = clamp(rowH * 0.36, 28, 42)
  const labelW = Math.max(...chart.rows.map((x) => measure(x.label, lSize, 'display', 600))) + 30
  const valW = Math.max(...chart.rows.map((x) => measure(`${formatInteger(x.days)} dias`, lSize, 'display', 700))) + 20
  const barX = R.x + labelW, barMax = R.w - labelW - valW
  const maxD = Math.max(...chart.rows.map((x) => x.days))
  chart.rows.forEach((row, i) => {
    const y = top + i * rowH
    const bh = Math.min(rowH * 0.5, 50)
    const w = Math.max(14, (row.days / maxD) * barMax)
    let g = txt(R.x, y + rowH / 2 + lSize * 0.32, row.label, { size: lSize, role: 'display', weight: 600, fill: pal.ink })
    g += mo(c, 'mx', 1, crect(barX, y + rowH / 2 - bh / 2, w, bh, row.multi ? pal.accent : pal.muted, Math.min(RADIUS, bh / 2)), 0)
    g += txt(barX + w + 16, y + rowH / 2 + lSize * 0.34, `${formatInteger(row.days)} ${row.days === 1 ? 'dia' : 'dias'}`, { size: lSize, role: 'display', weight: 700, fill: pal.ink })
    out += mo(c, 'mu', i, g, 250)
  })
  return out
}

/**
 * Uma casa por quilômetro acumulado (docs/VISUAL_SYSTEM.md §21). Cada mês começa numa linha nova, com o nome na margem;
 * a última casa é a gravação que fechou o marco. Escolhe o número de colunas que dá o maior lado de casa na área livre
 * e, entre "número em cima" e "número ao lado", o arranjo com casas maiores.
 */
function kmGrid(c: HeroCtx, chart: Extract<ChartData, { kind: 'kmgrid' }>, headline: { value: string; unit?: string }): string {
  const { rect: R, pal } = c
  const items: LegendItem[] = [{ fill: pal.accent, label: 'cada casa vale 1 km, em ordem; uma linha nova a cada mês' }]
  const lgH = legendHeight(c, R.w, items)
  const CALL_H = 56 // traço + frase que liga a última casa à gravação que fechou o marco
  const bodyH = R.h - lgH - 24 - CALL_H
  const numH = Math.min(R.h * 0.3, 270)
  const stacked = { num: { ...R, h: numH }, area: { x: R.x, y: R.y + numH + 36, w: R.w, h: bodyH - numH - 36 } }
  const numW = Math.min(Math.max(R.w * 0.36, 300), 400)
  const beside = { num: { ...R, w: numW, h: bodyH }, area: { x: R.x + numW + 40, y: R.y, w: R.w - numW - 40, h: bodyH } }
  const nm = chart.months.length
  const MONTH_GAP = 0.55 // folga entre meses, em casas
  const labelW = 70
  const fit = (area: Rect) => {
    let best = { cols: 1, p: 0 }
    for (let cols = 8; cols <= 120; cols++) {
      const rows = chart.months.reduce((n, m) => n + Math.ceil(m.km / cols), 0)
      const p = Math.min((area.w - labelW) / cols, area.h / (rows + MONTH_GAP * (nm - 1)))
      if (p > best.p) best = { cols, p }
    }
    return best
  }
  const fs = fit(stacked.area), fb = fit(beside.area)
  const useSide = fb.p > fs.p
  const { num, area } = useSide ? beside : stacked
  const { cols, p } = useSide ? fb : fs
  let out = bigNumber({ ...c, rect: num, anchorBottom: false }, headline.value, headline.unit, 300)
  const side = p * 0.78
  const off = (p - side) / 2
  const labelSize = Math.max(22, Math.min(30, p * 1.5))
  let row = 0
  let lastCell = { x: 0, y: 0 }
  chart.months.forEach((m, mi) => {
    const y0 = area.y + (row + MONTH_GAP * mi) * p
    let d = ''
    for (let k = 0; k < m.km; k++) {
      const x = area.x + labelW + (k % cols) * p + off
      const y = y0 + Math.floor(k / cols) * p + off
      d += `M${r(x)} ${r(y)}h${r(side)}v${r(side)}h${r(-side)}z`
      lastCell = { x, y }
    }
    row += Math.ceil(m.km / cols)
    const g = txt(area.x, y0 + off + Math.min(side * 0.95, labelSize * 0.8), m.label, { size: labelSize, role: 'display', weight: 600, fill: pal.muted }) +
      `<path d="${d}" fill="${pal.accent}"/>`
    out += mo(c, 'mf', mi, g, 200)
  })
  // Última casa: maior, com um anel da cor do fundo para separá-la das vizinhas.
  const big = side * 1.6
  const cx = lastCell.x + side / 2, cy = lastCell.y + side / 2
  const callSize = 28
  const callBase = lastCell.y + side + big / 2 + 14 + callSize
  const callW = c.measure(chart.last, callSize, 'text', 400)
  const callRight = Math.min(R.x + R.w, Math.max(cx + 24, R.x + callW))
  let mark = `<rect x="${r(cx - big / 2)}" y="${r(cy - big / 2)}" width="${r(big)}" height="${r(big)}" fill="${pal.ink}" stroke="${pal.bg}" stroke-width="2"/>`
  mark += rect(cx - 1.5, cy + big / 2, 3, callBase - callSize - (cy + big / 2) + 4, pal.ink)
  mark += txt(callRight, callBase, chart.last, { size: callSize, fill: pal.ink, anchor: 'end' })
  out += mo(c, 'mp', nm + 1, mark, 200)
  out += legend(c, R.x, R.y + R.h - lgH, R.w, items).svg
  return out
}

/** Nuvem de pontos: distância (horizontal) por ritmo (vertical, mais rápido em cima). Os realces vão em destaque e na legenda. */
function scatter(c: HeroCtx, chart: Extract<ChartData, { kind: 'scatter' }>): string {
  const { rect: R, pal } = c
  const items: LegendItem[] = [
    ...chart.highlights.map((h) => ({ fill: pal.accent, label: h.label })),
    { fill: pal.muted, label: 'cada ponto é uma gravação; mais alto = mais rápido' },
  ]
  const lgH = legendHeight(c, R.w, items)
  const padL = 104, padB = 56, padT = 14
  const plot = { x: R.x + padL, y: R.y + padT, w: R.w - padL - 14, h: R.h - lgH - 18 - padT - padB }
  const kms = chart.points.map((p) => p.km), paces = chart.points.map((p) => p.pace)
  const maxKm = Math.max(...kms)
  const xStep = maxKm <= 10 ? 2 : maxKm <= 30 ? 5 : 10
  const xMax = Math.max(xStep, Math.ceil(maxKm / xStep) * xStep)
  const pMin = Math.floor(Math.min(...paces) / 30) * 30
  const pMax = Math.max(pMin + 60, Math.ceil(Math.max(...paces) / 30) * 30)
  const yStep = pMax - pMin <= 180 ? 30 : 60
  const px = (km: number) => plot.x + (km / xMax) * plot.w
  const py = (p: number) => plot.y + ((p - pMin) / (pMax - pMin)) * plot.h
  let out = ''
  for (let p = pMin; p <= pMax; p += yStep) {
    out += rect(plot.x, py(p) - 1, plot.w, 2, pal.line)
    out += txt(R.x, py(p) + 10, mmss(p), { size: 28, fill: pal.muted })
  }
  for (let k = 0; k <= xMax; k += xStep) out += txt(px(k), plot.y + plot.h + 42, k === xMax ? `${k} km` : String(k), { size: 28, fill: pal.muted, anchor: k === 0 ? 'start' : k === xMax ? 'end' : 'middle' })
  const hi = new Set(chart.highlights.map((h) => h.index))
  const dot = chart.points.length > 200 ? 6 : 8
  chart.points.forEach((p, i) => { if (!hi.has(i)) out += `<circle cx="${r(px(p.km))}" cy="${r(py(p.pace))}" r="${dot}" fill="${pal.muted}"/>` })
  chart.points.forEach((p, i) => { if (hi.has(i)) out += `<circle cx="${r(px(p.km))}" cy="${r(py(p.pace))}" r="16" fill="${pal.accent}" stroke="${pal.bg}" stroke-width="5"/>` })
  out += legend(c, R.x, R.y + R.h - lgH, R.w, items).svg
  return out
}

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
    case 'mosaic':
      return mosaic(c, chart.cells)
    case 'month-dots': {
      const items: LegendItem[] = [{ fill: pal.accent, label: 'dia com atividade' }, { fill: pal.muted, label: 'dia sem atividade' }]
      const notes = chart.months.filter((m) => m.partial).map((m) => `* ${m.label}: dados só ${m.partial}`)
      return monthDots(c, chart, items, notes)
    }
    case 'twins':
      return twins(c, chart)
    case 'ruler':
      return ruler(c, chart)
    case 'clock':
      return clock(c, chart)
    case 'parts':
      return parts(c, chart, headline)
    case 'bookends':
      return edges(c, chart.markers, chart.ticks) + txt(c.rect.x + c.rect.w, c.rect.y + c.rect.h - 6, chart.gapText, { size: 28, fill: pal.muted, anchor: 'end' })
    case 'holidays':
      return holidays(c, chart)
    case 'splitdays':
      return splitDays(c, chart, headline)
    case 'kmgrid':
      return kmGrid(c, chart, headline)
    case 'scatter':
      return scatter(c, chart)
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
      // Rótulos longos ("Corrida de trilha") ganham a largura de que precisam; os curtos mantêm os 250 px de sempre.
      const labelW = Math.min(R.w * 0.5, Math.max(250, ...chart.labels.map((l) => measure(l, 38, 'display', 700) + 28)))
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
