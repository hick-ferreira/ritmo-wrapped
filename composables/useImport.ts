import { computed, reactive, readonly } from 'vue'
import type { Activity } from '~/domain/activities/types'
import { analyzeCsvBytes } from '~/services/importers/garminCsv'
import { coverageOf } from '~/services/importers/coverage'
import type { Coverage, ImportOptions, ImportReport } from '~/services/importers/types'

const MAX_BYTES = 50 * 1024 * 1024

type Status = 'idle' | 'reading' | 'review' | 'confirmed' | 'error'

const state = reactive({
  status: 'idle' as Status,
  fileName: '',
  fileSize: 0,
  error: '',
  options: {} as ImportOptions,
  report: null as ImportReport | null,
  /** Atividades em uso, em memória. Só vão ao armazenamento do navegador se o usuário optar por lembrar (useStorage). */
  activities: [] as Activity[],
  /** Cobertura do conjunto em uso (vem da importação ou dos dados salvos). */
  coverage: null as Coverage | null,
  /** De onde vêm os dados em uso: de um arquivo importado agora ou do que o usuário optou por guardar no navegador. */
  source: null as 'file' | 'saved' | null,
})

// Bytes do arquivo: guardados fora do estado reativo, apenas para reanalisar ao mudar opções.
let bytes: Uint8Array | null = null

function reset() {
  bytes = null
  state.status = 'idle'
  state.fileName = ''
  state.fileSize = 0
  state.error = ''
  state.options = {}
  state.report = null
  state.activities = []
  state.coverage = null
  state.source = null
}

/** Processa o arquivo inteiramente no navegador: nenhum byte sai do dispositivo. */
async function loadFile(file: File) {
  state.error = ''
  if (file.size === 0) {
    state.status = 'error'
    state.error = 'O arquivo está vazio.'
    return
  }
  if (file.size > MAX_BYTES) {
    state.status = 'error'
    state.error = 'O arquivo é maior que 50 MB, o que é incomum para um CSV de atividades. Verifique se é o arquivo certo.'
    return
  }
  state.status = 'reading'
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
    state.fileName = file.name
    state.fileSize = file.size
    state.options = {}
    state.activities = []
    state.report = analyzeCsvBytes(bytes, state.options)
    state.status = 'review'
  } catch (e) {
    bytes = null
    state.report = null
    state.status = 'error'
    state.error = `Não foi possível ler o arquivo: ${e instanceof Error ? e.message : 'erro desconhecido'}.`
  }
}

/** Reanalisa o mesmo arquivo com ajustes do usuário (unidade, formato, coluna). */
function updateOptions(patch: Partial<ImportOptions>) {
  if (!bytes) return
  state.options = { ...state.options, ...patch }
  state.report = analyzeCsvBytes(bytes, state.options)
}

/** `activities` permite confirmar um conjunto já combinado com os dados salvos; sem ele, vale só o arquivo novo. */
function confirm(activities?: Activity[]) {
  if (state.status !== 'review' || !state.report?.canConfirm) return
  state.activities = activities ?? state.report.activities
  state.coverage = coverageOf(state.activities)
  state.status = 'confirmed'
  state.source = 'file'
  bytes = null // o arquivo bruto não é mais necessário
}

/** Abre dados que o usuário optou por guardar neste navegador. */
function loadStored(activities: Activity[]) {
  reset()
  state.activities = activities
  state.coverage = coverageOf(activities)
  state.status = 'confirmed'
  state.source = 'saved'
}

/** Cancelar antes de confirmar descarta tudo; depois de confirmar, equivale a apagar os dados. */
function cancel() {
  reset()
}

export function useImport() {
  return {
    state: readonly(state),
    canConfirm: computed(() => state.status === 'review' && !!state.report?.canConfirm),
    loadFile,
    updateOptions,
    confirm,
    loadStored,
    cancel,
  }
}
