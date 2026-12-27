import { computed, reactive, ref, watch } from 'vue'
import { selectDiscoveries, ROLE_ORDER } from '~/domain/discoveries'
import type { Discovery } from '~/domain/discoveries'
import { buildPlan, clampIndex, createPlan, defaultYear, moveScene, removeScene, restoreScene, setEdit, visibleIds, type StoryPlan } from '~/domain/story/plan'
import type { Activity } from '~/domain/activities/types'
import type { FormatId, PaletteId } from '~/design/tokens'
import type { ScenePhoto } from '~/design/scenes/photo'

type Source = { activities: readonly Readonly<Activity>[]; firstDate?: string; lastDate?: string; years: readonly number[] }

/** Estado da retrospectiva: ano, escopo, plano de cenas, aparência. Tudo em memória, derivado dos dados importados. */
export function useStory(source: () => Source | undefined) {
  const year = ref<number | undefined>(undefined)
  const includeIndoor = ref(true)
  const palette = ref<PaletteId>('noite-lima')
  const format = ref<FormatId>('story')
  const signature = ref(true)
  /** 'auto': cada cena usa o bloco de cor da sua família; 'off': sempre o fundo da paleta. */
  const tone = ref<'auto' | 'off'>('auto')
  /** Fotos escolhidas pelo usuário, por cena. Só em memória: somem ao fechar a página e nunca são gravadas nem enviadas. */
  const photos = ref<Record<string, ScenePhoto>>({})
  const index = ref(0)
  const plan = ref<StoryPlan>(createPlan([]))

  const years = computed(() => [...(source()?.years ?? [])].sort((a, b) => b - a))

  watch(() => source()?.years, (ys) => { if (ys?.length && (year.value === undefined || !ys.includes(year.value))) year.value = defaultYear(ys) }, { immediate: true })

  const result = computed(() => {
    const s = source()
    if (!s || year.value === undefined || !s.firstDate || !s.lastDate) return undefined
    return selectDiscoveries({ activities: s.activities, year: year.value, range: { firstDate: s.firstDate, lastDate: s.lastDate }, includeIndoor: includeIndoor.value })
  })

  // Nova sequência (outro ano ou escopo) → plano e posição recomeçam; edições antigas não se aplicam.
  watch(result, (r) => { plan.value = r ? buildPlan(r.sequence, r.extras.map((e) => e.discovery), ROLE_ORDER) : createPlan([]); index.value = 0 }, { immediate: true })

  const byId = computed(() => new Map([...(result.value?.sequence ?? []), ...(result.value?.extras ?? []).map((e) => e.discovery)].map((d) => [d.id, d])))
  const extraReason = computed(() => new Map((result.value?.extras ?? []).map((e) => [e.discovery.id, e.reason])))
  const visible = computed<Discovery[]>(() => visibleIds(plan.value).map((id) => byId.value.get(id)!).filter(Boolean))
  const removed = computed<Discovery[]>(() => plan.value.removed.map((id) => byId.value.get(id)!).filter(Boolean))
  const current = computed(() => visible.value[index.value])

  const go = (i: number) => { index.value = clampIndex(i, visible.value.length) }
  const next = () => go(index.value + 1)
  const prev = () => go(index.value - 1)

  const apply = (p: StoryPlan, keepId?: string) => {
    plan.value = p
    const i = keepId ? visibleIds(p).indexOf(keepId) : -1
    index.value = clampIndex(i >= 0 ? i : index.value, visibleIds(p).length)
  }

  return reactive({
    year, includeIndoor, palette, format, signature, tone, photos, index, plan, years, result, visible, removed, current, extraReason,
    go, next, prev,
    remove: (id: string) => { const cur = current.value?.id; apply(removeScene(plan.value, id), cur === id ? undefined : cur) },
    restore: (id: string) => apply(restoreScene(plan.value, id), id),
    move: (id: string, d: -1 | 1) => apply(moveScene(plan.value, id, d), id),
    setPhoto: (id: string, p: ScenePhoto) => { photos.value = { ...photos.value, [id]: p } },
    clearPhoto: (id: string) => { const { [id]: _drop, ...rest } = photos.value; photos.value = rest },
    edit: (id: string, field: 'title' | 'subtitle', text: string) => { plan.value = setEdit(plan.value, id, field, text) },
  })
}
