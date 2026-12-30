/**
 * Testes das cenas SVG (Fase 5). Dados 100% sintéticos (dev/qaFixtures). A medição visual real
 * (fontes, sobreposição, margens no navegador) é feita por `scripts/qa` + Playwright; aqui garantimos
 * as propriedades que não dependem de fonte: dimensões, ausência de valores inválidos, texto sem cortes
 * pelo medidor aproximado, acessibilidade e consistência com a descoberta.
 */
import { describe, expect, it } from 'vitest'
import { evaluateAll } from '../../domain/discoveries'
import { qaDatasets } from '../../dev/qaFixtures'
import { formatDayMonth } from '../../utils/dates'
import { renderScene } from '../../design/scenes'
import { isUsablePhoto, photoLayout } from '../../design/scenes/photo'
import { FORMATS, PALETTES, PALETTE_IDS, type FormatId } from '../../design/tokens'
import { fitWrapped, heuristicMeasurer, wrap } from '../../design/text'
import { TONE_IDS } from '../../design/tokens'

const sets = qaDatasets().map((s) => ({ s, all: evaluateAll({ activities: s.activities, year: s.year, range: s.range, scope: s.scope }) }))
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
  it('artigo de uma letra nunca fica sozinho no fim da linha ("O" + "ano")', () => {
    const text = 'Frase longa o bastante para encher a linha até quase o limite exato, e. O ano inteiro somou muito'
    for (let w = 300; w <= 900; w += 20) {
      const lines = wrap(text, w, 40, 'text', 400, m).lines
      for (const l of lines.slice(0, -1)) expect(l.trimEnd(), `largura ${w}`).not.toMatch(/(^|[\s\u00A0])[OAEoaeÀà]$/u)
    }
  })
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
    for (const k of ['months', 'month-dots', 'mosaic', 'twins', 'ruler', 'clock', 'scatter', 'duo', 'streak', 'week', 'daypart', 'milestone', 'compare', 'ring']) expect(kinds.has(k as never), k).toBe(true)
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

// ---------- Incremento de clareza dos cards ----------
describe('clareza dos cards exportados', () => {
  const rica = sets.find((x) => x.s.id === 'rica')!
  const byId = (id: string) => rica.all.find((x) => x.id === id)!
  const draw = (id: string, format: FormatId = 'story') => renderScene(byId(id), { format, palette: 'noite-lima', measure: heuristicMeasurer })
  const textOf = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!.replace(/&amp;/g, '&')).join(' | ')

  it('rodapé: recorte e período curto, sem a definição técnica da métrica', () => {
    for (const d of rica.all) {
      const t = textOf(draw(d.id).svg)
      expect(t, d.id).toContain(`${d.evidence.scope} · `)
      expect(t, d.id).toMatch(/\d{1,2}[\s\u00A0](jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/) // espaço inseparável entre número e mês
      expect(t, d.id).not.toContain(d.evidence.metric)
      expect(t.includes('com esteira'), d.id).toBe(d.evidence.indoor === 'incluida')
    }
  })

  it('o rodapé diz o que NÃO é esteira: filtrada pelo usuário aparece como "sem esteira"', () => {
    const d = { ...byId('total-distance'), evidence: { ...byId('total-distance').evidence, indoor: 'excluida' as const } }
    expect(textOf(renderScene(d, { format: 'story', palette: 'mare', measure: heuristicMeasurer }).svg)).toContain('sem esteira')
  })

  it('grades têm legenda: o que é cada cor', () => {
    const cal = textOf(draw('consistency').svg)
    expect(cal).toContain('dia com atividade')
    expect(cal).toContain('dia sem atividade')
    const streakId = rica.all.find((x) => x.chart?.kind === 'streak')?.id
    expect(streakId).toBeTruthy()
    const st = textOf(draw(streakId!).svg)
    expect(st).toMatch(/maior sequência: \d+ (semanas|dias)/)
  })

  it('mês parcial: asterisco no rótulo e nota "dados só até" no rodapé do gráfico; média desenhada', () => {
    const m = byId('monthly-rhythm')
    const t = textOf(draw('monthly-rhythm').svg)
    const partial = (m.chart as { months: { label: string; partial?: string }[] }).months.filter((x) => x.partial)
    expect(partial.length).toBeGreaterThan(0)
    for (const p of partial) { expect(t).toContain(`${p.label}*`); expect(t).toContain(`${p.label}: dados só ${p.partial}`) }
    expect(t).toMatch(/média \d/)
    expect(draw('monthly-rhythm').svg).toContain('stroke-dasharray') // contorno tracejado da barra parcial e linha da média
  })

  it('dias da semana: toda barra mostra a sua contagem', () => {
    const { d } = sets.flatMap(({ s, all }) => all.filter((x) => x.id === 'long-run-weekday').map((x) => ({ s, d: x })))[0]!
    const t = textOf(renderScene(d, { format: 'story', palette: 'noite-lima', measure: heuristicMeasurer }).svg).split(' | ')
    for (const c of (d.chart as { counts: number[] }).counts) expect(t, `contagem ${c}`).toContain(String(c))
  })

  it('comparação anual: barra do ano anterior inteiro quando cabe; senão o texto continua informando o total', () => {
    const y = byId('year-over-year')
    expect((y.chart as { reference?: unknown }).reference).toBeTruthy()
    expect(textOf(draw('year-over-year', 'story').svg)).toContain('ano todo')
    for (const f of formats) {
      const s = draw('year-over-year', f)
      expect(s.overflow, f).toBe(false)
      if (!textOf(s.svg).includes('ano todo')) expect(y.explanation, f).toContain('O ano inteiro')
    }
  })

  it('o sinal de menos do percentual é o tipográfico (U+2212), nunca o hífen', () => {
    for (const d of rica.all) if (/^[+\u2212-]\d/.test(d.headline.value)) expect(d.headline.value).not.toMatch(/^-/)
  })
})

