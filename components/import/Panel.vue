<template>
  <section aria-labelledby="titulo-importar" :class="{ review: state.status === 'review' }">
    <!-- 1. Início / arquivo -->
    <template v-if="state.status === 'idle' || state.status === 'error' || state.status === 'reading'">
      <h1 id="titulo-importar">Seu ano em movimento.</h1>
      <p class="lead">
        Importe o CSV de atividades exportado do Garmin Connect. O arquivo é lido
        <strong>aqui no seu navegador</strong>: não é enviado a nenhum servidor e não pedimos login nem senha do Garmin.
      </p>

      <div
        class="drop"
        :class="{ over: dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <p><strong>Escolha o arquivo CSV</strong><span class="only-wide"> ou arraste-o até aqui</span>.</p>
        <label class="btn primary" for="arquivo-csv" style="display: inline-block; cursor: pointer">Escolher arquivo CSV</label>
        <input id="arquivo-csv" ref="fileInput" class="sr-only" type="file" accept=".csv,text/csv" @change="onPick">
        <p class="hint">No Garmin Connect: Atividades → Todas as atividades → Exportar CSV.</p>
      </div>

      <p v-if="state.status === 'reading'" role="status" aria-live="polite">Lendo e validando o arquivo…</p>
      <div v-if="state.status === 'error'" class="msg blocking" role="alert">
        <strong>Erro.</strong> {{ state.error }}
      </div>

      <p v-if="storage.state.notice && !storage.state.saved" class="msg info" role="status">{{ storage.state.notice }}</p>
      <section v-if="storage.state.saved" class="card" aria-labelledby="titulo-salvos">
        <h2 id="titulo-salvos">Dados salvos neste navegador</h2>
        <p>
          {{ formatInteger(storage.state.saved.count) }} atividades
          <template v-if="storage.state.saved.firstDate">({{ formatDateBR(storage.state.saved.firstDate) }} a {{ formatDateBR(storage.state.saved.lastDate!) }})</template>,
          guardadas por escolha sua. Nada sai do aparelho.
        </p>
        <p v-if="storage.state.notice" class="hint" role="status">{{ storage.state.notice }}</p>
        <div class="actions">
          <button class="btn primary" type="button" @click="storage.openSaved()">Abrir dados salvos</button>
          <button class="btn" type="button" :disabled="storage.state.busy" @click="askDelete">Apagar meus dados</button>
        </div>
      </section>
      <p v-else class="hint">
        Privacidade: por padrão nada é guardado. Ao confirmar a importação, você pode escolher “Lembrar neste navegador”; só então os dados ficam neste aparelho (e abrem sozinhos nas próximas visitas), e podem ser apagados quando quiser.
      </p>
    </template>

    <!-- 2. Revisão antes de confirmar -->
    <template v-else-if="state.status === 'review' && report">
      <h1 id="titulo-importar">Revise antes de importar</h1>
      <p class="lead">
        Arquivo <strong>{{ state.fileName }}</strong> ({{ formatInteger(Math.round(state.fileSize / 1024)) }} KB).
        Nada foi salvo ainda: só depois de confirmar os dados ficam disponíveis nesta sessão.
      </p>

      <fieldset v-if="!storage.state.saved && storage.state.supported" class="card">
        <legend><strong>Da próxima vez</strong></legend>
        <label class="remember"><input v-model="remember" type="checkbox"> <span><strong>Lembrar neste navegador</strong>, para não precisar subir o arquivo de novo</span></label>
        <details class="remember-more">
          <summary>O que fica guardado?</summary>
          <p class="hint">
            Opcional. Guardamos neste aparelho (nada é enviado) só data e hora, modalidade, distância, tempos, ritmo médio e subida de cada atividade. Não guardamos título, frequência cardíaca, cadência, calorias nem o arquivo CSV.
            Ao reabrir o site, seus dados abrem sozinhos; você só importa um arquivo quando tiver um novo. Dá para apagar tudo quando quiser.
          </p>
        </details>
      </fieldset>
      <p v-else-if="storage.state.ready && !storage.state.supported" class="msg info" role="status">
        Este navegador não permite guardar dados neste aparelho (por exemplo, no modo privado). Os dados ficam só nesta aba, e ao fechá-la será preciso importar o arquivo de novo.
      </p>

      <div class="card" aria-labelledby="h-resumo">
        <h2 id="h-resumo">Resumo da leitura</h2>
        <div class="grid stats">
          <div class="stat"><div class="v">{{ formatInteger(report.rowsRead) }}</div><div class="l">linhas lidas</div></div>
          <div class="stat"><div class="v">{{ formatInteger(report.activities.length) }}</div><div class="l">atividades válidas</div></div>
          <div class="stat"><div class="v">{{ formatInteger(report.skippedRows.length) }}</div><div class="l">linhas ignoradas</div></div>
          <div class="stat"><div class="v">{{ formatInteger(report.duplicates.length) }}</div><div class="l">possíveis duplicidades</div></div>
          <div class="stat"><div class="v">{{ formatInteger(report.coverage.activeDays) }}</div><div class="l">dias com atividade</div></div>
        </div>
        <p v-if="report.coverage.firstDate" style="margin-top: 14px">
          Período encontrado nos dados: <strong>{{ formatDateBR(report.coverage.firstDate) }}</strong> a
          <strong>{{ formatDateBR(report.coverage.lastDate) }}</strong>
          (anos: {{ report.coverage.years.join(', ') }}). Isso mostra o que há no arquivo; não prova que cada ano esteja completo.
        </p>
      </div>

      <div v-if="report.issues.length" class="card" aria-labelledby="h-avisos">
        <h2 id="h-avisos">Avisos e erros</h2>
        <div v-for="(i, k) in orderedIssues" :key="k" class="msg" :class="i.severity">
          <strong>{{ severityLabel[i.severity] }}</strong>{{ i.message }}
        </div>
      </div>

      <div class="card" aria-labelledby="h-interp">
        <h2 id="h-interp">Como interpretamos o arquivo</h2>
        <div class="fields">
          <div>
            <label for="sel-unidade">Unidade da distância</label>
            <select id="sel-unidade" :value="report.settings.distanceUnit ?? ''" @change="onUnit">
              <option value="" disabled>Selecione…</option>
              <option value="km">Quilômetros (km)</option>
              <option value="mi">Milhas (mi)</option>
              <option value="m">Metros (m)</option>
            </select>
            <p class="hint">
              {{ unitHint }} Natação é sempre lida em metros.
            </p>
          </div>
          <div v-if="has('missing_date_column')">
            <label for="sel-data">Coluna da data</label>
            <select id="sel-data" @change="onDateColumn">
              <option value="" selected disabled>Selecione…</option>
              <option v-for="(h, idx) in report.headers" :key="idx" :value="idx">{{ h }}</option>
            </select>
          </div>
          <div v-if="has('date_order_ambiguous')">
            <label for="sel-ordem">Formato da data</label>
            <select id="sel-ordem" @change="onDateOrder">
              <option value="" selected disabled>Selecione…</option>
              <option value="dmy">dia/mês/ano</option>
              <option value="mdy">mês/dia/ano</option>
            </select>
          </div>
          <div v-if="has('distance_style_ambiguous')">
            <label for="sel-num">Formato dos números de distância</label>
            <select id="sel-num" @change="onNumberStyle">
              <option value="" selected disabled>Selecione…</option>
              <option value="br">1.234,5 (vírgula decimal)</option>
              <option value="us">1,234.5 (ponto decimal)</option>
            </select>
          </div>
        </div>
        <details>
          <summary>Colunas reconhecidas ({{ mappedFields.length }}) e não utilizadas ({{ report.unusedColumns.length }})</summary>
          <ul class="plain">
            <li v-for="m in mappedFields" :key="m.field"><strong>{{ m.label }}</strong> ← coluna “{{ m.header }}”</li>
          </ul>
          <p class="hint">Não utilizadas (ficam fora dos cálculos): {{ report.unusedColumns.join(', ') || 'nenhuma' }}.</p>
        </details>
        <details>
          <summary>Ajustar colunas (se algo foi reconhecido errado ou não foi encontrado)</summary>
          <p class="hint">Escolha qual coluna do seu arquivo contém cada informação. A análise é refeita na hora e nada é enviado a lugar nenhum.</p>
          <div class="fields">
            <div v-for="f in editableFields" :key="f">
              <label :for="`col-${f}`">{{ FIELD_LABELS[f] }}</label>
              <select :id="`col-${f}`" :value="report.mapping[f] ?? ''" @change="onColumn(f, $event)">
                <option value="" disabled>Não encontrada</option>
                <option v-for="(h, idx) in report.headers" :key="idx" :value="idx">{{ h }}</option>
              </select>
            </div>
          </div>
        </details>
      </div>

      <details class="card fold" :open="wide">
        <summary>Modalidades identificadas</summary>
        <div class="table-wrap">
          <table>
            <caption class="sr-only">Quantidade de atividades por modalidade</caption>
            <thead><tr><th scope="col">Modalidade</th><th scope="col">Atividades</th></tr></thead>
            <tbody>
              <tr v-for="t in typeRows" :key="t.type"><td>{{ t.label }}</td><td>{{ formatInteger(t.count) }}</td></tr>
            </tbody>
          </table>
        </div>
        <p class="hint">Corridas e outras modalidades serão sempre calculadas em separado.</p>
      </details>

      <details v-if="previewRows.length" class="card fold" :open="wide">
        <summary>Prévia das primeiras linhas</summary>
        <div class="table-wrap">
          <table>
            <caption class="sr-only">Primeiras linhas do arquivo, colunas reconhecidas</caption>
            <thead><tr><th v-for="m in mappedFields" :key="m.field" scope="col">{{ m.header }}</th></tr></thead>
            <tbody>
              <tr v-for="(r, k) in previewRows" :key="k"><td v-for="(c, j) in r" :key="j">{{ c }}</td></tr>
            </tbody>
          </table>
        </div>
      </details>

      <details v-if="report.skippedRows.length" class="card">
        <summary>Linhas ignoradas ({{ report.skippedRows.length }})</summary>
        <ul class="plain">
          <li v-for="s in report.skippedRows.slice(0, 50)" :key="s.rowIndex">Linha de dados {{ s.rowIndex }}: {{ s.reason }}</li>
        </ul>
      </details>

      <details v-if="report.duplicates.length" class="card">
        <summary>Possíveis duplicidades ({{ report.duplicates.length }}) — nada foi removido</summary>
        <ul class="plain">
          <li v-for="(d, k) in report.duplicates.slice(0, 50)" :key="k">
            {{ d.reason }} ({{ d.activityIds.length }} atividades)
          </li>
        </ul>
      </details>

      <details v-if="withWarnings.length" class="card">
        <summary>Atividades com avisos ({{ withWarnings.length }})</summary>
        <ul class="plain">
          <li v-for="a in withWarnings.slice(0, 50)" :key="a.id">
            {{ formatDateBR(a.startDate) }} — {{ a.name ?? a.rawType ?? 'sem título' }}: {{ a.warnings.join(' ') }}
          </li>
        </ul>
        <p v-if="withWarnings.length > 50" class="hint">Mostrando as 50 primeiras.</p>
      </details>

      <fieldset v-if="storage.state.saved" class="card">
        <legend><strong>Você já tem dados salvos neste navegador</strong></legend>
        <p>
          {{ formatInteger(storage.state.saved.count) }} atividades salvas.
          <template v-if="repeated">{{ formatInteger(repeated) }} das {{ formatInteger(report.activities.length) }} deste arquivo já estão entre elas (mesmos identificadores) e não serão duplicadas.</template>
          <template v-else>Nenhuma das atividades deste arquivo está entre elas.</template>
        </p>
        <label class="choice"><input v-model="mode" type="radio" value="merge"> <span>Somar ao que está salvo, sem repetir
          <span v-if="merged" class="hint"> (resultado: {{ formatInteger(merged.merged.length) }} atividades, {{ formatInteger(merged.added) }} novas)</span></span></label>
        <label class="choice"><input v-model="mode" type="radio" value="replace"> Usar só este arquivo e substituir o que está salvo</label>
      </fieldset>

      <!-- No celular, a confirmação fica fixa embaixo: o resumo é lido de cima para baixo e o botão nunca sai da tela. -->
      <div class="actions reviewbar">
        <p v-if="!canConfirm" class="hint" role="status">Resolva os erros para liberar a confirmação.</p>
        <div class="reviewbar-row">
          <button class="btn primary" type="button" :disabled="!canConfirm" @click="onConfirm">Confirmar importação</button>
          <button class="btn" type="button" @click="cancel">Cancelar</button>
        </div>
      </div>
    </template>

    <!-- 3. Confirmado -->
    <template v-else-if="state.status === 'confirmed' && report">
      <h1 id="titulo-importar">Dados importados</h1>
      <p class="lead">
        {{ formatInteger(state.activities.length) }} atividades de {{ formatDateBR(report.coverage.firstDate) }}
        a {{ formatDateBR(report.coverage.lastDate) }} estão disponíveis nesta sessão.
      </p>
      <DataControls />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import DataControls from '~/components/storage/DataControls.vue'
