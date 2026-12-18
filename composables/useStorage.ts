import { computed, reactive, readonly } from 'vue'
import { useImport } from '~/composables/useImport'
import type { Activity } from '~/domain/activities/types'
import { idbStore, idbSupported } from '~/services/storage/idb'
import { buildDataset, readDataset, type DatasetStore, type StoredMeta } from '~/services/storage/stored'
import { coverageOf } from '~/services/importers/coverage'

/**
 * Armazenamento local OPCIONAL. Por padrão nada é gravado; só com o consentimento explícito do usuário
 * ("Lembrar neste navegador"). Guarda um conjunto mínimo de campos (ver services/storage/stored.ts).
 */
type SavedInfo = StoredMeta & { firstDate?: string; lastDate?: string }

const state = reactive({
  supported: false,
  ready: false,
  busy: false,
  saved: null as SavedInfo | null,
  /** Atividades lidas do armazenamento (em memória), usadas para abrir e para detectar reimportação. */
  savedActivities: [] as Activity[],
  notice: '',
  error: '',
})

let store: DatasetStore | null = null
const getStore = () => (store ??= idbStore())

const describe = (activities: Activity[], meta: StoredMeta): SavedInfo => {
  const c = coverageOf(activities)
  return { ...meta, firstDate: c.firstDate, lastDate: c.lastDate }
}

async function init() {
  if (state.ready) return
  state.supported = idbSupported()
  try {
    if (state.supported) {
      const raw = await getStore().load()
      const d = readDataset(raw)
      if (d && d.activities.length) {
        state.savedActivities = d.activities
        state.saved = describe(d.activities, d.meta!)
        if (d.dropped) state.notice = `${d.dropped} registro(s) salvos estavam inválidos e foram ignorados.`
        // Dados que o usuário escolheu guardar abrem sozinhos: depois de uma atualização do site, não é preciso subir o arquivo de novo.
        if (useImport().state.status === 'idle') useImport().loadStored([...d.activities])
      } else if (raw && Array.isArray(raw.activities) && raw.activities.length) {
        // Há algo guardado, mas não foi possível ler (versão desconhecida): avisa em vez de parecer que nunca existiu.
        state.notice = 'Os dados guardados neste navegador foram gravados por outra versão do aplicativo e não puderam ser lidos. Importe o CSV novamente para guardá-los de novo.'
      }
    }
  } catch {
    state.error = 'Não foi possível ler os dados salvos neste navegador.'
  } finally {
    state.ready = true
  }
}

async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
  state.busy = true; state.error = ''; state.notice = ''
  try { return await fn() } catch (e) { state.error = e instanceof Error ? e.message : 'Falha no armazenamento do navegador.' } finally { state.busy = false }
}

/** Guarda o conjunto atual neste navegador (substitui o que havia). Só chamar com consentimento. */
async function remember(activities: readonly Activity[]) {
  return run(async () => {
    const ds = buildDataset(activities)
    await getStore().save(ds)
    const check = readDataset(await getStore().load())
    if (!check || check.activities.length !== activities.length) throw new Error('A gravação não pôde ser conferida. Os dados não foram guardados.')
    state.savedActivities = check.activities
    state.saved = describe(check.activities, check.meta!)
  })
}

/** Remove os dados guardados e confere, lendo de volta, que não sobrou nada. */
async function forget(): Promise<boolean> {
  const ok = await run(async () => {
    await getStore().clear()
    if (!(await getStore().isEmpty())) throw new Error('Algo ficou guardado no navegador. Tente apagar de novo.')
    state.saved = null
    state.savedActivities = []
    return true
  })
  return ok === true
}

/** "Apagar meus dados": memória da sessão + armazenamento do navegador, com conferência. */
async function eraseAll(): Promise<boolean> {
  const imp = useImport()
  imp.cancel()
  const ok = state.supported ? await forget() : true
  if (ok) state.notice = 'Pronto: seus dados foram apagados da memória e do armazenamento deste navegador. Nada ficou guardado.'
  return ok
}

function openSaved() {
  if (!state.saved) return
  useImport().loadStored([...state.savedActivities])
}

export function useStorage() {
  return {
    state: readonly(state),
    remembering: computed(() => state.saved !== null),
    savedActivities: computed(() => state.savedActivities as Activity[]),
    savedIds: computed(() => new Set(state.savedActivities.map((a) => a.id))),
    init, remember, forget, eraseAll, openSaved,
    dismissNotice: () => { state.notice = ''; state.error = '' },
  }
}
