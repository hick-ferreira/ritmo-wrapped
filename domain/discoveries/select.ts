import { buildContext, type Ctx } from './context'
import { CLOSING_RULE, CORE_RULES, OPENING_RULE, closingComplement } from './rules'
import { ROLE_ORDER, type DiscardedDiscovery, type Discovery, type DiscoveryInput, type DiscoveryResult, type ExtraDiscovery } from './types'

const MIN_SCORE = 40
const ROLE_CAP = 2

/**
 * Motor de descobertas: avalia todas as regras, descarta o que os dados não sustentam,
 * aplica diversidade (uma por família), limite por papel e ordena pela narrativa.
 * Determinístico: mesmos dados → mesma sequência.
 */
export function selectDiscoveries(input: DiscoveryInput): DiscoveryResult {
  const ctx = buildContext(input)
  if (!ctx) {
    return { sequence: [], extras: [], discarded: [], lean: true, notes: [`Não há atividades elegíveis em ${input.year} para montar a retrospectiva.`] }
  }
  const discarded: DiscardedDiscovery[] = []
  const extras: ExtraDiscovery[] = []
  // Descarta da seleção automática, mas guarda a cena válida para o usuário poder adicioná-la.
  const leaveOut = (d: Discovery, reason: string) => { discarded.push({ id: d.id, reason }); extras.push({ discovery: d, reason }) }
  const evaluate = (rules: { id: string; run: (c: Ctx) => Discovery | string }[]) => {
    const ok: Discovery[] = []
    for (const r of rules) {
      const res = r.run(ctx)
      if (typeof res === 'string') discarded.push({ id: r.id, reason: res })
      else ok.push(res)
    }
    return ok
  }
  const open = evaluate([OPENING_RULE])
  const close = evaluate([CLOSING_RULE])
  const candidates = evaluate(CORE_RULES)

  // O roteiro cresce com o histórico: ~1 cena de núcleo a cada 3 atividades, de 1 a 7.
  const maxCore = input.maxCore ?? Math.max(1, Math.min(7, Math.ceil(ctx.acts.length / 3)))
  // Melhor primeiro; empate resolvido por id para ser determinístico.
  candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))

  const core: Discovery[] = []
  const subjectTaken = new Map<string, string>()
  const familyTaken = new Map<string, string>()
  const perRole = new Map<string, number>()
  for (const d of candidates) {
    if (d.score < MIN_SCORE) { leaveOut(d, `pontuação baixa (${Math.round(d.score)}; mínimo ${MIN_SCORE})`); continue }
    const clash = familyTaken.get(d.family)
    // Os totais soltos (distância, tempo, subida) ficam disponíveis como extras quando o mosaico já os mostra.
    if (clash === 'year-in-numbers') { leaveOut(d, 'os mesmos totais já aparecem em "O ano em fichas"'); continue }
    if (clash) { discarded.push({ id: d.id, reason: `redundante com "${clash}" (mesma família: ${d.family})` }); continue }
    const sharedSubject = d.subjectActivityIds?.find((id) => subjectTaken.has(id))
    if (sharedSubject) { discarded.push({ id: d.id, reason: `destaca a mesma atividade já mostrada em "${subjectTaken.get(sharedSubject)}"` }); continue }
    if ((perRole.get(d.role) ?? 0) >= ROLE_CAP) { leaveOut(d, `limite de ${ROLE_CAP} cenas para o papel "${d.role}"`); continue }
    if (core.length >= maxCore) { leaveOut(d, `fora do limite de ${maxCore} cenas`); continue }
    core.push(d)
    familyTaken.set(d.family, d.id)
    d.subjectActivityIds?.forEach((id) => subjectTaken.set(id, d.id))
    perRole.set(d.role, (perRole.get(d.role) ?? 0) + 1)
  }

  const roleIndex = (d: Discovery) => ROLE_ORDER.indexOf(d.role)
  const body = [...open, ...core.sort((a, b) => roleIndex(a) - roleIndex(b) || b.score - a.score || a.id.localeCompare(b.id))]
  // A mesma curiosidade não aparece em dois cards: a cena "equivalência" já ocupa a de distância; depois vale a primeira na ordem da sequência.
  const shown = new Set<string>(body.some((d) => d.id === 'equivalence') ? ['distance-eq'] : [])
  const deduped = body.map((d) => {
    if (!d.complement) return d
    if (shown.has(d.complement.key)) { const { complement: _drop, ...rest } = d; return rest as Discovery }
    shown.add(d.complement.key)
    return d
  })
  // O encerramento fecha com a primeira curiosidade que ainda não foi usada (pode não haver nenhuma).
  const closed = close.map((d) => ({ ...d, complement: closingComplement(ctx, shown) }))
  const ordered = [...deduped, ...closed]

  const notes: string[] = []
  if (ctx.partialYear) notes.push(`Período parcial: o arquivo cobre de ${ctx.period.from.split('-').reverse().join('/')} a ${ctx.period.to.split('-').reverse().join('/')} em ${ctx.year}.`)
  const lean = ordered.length < 6
  if (lean) notes.push('Retrospectiva enxuta: os dados sustentam poucas cenas. Isso é esperado em históricos pequenos.')
  if (ctx.includeIndoor && ctx.summary.indoorCount > 0) notes.push(`${ctx.summary.indoorCount} atividade(s) em esteira estão incluídas; é possível excluí-las.`)

  return { sequence: ordered, extras, discarded, notes, lean, period: ctx.period }
}

/**
 * Avalia TODAS as regras sem aplicar seleção (diversidade, limites). Uso: galeria de QA visual
 * e ferramentas de diagnóstico; a retrospectiva usa `selectDiscoveries`.
 */
export function evaluateAll(input: DiscoveryInput): Discovery[] {
  const ctx = buildContext(input)
  if (!ctx) return []
  return [OPENING_RULE, ...CORE_RULES, CLOSING_RULE]
    .map((r) => r.run(ctx))
    .filter((x): x is Discovery => typeof x !== 'string')
}