import { ACTIVITY_TYPE_LABELS } from '~/domain/activities/labels'
import type { Activity, NormalizedActivityType } from '~/domain/activities/types'
import { formatInteger } from '~/utils/formatters'
import { formatDateBR } from '~/utils/dates'
import type { DateOrder, DistanceUnit, FieldKey, NumberStyle } from '~/services/importers/types'

import { countRepeated, mergeActivities } from '~/services/storage/stored'

const { state, canConfirm, loadFile, updateOptions, confirm, cancel } = useImport()
const storage = useStorage()
const mode = ref<'merge' | 'replace'>('merge')
/** Opt-in explícito: desligado por padrão. Quem já guarda dados mantém o consentimento dado antes. */
const remember = ref(false)
/** Quantas atividades deste arquivo já estão entre as salvas neste navegador (mesmos ids). */
const repeated = computed(() => (storage.state.saved && report.value ? countRepeated(storage.savedIds.value, report.value.activities) : 0))
const merged = computed(() => (storage.state.saved && report.value ? mergeActivities(storage.savedActivities.value, report.value.activities as Activity[]) : undefined))

async function onConfirm() {
  const useMerge = !!storage.state.saved && mode.value === 'merge' && !!merged.value
  confirm(useMerge ? merged.value!.merged : undefined)
  // Só regrava se o usuário já tinha optado por guardar; o consentimento anterior continua valendo para o conjunto resultante.
  if (storage.state.saved || remember.value) await storage.remember(state.activities as Activity[])
}
const report = computed(() => state.report)
/** Tabelas de apoio abertas no computador e recolhidas no celular. */
const wide = ref(true)
let wideQuery: MediaQueryList | undefined
const syncWide = () => { wide.value = !wideQuery?.matches }
onMounted(() => { wideQuery = matchMedia('(max-width: 900px)'); syncWide(); wideQuery.addEventListener('change', syncWide) })
onBeforeUnmount(() => wideQuery?.removeEventListener('change', syncWide))
// Ao chegar na revisão, começa pelo topo (a tela anterior pode ter ficado rolada).
watch(() => state.status, (st) => { if (st === 'review') window.scrollTo({ top: 0 }) })
const dragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const FIELD_LABELS: Record<FieldKey, string> = {
  type: 'Tipo de atividade', date: 'Data', title: 'Título', distance: 'Distância', calories: 'Calorias',
  time: 'Tempo cronometrado', elapsedTime: 'Tempo decorrido', movingTime: 'Tempo em movimento',
  avgHr: 'FC média', maxHr: 'FC máxima', avgCadence: 'Cadência média', avgSpeed: 'Ritmo/velocidade média',
  elevationGain: 'Subida total',
}
const severityLabel = { blocking: 'Erro: ', warning: 'Atenção: ', info: 'Informação: ' } as const