// ---------- Incremento 2: complementos e placar de encerramento ----------
describe('números criativos nos cards', () => {
  const rica = sets.find((x) => x.s.id === 'rica')!
  const plain = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!).join(' ').replace(/\u00A0/g, ' ').replace(/&amp;/g, '&')
  const withComplement = rica.all.filter((d) => d.complement)

  it('o conjunto de QA exercita complementos e o placar', () => {
    expect(withComplement.length).toBeGreaterThan(0)
    expect(rica.all.some((d) => d.chart?.kind === 'scoreboard')).toBe(true)
  })

  it('o complemento aparece inteiro, junto do selo da sua natureza, em todos os formatos em que cabe', () => {
    for (const d of withComplement) for (const f of formats) {
      const sc = renderScene(d, { format: f, palette: 'noite-lima', measure: heuristicMeasurer })
      expect(sc.overflow, `${d.id}/${f}`).toBe(false)
      const t = plain(sc.svg)
      if (t.includes(d.complement!.tag)) expect(t, `${d.id}/${f}`).toContain(d.complement!.text.replace(/\s+/g, ' '))
      else expect(f, `${d.id}: só o formato mais apertado pode dispensar a linha`).toBe('square')
    }
  })

  it('story e feed sempre mostram o complemento (só o quadrado pode dispensá-lo)', () => {
    for (const d of withComplement) for (const f of ['story', 'feed'] as const) {
      expect(plain(renderScene(d, { format: f, palette: 'mare', measure: heuristicMeasurer }).svg), `${d.id}/${f}`).toContain(d.complement!.tag)
    }
  })

  it('placar: ano, cada número com sua unidade e rótulo; a frase de explicação não repete os mesmos números', () => {
    const closing = rica.all.find((d) => d.id === 'closing')!
    const cells = (closing.chart as { cells: { value: string; unit?: string; label: string }[] }).cells
    for (const f of formats) {
      const sc = renderScene(closing, { format: f, palette: 'asfalto', measure: heuristicMeasurer })
      const t = plain(sc.svg)
      expect(t, f).toContain(closing.headline.value)
      for (const c of cells) { expect(t, `${f}/${c.label}`).toContain(c.value); expect(t, `${f}/${c.label}`).toContain(c.label); if (c.unit) expect(t).toContain(c.unit) }
      expect(t, f).not.toContain(closing.explanation) // a explicação segue no texto alternativo, mas o placar já diz tudo
      expect(sc.alt, f).toContain(closing.explanation)
      expect(sc.overflow, f).toBe(false)
    }
  })

  it('subtítulo editado pelo usuário volta a aparecer no encerramento', () => {
    const closing = rica.all.find((d) => d.id === 'closing')!
    expect(plain(renderScene(closing, { format: 'story', palette: 'mare', subtitle: 'Obrigado a quem correu comigo', measure: heuristicMeasurer }).svg)).toContain('Obrigado a quem correu comigo')
  })

  it('o placar cabe com título longo digitado e com 2, 3 e 4 células', () => {
    const closing = rica.all.find((d) => d.id === 'closing')!
    const cells = (closing.chart as { cells: { value: string; unit?: string; label: string }[] }).cells
    for (const n of [2, 3, 4]) for (const f of formats) {
      const d = { ...closing, chart: { kind: 'scoreboard' as const, cells: cells.slice(0, n) } }
      const sc = renderScene(d, { format: f, palette: 'noite-lima', title: 'Esse foi o meu ano correndo e eu quero mostrar para todo mundo', measure: heuristicMeasurer })
      expect(sc.overflow, `${n} células/${f}`).toBe(false)
    }
  })
})

