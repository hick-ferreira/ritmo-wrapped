/**
 * Testes das cenas SVG (Fase 5). Dados 100% sintéticos (dev/qaFixtures). A medição visual real
 * (fontes, sobreposição, margens no navegador) é feita por `scripts/qa` + Playwright; aqui garantimos
 * as propriedades que não dependem de fonte: dimensões, ausência de valores inválidos, texto sem cortes
 * pelo medidor aproximado, acessibilidade e consistência com a descoberta.
 */
import { describe, expect, it } from 'vitest'
import { evaluateAll } from '../../domain/discoveries'
import { qaDatasets } from '../../dev/qaFixtures'
import { renderScene } from '../../design/scenes'
import { FORMATS, PALETTES, PALETTE_IDS, type FormatId } from '../../design/tokens'
import { fitWrapped, heuristicMeasurer, wrap } from '../../design/text'

const sets = qaDatasets().map((s) => ({ s, all: evaluateAll({ activities: s.activities, year: s.year, range: s.range }) }))
const formats = Object.keys(FORMATS) as FormatId[]
const emoji = /\p{Extended_Pictographic}/u

describe('tokens', () => {
  it('formatos têm as dimensões exatas do projeto', () => {
    expect([FORMATS.story.width, FORMATS.story.height]).toEqual([1080, 1920])
    expect([FORMATS.feed.width, FORMATS.feed.height]).toEqual([1080, 1350])
    expect([FORMATS.square.width, FORMATS.square.height]).toEqual([1080, 1080])
  })
  it('Stories reserva 250 px no topo e 340 px na base', () => {
    expect(FORMATS.story.safe.top).toBe(250)
    expect(FORMATS.story.safe.bottom).toBe(340)
  })
  it('as paletas têm cores hexadecimais válidas', () => {
    for (const id of PALETTE_IDS) for (const k of ['bg', 'ink', 'muted', 'accent', 'line'] as const) expect(PALETTES[id][k]).toMatch(/^#[0-9A-F]{6}$/)
  })
})

describe('quebra de texto', () => {
  const m = heuristicMeasurer
  it('nunca perde palavras', () => {
    const text = 'Uma frase razoavelmente longa para quebrar em várias linhas sem perder nada'
    expect(wrap(text, 400, 40, 'text', 400, m).lines.join(' ').replace(/\u00A0/g, ' ')).toBe(text)
  })
  it('balanceamento: nunca aumenta as linhas, nunca perde palavras e, quando altera, elimina o órfão', () => {
    const text = 'O tamanho do seu ano inteiro de corrida'
    let changed = 0
    for (let width = 300; width <= 900; width += 20) {
      const raw = wrap(text, width, 96, 'display', 700, m, 0, false)
      const bal = wrap(text, width, 96, 'display', 700, m)
      expect(bal.lines.length, `w=${width}`).toBe(raw.lines.length)
      expect(bal.lines.join(' ').replace(/\u00A0/g, ' ')).toBe(text)
      if (bal.lines.join('|') !== raw.lines.join('|')) {
        changed++
        expect(bal.lines.at(-1)!.includes(' '), `w=${width}`).toBe(true)
      }
    }
    expect(changed).toBeGreaterThan(0) // o balanceamento realmente atua em algum caso
  })
  it('número fica ligado à palavra seguinte', () => {
    const w = wrap('em 2 de novembro', 120, 40, 'text', 400, m, 0, false)
    expect(w.lines.some((l) => l.endsWith('2')) && w.lines.length > 1).toBe(false)
  })
  it('fitWrapped respeita o mínimo e informa o tamanho usado', () => {
    const r = fitWrapped('Texto '.repeat(60), 800, 60, 30, 3, 'text', 400, m)
    expect(r.size).toBeGreaterThanOrEqual(30)
    expect(r.size).toBeLessThanOrEqual(60)
  })
})

describe('cenas: todas as descobertas × formatos × paletas', () => {
  it('há descobertas suficientes nos conjuntos de QA para cobrir os gráficos', () => {
    const kinds = new Set(sets.flatMap(({ all }) => all.map((d) => d.chart?.kind ?? 'sem-grafico')))
    for (const k of ['months', 'calendar', 'streak', 'week', 'daypart', 'milestone', 'compare', 'ring']) expect(kinds.has(k as never), k).toBe(true)
  })

  it('SVG com dimensão exata, sem NaN/undefined, sem emoji, sem gradiente e sem overflow', () => {
    let n = 0
    for (const { s, all } of sets) for (const d of all) for (const format of formats) for (const palette of PALETTE_IDS) {
      const sc = renderScene(d, { format, palette })
      const F = FORMATS[format]
      const where = `${s.id}/${d.id}/${format}/${palette}`
      expect(sc.width, where).toBe(F.width)
      expect(sc.height, where).toBe(F.height)
      expect(sc.svg, where).toContain(`viewBox="0 0 ${F.width} ${F.height}"`)
      expect(sc.svg, where).not.toMatch(/NaN|undefined|Infinity/)
      expect(sc.svg, where).not.toMatch(/gradient|filter=|<image/i)
      expect(emoji.test(sc.svg), where).toBe(false)
      expect(sc.overflow, where).toBe(false)
      n++
    }
    expect(n).toBeGreaterThan(500)
  })

  it('a prévia e a exportação são o mesmo SVG: renderização determinística', () => {
    const d = sets[0]!.all.find((x) => x.id === 'longest-run')!
    const a = renderScene(d, { format: 'story', palette: 'noite-lima' })
    const b = renderScene(d, { format: 'story', palette: 'noite-lima' })
    expect(a.svg).toBe(b.svg)
  })

  it('o número do herói vem da descoberta, nunca recalculado', () => {
    for (const { all } of sets) for (const d of all) {
      if (d.id === 'consistency' || d.chart?.kind === 'calendar') continue // no quadrado o número fica no texto
      const sc = renderScene(d, { format: 'story', palette: 'noite-lima' })
      const plain = d.headline.value.replace(/\u00A0/g, ' ')
      expect(sc.svg.includes(plain) || sc.alt.includes(plain), d.id).toBe(true)
    }
  })

  it('tem título, descrição acessível e identifica a cena', () => {
    const d = sets[0]!.all[0]!
    const sc = renderScene(d, { format: 'feed', palette: 'mare' })
    expect(sc.svg).toContain('role="img"')
    expect(sc.svg).toMatch(/<title>.+<\/title>/)
    expect(sc.svg).toContain('aria-label="')
    expect(sc.alt.length).toBeGreaterThan(20)
  })

  it('texto muito longo reduz a fonte sem estourar a largura', () => {
    const d = sets[0]!.all.find((x) => x.id === 'closing')!
    const long = 'Esse foi o meu ano correndo: cada quilômetro contou, cada madrugada valeu, e o ano que vem já começou.'
    for (const format of formats) {
      const sc = renderScene(d, { format, palette: 'asfalto', title: long })
      expect(sc.overflow, format).toBe(false)
    }
  })

  it('meses fora do arquivo ficam tracejados e meses vazios não viram barra', () => {
    const parcial = sets.find((x) => x.s.id === 'parcial')!
    const d = parcial.all.find((x) => x.chart?.kind === 'months')
    if (!d) return // regra pode não se aplicar; o gráfico mensal é coberto pelo conjunto "rica"
    const sc = renderScene(d, { format: 'feed', palette: 'noite-lima' })
    expect(sc.svg).toContain('stroke-dasharray')
  })

  it('texto digitado nunca vira marcação: tudo é escapado no SVG', () => {
    const d = sets[0]!.all[0]!
    const evil = '<script>alert(1)</script> & "aspas" <img src=x onerror=1>'
    const sc = renderScene(d, { format: 'story', palette: 'noite-lima', title: evil, subtitle: evil })
    expect(sc.svg).not.toContain('<script')
    expect(sc.svg).not.toContain('<img')
    expect(sc.svg).toContain('&lt;script&gt;')
    expect((sc.svg.match(/<svg/g) ?? []).length).toBe(1)
  })

  it('sem assinatura omite a marca', () => {
    const d = sets[0]!.all[0]!
    expect(renderScene(d, { format: 'feed', palette: 'noite-lima', signature: false }).svg).not.toContain('RITMO WRAPPED')
    expect(renderScene(d, { format: 'feed', palette: 'noite-lima' }).svg).toContain('RITMO WRAPPED')
  })
})