const orderedIssues = computed(() => {
  const rank = { blocking: 0, warning: 1, info: 2 } as const
  return [...(report.value?.issues ?? [])].sort((a, b) => rank[a.severity] - rank[b.severity])
})
const has = (code: string) => !!report.value?.issues.some((i) => i.code === code)

const mappedFields = computed(() => {
  const r = report.value
  if (!r) return []
  return (Object.entries(r.mapping) as [FieldKey, number][])
    .sort((a, b) => a[1] - b[1])
    .map(([field, idx]) => ({ field, idx, label: FIELD_LABELS[field], header: r.headers[idx] ?? '' }))
})
const previewRows = computed(() => {
  const r = report.value
  return r ? r.previewRows.map((row) => mappedFields.value.map((m) => row[m.idx] ?? '')) : []
})
const typeRows = computed(() =>
  Object.entries(report.value?.coverage.types ?? {})
    .map(([type, count]) => ({ type, count, label: ACTIVITY_TYPE_LABELS[type as NormalizedActivityType] }))
    .sort((a, b) => b.count - a.count),
)
const withWarnings = computed(() => report.value?.activities.filter((a) => a.warnings.length) ?? [])
const unitHint = computed(() => {
  const s = report.value?.settings
  if (s?.distanceUnitSource === 'inferred') return 'Inferida pela coerência entre distância, tempo e ritmo. Confirme se está correta.'
  if (s?.distanceUnitSource === 'override') return 'Definida por você.'
  return 'Não foi possível confirmar sozinha: escolha a unidade usada no seu arquivo.'
})