// ---------- Melhor ritmo em duas faixas ----------
describe('melhor ritmo: duas faixas no mesmo card', () => {
  const plain = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!).join(' | ').replace(/\u00A0/g, ' ')
  const duos = sets.flatMap(({ s, all }) => all.filter((d) => d.chart?.kind === 'duo').map((d) => ({ s, d })))
  it('o conjunto de QA tem ao menos um card com as duas faixas', () => {
    expect(duos.length).toBeGreaterThan(0)
  })
  it('as duas faixas aparecem inteiras (rótulo, ritmo, unidade e detalhe), sem sobreposição, em todos os formatos e paletas', () => {
    for (const { s, d } of duos) for (const f of formats) for (const palette of PALETTE_IDS) {
      const sc = renderScene(d, { format: f, palette, measure: heuristicMeasurer })
      const t = plain(sc.svg)
      const rows = (d.chart as { rows: { label: string; value: string; unit: string; detail: string }[] }).rows
      expect(sc.overflow, `${s.id}/${f}/${palette}`).toBe(false)
      for (const r of rows) for (const piece of [r.label, r.value, r.unit, r.detail]) expect(t, `${f}/${palette}: ${piece}`).toContain(piece)
    }
  })
})

/** Composições novas: direção de arte v2 e histórias de relações. */
const NEW_IDS = ['year-in-numbers', 'consistency', 'main-sport', 'twin-runs', 'count-ruler', 'long-run-weekday', 'day-period-pace', 'clock-edges', 'distance-pace-scatter', 'busy-day', 'year-bookends', 'holidays', 'steps-estimate', 'split-days']
describe('direção de arte v2: blocos de cor e composições novas', () => {
  const found = (id: string) => sets.flatMap(({ s, all }) => all.filter((d) => d.id === id).map((d) => ({ set: s.id, d })))

  it('os conjuntos de QA exercitam as quatro composições novas', () => {
    for (const id of NEW_IDS) expect(found(id).length, id).toBeGreaterThan(0)
  })

  it('formatos × paletas × tons: dimensão exata, sem valores inválidos, sem gradiente e sem overflow', () => {
    let n = 0
    for (const id of NEW_IDS) for (const { set, d } of found(id)) for (const format of formats) for (const palette of PALETTE_IDS) for (const tone of [...TONE_IDS, 'auto' as const]) {
      const sc = renderScene(d, { format, palette, tone })
      const where = `${set}/${d.id}/${format}/${palette}/${tone}`
      expect(sc.width, where).toBe(FORMATS[format].width)
      expect(sc.svg, where).not.toMatch(/NaN|undefined|Infinity/)
      expect(sc.svg, where).not.toMatch(/gradient|filter=|<image/i)
      expect(emoji.test(sc.svg), where).toBe(false)
      expect(sc.overflow, where).toBe(false)
      n++
    }
    expect(n).toBeGreaterThan(200)
  })

  it('o fundo da cena é a cor do tom pedido; sem tom, mantém o fundo da paleta; tom inexistente cai para o base', () => {
    const d = found('year-in-numbers')[0]!.d
    expect(renderScene(d, { format: 'feed', palette: 'noite-lima' }).svg).toContain('<rect width="1080" height="1350" fill="#0B0F0C"/>')
    expect(renderScene(d, { format: 'feed', palette: 'noite-lima', tone: 'destaque' }).svg).toContain('<rect width="1080" height="1350" fill="#C6F432"/>')
    expect(renderScene(d, { format: 'feed', palette: 'noite-lima', tone: 'claro' }).svg).toContain('<rect width="1080" height="1350" fill="#F1F5EF"/>')
    expect(renderScene(d, { format: 'feed', palette: 'papel-e-tinta', tone: 'destaque' }).svg).toContain('<rect width="1080" height="1350" fill="#F4EFE6"/>')
  })

  it('mosaico: rótulos e números das fichas são os da descoberta, e a unidade da ficha principal aparece', () => {
    for (const { d } of found('year-in-numbers')) {
      if (d.chart?.kind !== 'mosaic') throw new Error('gráfico errado')
      for (const format of formats) {
        const sc = renderScene(d, { format, palette: 'noite-lima' })
        for (const c of d.chart.cells) { expect(sc.svg).toContain(`>${c.label}<`); expect(sc.svg).toContain(`>${c.value}<`); if (c.unit) expect(sc.svg).toContain(`>${c.unit}<`) }
      }
    }
  })

  it('dias ativos por mês: mês fora do arquivo vira "sem dados" (nunca zero); parcial leva asterisco e uma nota por mês', () => {
    let sawOutside = false, sawPartial = false
    for (const { set, d } of found('consistency')) {
      if (d.chart?.kind !== 'month-dots') throw new Error('gráfico errado')
      const sc = renderScene(d, { format: 'story', palette: 'noite-lima' })
      if (d.chart.months.some((m) => m.status === 'outside-coverage')) { sawOutside = true; expect(sc.svg, set).toContain('sem') }
      for (const m of d.chart.months.filter((x) => x.partial)) {
        sawPartial = true
        expect(sc.svg, set).toContain(`${m.label.toUpperCase()}*`)
        expect(sc.svg, set).toContain(`* ${m.label}: dados só ${m.partial}`)
      }
      for (const hi of d.chart.highlight ?? []) { const m = d.chart.months.find((x) => x.month === hi)!; expect(m.status, set).toBe('ok'); expect(m.partial, set).toBeUndefined() }
    }
    expect(sawOutside && sawPartial).toBe(true)
  })

  it('par de corridas: datas, distâncias, ritmos e o intervalo aparecem escritos, nos três formatos', () => {
    for (const { set, d } of found('twin-runs')) {
      if (d.chart?.kind !== 'twins') throw new Error('gráfico errado')
      for (const format of formats) {
        const sc = renderScene(d, { format, palette: 'noite-lima' })
        for (const t of [d.chart.a.date.toUpperCase(), d.chart.b.date.toUpperCase(), d.chart.a.distance, d.chart.a.pace, d.chart.b.pace, d.chart.gapText]) expect(sc.svg, `${set}/${format}/${t}`).toContain(`>${t}<`)
      }
    }
  })

  it('régua: cada marco aparece com o número e a data', () => {
    for (const { set, d } of found('count-ruler')) {
      if (d.chart?.kind !== 'ruler') throw new Error('gráfico errado')
      const sc = renderScene(d, { format: 'story', palette: 'noite-lima' })
      for (const m of d.chart.marks) { expect(sc.svg, `${set}/${m.label}`).toContain(`>${m.label}<`); expect(sc.svg, `${set}/${m.day}`).toContain(formatDayMonth(m.day)) }
    }
  })

  it('relógio: os dois horários e as 24 horas da linha aparecem; nuvem de pontos: um círculo por corrida', () => {
    for (const { set, d } of found('clock-edges')) {
      if (d.chart?.kind !== 'clock') throw new Error('gráfico errado')
      const sc = renderScene(d, { format: 'feed', palette: 'asfalto' })
      for (const m of d.chart.markers) { expect(sc.svg, set).toContain(`>${m.time}<`); expect(sc.svg, set).toContain(`>${m.label}<`) }
    }
    for (const { set, d } of found('distance-pace-scatter')) {
      if (d.chart?.kind !== 'scatter') throw new Error('gráfico errado')
      const sc = renderScene(d, { format: 'story', palette: 'noite-lima' })
      expect((sc.svg.match(/<circle /g) ?? []).length, set).toBe(d.chart.points.length)
      for (const h of d.chart.highlights) expect(sc.svg, set).toContain(h.label)
    }
  })

  it('modalidade principal: rótulo longo ("Corrida de trilha") cabe nos três formatos', () => {
    const { d } = found('main-sport')[0]!
    if (d.chart?.kind !== 'daypart') throw new Error('gráfico errado')
    expect(d.chart.labels).toContain('Corrida de trilha')
    for (const format of formats) {
      const sc = renderScene(d, { format, palette: 'asfalto', tone: 'claro' })
      expect(sc.overflow).toBe(false)
      for (const l of d.chart.labels) expect(sc.svg).toContain(`>${l}<`)
    }
  })

  it('o tom automático é estável e a prévia continua igual à exportação (mesmo SVG)', () => {
    const d = sets[0]!.all.find((x) => x.id === 'opening')!
    expect(renderScene(d, { format: 'story', palette: 'mare', tone: 'auto' }).svg).toBe(renderScene(d, { format: 'story', palette: 'mare', tone: 'auto' }).svg)
  })
})

