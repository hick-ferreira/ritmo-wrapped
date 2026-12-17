import { describe, expect, it } from 'vitest'
import { ROLE_ORDER } from '../../domain/discoveries'
import { buildPlan, clampIndex, createPlan, defaultYear, MAX_SUBTITLE, MAX_TITLE, moveScene, normalizeText, removeScene, restoreScene, setEdit, visibleIds } from '../../domain/story/plan'

const p0 = createPlan(['a', 'b', 'c', 'd'])

describe('plano da retrospectiva', () => {
  it('começa com todas as cenas visíveis, na ordem original', () => {
    expect(visibleIds(p0)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('remove e restaura na posição de origem', () => {
    const p = removeScene(p0, 'b')
    expect(visibleIds(p)).toEqual(['a', 'c', 'd'])
    expect(visibleIds(restoreScene(p, 'b'))).toEqual(['a', 'b', 'c', 'd'])
  })
  it('nunca remove a última cena visível', () => {
    let p = p0
    for (const id of ['a', 'b', 'c', 'd']) p = removeScene(p, id)
    expect(visibleIds(p)).toEqual(['d'])
  })
  it('ignora ids desconhecidos e remoção repetida', () => {
    expect(removeScene(p0, 'zzz')).toBe(p0)
    const p = removeScene(p0, 'a')
    expect(removeScene(p, 'a')).toBe(p)
  })
  it('move entre as visíveis, pulando as removidas', () => {
    const p = removeScene(p0, 'b') // a, c, d
    expect(visibleIds(moveScene(p, 'c', -1))).toEqual(['c', 'a', 'd'])
    expect(visibleIds(moveScene(p, 'a', 1))).toEqual(['c', 'a', 'd'])
  })
  it('não move além das pontas', () => {
    expect(moveScene(p0, 'a', -1)).toBe(p0)
    expect(moveScene(p0, 'd', 1)).toBe(p0)
  })
  it('mover não altera o conjunto de cenas nem os removidos', () => {
    const p = moveScene(removeScene(p0, 'c'), 'a', 1)
    expect([...p.order].sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(p.removed).toEqual(['c'])
  })
})

describe('edição de texto', () => {
  it('colapsa espaços e remove caracteres de controle e quebras de linha', () => {
    expect(normalizeText('  Meu \n\n ano\t  correndo ', 90)).toBe('Meu ano correndo')
  })
  it('vazio ou só espaços volta ao texto original (undefined)', () => {
    expect(normalizeText('   ', 90)).toBeUndefined()
    expect(normalizeText(undefined, 90)).toBeUndefined()
  })
  it('limita o tamanho', () => {
    expect(normalizeText('x'.repeat(500), MAX_TITLE)!.length).toBe(MAX_TITLE)
    expect(normalizeText('y'.repeat(500), MAX_SUBTITLE)!.length).toBe(MAX_SUBTITLE)
  })
  it('setEdit guarda e limpa a edição', () => {
    let p = setEdit(p0, 'a', 'title', 'Meu título')
    expect(p.edits.a).toEqual({ title: 'Meu título' })
    p = setEdit(p, 'a', 'subtitle', 'Sub')
    expect(p.edits.a).toEqual({ title: 'Meu título', subtitle: 'Sub' })
    p = setEdit(p, 'a', 'title', '   ')
    expect(p.edits.a).toEqual({ subtitle: 'Sub' })
    p = setEdit(p, 'a', 'subtitle', '')
    expect(p.edits).toEqual({})
  })
  it('não altera o plano original (imutável) e ignora cena inexistente', () => {
    setEdit(p0, 'a', 'title', 'X')
    expect(p0.edits).toEqual({})
    expect(setEdit(p0, 'zzz', 'title', 'X')).toBe(p0)
  })
})

describe('utilitários', () => {
  it('clampIndex', () => {
    expect(clampIndex(-3, 5)).toBe(0)
    expect(clampIndex(9, 5)).toBe(4)
    expect(clampIndex(2, 0)).toBe(0)
  })
  it('ano padrão é o mais recente do arquivo', () => {
    expect(defaultYear([2024, 2026, 2025])).toBe(2026)
    expect(defaultYear([])).toBeUndefined()
  })
})

describe('buildPlan: extras entram escondidas e já no ponto narrativo certo', () => {
  const sel = [
    { id: 'opening', role: 'abertura', score: 100 }, { id: 'total', role: 'escala', score: 80 },
    { id: 'yoy', role: 'ritmo', score: 85 }, { id: 'month', role: 'ritmo', score: 80 }, { id: 'closing', role: 'encerramento', score: 10 },
  ]
  const extras = [{ id: 'pace', role: 'ritmo', score: 60 }, { id: 'streak', role: 'consistencia', score: 70 }]
  const plan = buildPlan(sel, extras, ROLE_ORDER)
  it('selecionadas visíveis, extras escondidas', () => {
    expect(visibleIds(plan)).toEqual(['opening', 'total', 'yoy', 'month', 'closing'])
    expect(plan.removed.sort()).toEqual(['pace', 'streak'])
  })
  it('ao adicionar, a cena aparece no seu papel narrativo (ritmo depois de month; consistência antes do encerramento)', () => {
    const p = restoreScene(restoreScene(plan, 'pace'), 'streak')
    expect(visibleIds(p)).toEqual(['opening', 'total', 'yoy', 'month', 'pace', 'streak', 'closing'])
  })
  it('abertura sempre primeiro e encerramento sempre último, mesmo com extras', () => {
    const p = restoreScene(plan, 'streak')
    expect(visibleIds(p)[0]).toBe('opening')
    expect(visibleIds(p).at(-1)).toBe('closing')
  })
  it('extra repetida entre selecionadas não duplica', () => {
    expect(buildPlan(sel, [{ id: 'yoy', role: 'ritmo', score: 85 }], ROLE_ORDER).order.filter((x) => x === 'yoy')).toHaveLength(1)
    expect(buildPlan(sel, [{ id: 'yoy', role: 'ritmo', score: 85 }], ROLE_ORDER).removed).toEqual([])
  })
  it('sem extras equivale ao plano simples', () => {
    expect(visibleIds(buildPlan(sel, [], ROLE_ORDER))).toEqual(['opening', 'total', 'yoy', 'month', 'closing'])
  })
})
