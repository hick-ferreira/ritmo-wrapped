/**
 * Plano da retrospectiva: quais cenas aparecem, em que ordem, e os textos editados pelo usuário.
 * Lógica pura (sem Vue): a interface só chama estas funções. Números nunca são editáveis; só textos.
 */
export type SceneEdit = { title?: string; subtitle?: string }

export type StoryPlan = {
  /** Todos os ids, na ordem escolhida (inclui removidos, para restaurar na posição de origem). */
  order: string[]
  removed: string[]
  edits: Record<string, SceneEdit>
}

export const MAX_TITLE = 90
export const MAX_SUBTITLE = 220

type Ranked = { id: string; role: string; score: number }

/**
 * Plano inicial: as cenas selecionadas ficam visíveis; as extras (válidas, mas não selecionadas) entram
 * escondidas, já no ponto narrativo certo, para o usuário poder adicioná-las sem reordenar à mão.
 * Ordem: abertura, depois papel narrativo, pontuação (maior primeiro) e id; encerramento por último.
 */
export function buildPlan(selected: readonly Ranked[], extras: readonly Ranked[], roleOrder: readonly string[]): StoryPlan {
  const rank = (r: string) => { const i = roleOrder.indexOf(r); return i < 0 ? roleOrder.length : i }
  const all = [...selected, ...extras.filter((e) => !selected.some((s) => s.id === e.id))]
  all.sort((a, b) => rank(a.role) - rank(b.role) || b.score - a.score || a.id.localeCompare(b.id))
  const extraIds = new Set(extras.map((e) => e.id))
  const selectedIds = new Set(selected.map((s) => s.id))
  return { order: all.map((x) => x.id), removed: all.filter((x) => extraIds.has(x.id) && !selectedIds.has(x.id)).map((x) => x.id), edits: {} }
}

export const createPlan = (ids: readonly string[]): StoryPlan => ({ order: [...ids], removed: [], edits: {} })

export const visibleIds = (p: StoryPlan): string[] => p.order.filter((id) => !p.removed.includes(id))

/** Remove uma cena; nunca deixa a retrospectiva sem nenhuma cena visível. */
export function removeScene(p: StoryPlan, id: string): StoryPlan {
  if (!p.order.includes(id) || p.removed.includes(id)) return p
  if (visibleIds(p).length <= 1) return p
  return { ...p, removed: [...p.removed, id] }
}

export function restoreScene(p: StoryPlan, id: string): StoryPlan {
  return p.removed.includes(id) ? { ...p, removed: p.removed.filter((x) => x !== id) } : p
}

/** Move a cena uma posição para cima (-1) ou para baixo (+1) entre as visíveis. */
export function moveScene(p: StoryPlan, id: string, delta: -1 | 1): StoryPlan {
  const vis = visibleIds(p)
  const i = vis.indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= vis.length) return p
  const a = p.order.indexOf(id), b = p.order.indexOf(vis[j]!)
  const order = [...p.order]
  ;[order[a], order[b]] = [order[b]!, order[a]!]
  return { ...p, order }
}

/** Normaliza texto digitado: espaços colapsados, sem quebras de linha, limitado; vazio vira `undefined`. */
export function normalizeText(raw: string | undefined, max: number): string | undefined {
  const t = (raw ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
  return t === '' ? undefined : t
}

export function setEdit(p: StoryPlan, id: string, field: keyof SceneEdit, raw: string): StoryPlan {
  if (!p.order.includes(id)) return p
  const value = normalizeText(raw, field === 'title' ? MAX_TITLE : MAX_SUBTITLE)
  const cur = { ...p.edits[id] }
  if (value === undefined) delete cur[field]
  else cur[field] = value
  const edits = { ...p.edits }
  if (Object.keys(cur).length) edits[id] = cur
  else delete edits[id]
  return { ...p, edits }
}

export const clampIndex = (i: number, n: number) => (n <= 0 ? 0 : Math.min(Math.max(i, 0), n - 1))

/** Ano padrão: o mais recente com atividade no arquivo. */
export const defaultYear = (years: readonly number[]): number | undefined => (years.length ? Math.max(...years) : undefined)