function onPick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) loadFile(f)
  if (fileInput.value) fileInput.value.value = '' // permite escolher o mesmo arquivo de novo
}
function onDrop(e: DragEvent) {
  dragging.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) loadFile(f)
}
const val = (e: Event) => (e.target as HTMLSelectElement).value
const onUnit = (e: Event) => updateOptions({ distanceUnit: val(e) as DistanceUnit })
const onDateOrder = (e: Event) => updateOptions({ dateOrder: val(e) as DateOrder })
const onNumberStyle = (e: Event) =>
  updateOptions({ numberStyles: { ...state.options.numberStyles, distance: val(e) as NumberStyle } })
/** Colunas que mudam os cálculos e podem ser corrigidas pelo usuário (a data tem seleção própria quando falta). */
const EDITABLE: FieldKey[] = ['type', 'date', 'distance', 'time', 'elapsedTime', 'movingTime', 'elevationGain']
const editableFields = computed(() => EDITABLE.filter((f) => !(f === 'date' && has('missing_date_column'))))
const onColumn = (field: FieldKey, e: Event) => {
  const v = val(e)
  if (v !== '') updateOptions({ columnOverrides: { ...state.options.columnOverrides, [field]: Number(v) } })
}
const onDateColumn = (e: Event) =>
  updateOptions({ columnOverrides: { ...state.options.columnOverrides, date: Number(val(e)) } })

