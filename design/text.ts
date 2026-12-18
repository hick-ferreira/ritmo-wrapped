import { FONT_STACK, type FontRole } from './tokens'

/** Mede a largura (px) de um texto numa fonte/peso/tamanho. */
export type Measurer = (text: string, size: number, role: FontRole, weight: number, letterSpacing?: number) => number

/**
 * Medidor aproximado por classe de caractere, para testes em Node e para o primeiro
 * cálculo. No navegador, usar `canvasMeasurer` (fontes reais), que é o que vale na exportação.
 */
export const heuristicMeasurer: Measurer = (text, size, role, _weight, ls = 0) => {
  const k = role === 'display'
    ? { digit: 0.48, upper: 0.5, lower: 0.42, space: 0.22, other: 0.3 }
    : { digit: 0.62, upper: 0.68, lower: 0.56, space: 0.27, other: 0.32 }
  let w = 0
  for (const ch of text) {
    w += /\d/.test(ch) ? k.digit : /\p{Lu}/u.test(ch) ? k.upper : /\p{Ll}/u.test(ch) ? k.lower : ch === ' ' ? k.space : k.other
  }
  return w * size + ls * [...text].length
}

/** Medidor com canvas e as fontes realmente carregadas (somente navegador). */
export function canvasMeasurer(): Measurer {
  const ctx = document.createElement('canvas').getContext('2d')!
  return (text, size, role, weight, ls = 0) => {
    ctx.font = `${weight} ${size}px ${FONT_STACK[role]}`
    return ctx.measureText(text).width + ls * [...text].length
  }
}

export type Wrapped = { lines: string[]; width: number }

/** Quebra em palavras sem cortar nada. Palavra maior que a largura fica sozinha (e é sinalizada por `width`). */
export function wrap(text: string, maxWidth: number, size: number, role: FontRole, weight: number, measure: Measurer, ls = 0, balance = true): Wrapped {
  // Número gruda na unidade ("61 km") e artigo/preposição de uma letra gruda na palavra seguinte ("O ano"), para nenhuma linha terminar com eles.
  const words = text.replace(/(\d) (?=[\p{L}%])/gu, '$1\u00A0').replace(/(^|[\s\u00A0(])([OAEoaeÀà]) (?=\p{L})/gu, '$1$2\u00A0').split(/ +/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (!cur || measure(next, size, role, weight, ls) <= maxWidth) cur = next
    else { lines.push(cur); cur = w }
  }
  if (cur) lines.push(cur)
  // Evita palavra órfã: se a última linha tem uma palavra só, tenta estreitar até redistribuir sem aumentar o nº de linhas.
  if (lines.length > 1 && !lines.at(-1)!.includes(' ') && balance) {
    for (let f = 0.94; f >= 0.6; f -= 0.04) {
      const t = wrap(text, maxWidth * f, size, role, weight, measure, ls, false)
      if (t.lines.length === lines.length && t.lines.at(-1)!.includes(' ')) { lines.splice(0, lines.length, ...t.lines); break }
    }
  }
  const width = Math.max(0, ...lines.map((l) => measure(l, size, role, weight, ls)))
  return { lines, width }
}

/** Maior tamanho em [min,max] com que o texto cabe em `maxLines` linhas e nenhuma palavra estoura a largura. */
export function fitWrapped(text: string, maxWidth: number, maxSize: number, minSize: number, maxLines: number, role: FontRole, weight: number, measure: Measurer, ls = 0): { size: number } & Wrapped {
  for (let s = maxSize; s >= minSize; s -= 2) {
    const w = wrap(text, maxWidth, s, role, weight, measure, ls)
    if (w.lines.length <= maxLines && w.width <= maxWidth + 0.5) return { size: s, ...w }
  }
  return { size: minSize, ...wrap(text, maxWidth, minSize, role, weight, measure, ls) }
}

/** Maior tamanho (até `maxSize`) com que o texto cabe numa só linha. */
export function fitOneLine(text: string, maxWidth: number, maxSize: number, role: FontRole, weight: number, measure: Measurer): number {
  const w = measure(text, 100, role, weight)
  return Math.min(maxSize, (100 * maxWidth) / Math.max(w, 1))
}

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