describe('foto do usuário nos cards', () => {
  // PNG 1×1 sintético: o conteúdo não importa, só que o data URL seja válido.
  const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const photo = { dataUrl: PIXEL, width: 1200, height: 800, zoom: 1, x: 0.5, y: 0.5 }
  const all = sets.flatMap((x) => x.all.map((d) => d))
  const pick = (id: string) => all.find((d) => d.id === id)

  it('o recorte cobre a caixa e respeita zoom e ponto focal', () => {
    const box = { x: 100, y: 200, w: 400, h: 400 }
    const base = photoLayout(photo, box) // 1200×800 cobrindo 400×400 → escala 0,5, imagem 600×400
    expect([base.w, base.h]).toEqual([600, 400])
    expect(base.x).toBe(100 - 100) // centro: sobra 200 px, metade à esquerda
    const left = photoLayout({ ...photo, x: 0 }, box)
    const right = photoLayout({ ...photo, x: 1 }, box)
    expect(left.x).toBe(100)
    expect(right.x).toBe(100 - 200)
    const zoomed = photoLayout({ ...photo, zoom: 2 }, box)
    expect([zoomed.w, zoomed.h]).toEqual([1200, 800])
    // a imagem sempre cobre a caixa inteira (nunca deixa vazio)
    for (const z of [1, 1.7, 3]) for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
      const l = photoLayout({ ...photo, zoom: z, x: fx, y: fy }, box)
      expect(l.x).toBeLessThanOrEqual(box.x + 1e-9)
      expect(l.y).toBeLessThanOrEqual(box.y + 1e-9)
      expect(l.x + l.w).toBeGreaterThanOrEqual(box.x + box.w - 1e-9)
      expect(l.y + l.h).toBeGreaterThanOrEqual(box.y + box.h - 1e-9)
    }
  })

  it('só aceita imagem em data URL base64 reencodada (nada de endereço externo ou script)', () => {
    expect(isUsablePhoto(photo)).toBe(true)
    expect(isUsablePhoto({ ...photo, dataUrl: 'https://exemplo.com/a.jpg' })).toBe(false)
    expect(isUsablePhoto({ ...photo, dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' })).toBe(false)
    expect(isUsablePhoto({ ...photo, dataUrl: 'data:image/png;base64,AAA" onload="x' })).toBe(false)
    expect(isUsablePhoto({ ...photo, width: 0 })).toBe(false)
    expect(isUsablePhoto(undefined)).toBe(false)
  })

  it('toda cena mostra a foto no Stories, dentro das margens e sem estourar o layout; nos outros formatos ela entra quando cabe', () => {
    let feedShown = 0, feedTotal = 0
    for (const d of all) {
      for (const f of ['story', 'feed', 'square'] as const) {
        const s = renderScene(d, { format: f, palette: 'noite-lima', tone: 'auto', photo })
        expect(s.overflow, `${d.id} ${f}`).toBe(false)
        if (f === 'story') expect(s.photoShown, `${d.id} story`).toBe(true)
        if (f === 'feed') { feedTotal++; if (s.photoShown) feedShown++ }
        if (!s.photoShown) { expect(s.svg).not.toContain('<image'); continue }
        expect(s.svg).toContain('clip-path="url(#foto)"')
        const m = s.svg.match(/<clipPath id="foto"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)!
        const [x, y, w, h] = m.slice(1).map(Number)
        const sf = FORMATS[f].safe
        expect(x).toBeGreaterThanOrEqual(sf.left - 0.5)
        expect(x + w).toBeLessThanOrEqual(FORMATS[f].width - sf.right + 0.5)
        expect(y).toBeGreaterThanOrEqual(sf.top - 0.5)
        expect(y + h).toBeLessThanOrEqual(FORMATS[f].height - sf.bottom + 0.5)
        expect(s.alt).toContain('foto escolhida por você')
      }
    }
    expect(feedShown / feedTotal).toBeGreaterThan(0.5) // a maioria das cenas também comporta foto no feed
  })

  it('sem foto, ou com foto inválida, o desenho não muda e a foto não é mencionada', () => {
    const d = pick('opening')!
    const sem = renderScene(d, { format: 'story', palette: 'noite-lima', tone: 'auto' })
    expect(sem.photoShown).toBe(false)
    expect(sem.svg).not.toContain('<image')
    const ruim = renderScene(d, { format: 'story', palette: 'noite-lima', tone: 'auto', photo: { ...photo, dataUrl: 'javascript:alert(1)' } })
    expect(ruim.photoShown).toBe(false)
    expect(ruim.svg).not.toContain('javascript')
  })
})

describe('movimento da prévia (docs/VISUAL_SYSTEM.md §20)', () => {
  const all = sets.flatMap((x) => x.all)
  it('sem movimento (padrão, usado na exportação) o SVG não traz animação nem marcador de contagem', () => {
    for (const d of all) {
      const s = renderScene(d, { format: 'story', palette: 'noite-lima', tone: 'auto' })
      expect(s.svg, d.id).not.toContain('@keyframes')
      expect(s.svg, d.id).not.toContain('class="m ')
      expect(s.svg, d.id).not.toContain('data-count')
    }
  })
  it('com movimento a cena ganha as animações e o quadro final continua com os mesmos textos e a mesma geometria', () => {
    for (const d of all) {
      const quieto = renderScene(d, { format: 'story', palette: 'noite-lima', tone: 'auto' })
      const animado = renderScene(d, { format: 'story', palette: 'noite-lima', tone: 'auto', motion: true })
      expect(animado.overflow, d.id).toBe(quieto.overflow)
      expect(animado.svg, d.id).toContain('@keyframes rw-up')
      expect(animado.svg, d.id).toContain('prefers-reduced-motion')
      // Tirando as envolturas e o marcador de contagem, é o mesmo desenho do PNG.
      const limpo = animado.svg.replace(/<style>@keyframes[^<]*<\/style>/, '').replace(/<g class="m [^"]*" style="--d:\d+ms">/g, '').replace(/ data-count="1"/g, '')
      const semG = (t: string) => t.replace(/<\/g>/g, '')
      expect(semG(limpo).length, d.id).toBeLessThanOrEqual(semG(quieto.svg).length + 0)
      expect(semG(limpo).replace(/<\/g>/g, ''), d.id).toBe(semG(quieto.svg))
    }
  })
  it('números grandes levam o marcador de contagem só na prévia animada', () => {
    const d = all.find((x) => x.id === 'steps-estimate')!
    expect(renderScene(d, { format: 'story', palette: 'noite-lima', motion: true }).svg).toContain('data-count="1"')
  })
})

describe('marco de 2.000 km (grade de casas)', () => {
  const marco = sets.find((x) => x.s.id === 'marco')!
  const d = marco.all.find((x) => x.id === 'km-grid')!
  it('a cena existe nos dados sintéticos de 2.000 km e desenha exatamente uma casa por quilômetro', () => {
    expect(d).toBeDefined()
    for (const format of formats) {
      const { svg, overflow } = renderScene(d, { format, palette: 'noite-lima' })
      expect(overflow).toBe(false)
      // cada casa é um subcaminho "M x y h w v w h -w z"; a última casa é um <rect> à parte
      expect((svg.match(/M[\d.-]+ [\d.-]+h/g) ?? []).length).toBe(2000)
    }
  })
  it('a animação só existe na prévia: o PNG (sem movimento) não traz classes de animação', () => {
    const still = renderScene(d, { format: 'story', palette: 'noite-lima' }).svg
    const moving = renderScene(d, { format: 'story', palette: 'noite-lima', motion: true }).svg
    expect(still).not.toContain('class="m ')
    expect(moving).toContain('class="m ')
    expect(still.match(/M[\d.-]+ [\d.-]+h/g)?.length).toBe(moving.match(/M[\d.-]+ [\d.-]+h/g)?.length)
  })
  it('o texto do rodapé da cena não repete a data da legenda da última casa', () => {
    expect(d.cardText).not.toMatch(/dezembro|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro/)
    expect(d.chart?.kind === 'kmgrid' && d.chart.last).toMatch(/^2\.000º km: \d+ de \w+, gravação de [\d,]+ km$/)
  })
})