async function askDelete() {
  if (window.confirm('Apagar todos os dados importados desta sessão e do armazenamento deste navegador? Você precisará importar o CSV novamente.')) await storage.eraseAll()
}
</script>

<style scoped>
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.drop:focus-within { border-color: var(--accent); }
.remember-more { margin-top: 4px; }
.remember-more summary { font-weight: 600; color: var(--muted); }
.fold > summary { font-size: 1.25rem; font-weight: 800; }
.choice { display: flex; align-items: flex-start; gap: 10px; min-height: 44px; padding: 8px 0; }
.choice input { margin-top: 4px; }
.reviewbar-row { display: flex; gap: 12px; flex-wrap: wrap; }
.reviewbar .hint { flex-basis: 100%; margin: 0 0 8px; }
/* Celular e tablet estreito (docs/USABILIDADE.md, incremento 3): resumo compacto e Confirmar sempre à mão. */
@media (max-width: 900px) {
  .drop { padding: 24px 16px; }
  .review { padding-bottom: calc(84px + env(safe-area-inset-bottom, 0px)); }
  .stats { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .stats .stat { padding: 10px 8px; }
  .stats .stat .v { font-size: 1.35rem; }
  .stats .stat .l { font-size: .75rem; line-height: 1.25; }
  .remember { display: flex; align-items: flex-start; gap: 10px; min-height: 44px; }
  .remember input { width: 22px; height: 22px; margin-top: 2px; flex: none; }
  .reviewbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; margin: 0; background: var(--panel); border-top: 1px solid var(--line); padding: 8px 14px calc(8px + env(safe-area-inset-bottom, 0px)); }
  .reviewbar-row { flex: 1 1 100%; flex-wrap: nowrap; gap: 8px; }
  .reviewbar-row .btn { min-width: 0; white-space: nowrap; padding: 10px 8px; font-size: .95rem; }
  .reviewbar-row .btn.primary { flex: 1.7 1 0; }
  .reviewbar-row .btn:not(.primary) { flex: 1 1 0; }
}
</style>
