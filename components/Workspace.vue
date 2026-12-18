<script setup lang="ts">
import { ref } from 'vue'
import DataControls from '~/components/storage/DataControls.vue'
import { useImport } from '~/composables/useImport'
import { useStorage } from '~/composables/useStorage'
import { formatInteger } from '~/utils/formatters'
import { formatDateBR } from '~/utils/dates'

const imp = useImport()
const storage = useStorage()

type Tab = 'retrospectiva' | 'painel'
const TABS: { id: Tab; label: string }[] = [{ id: 'retrospectiva', label: 'Retrospectiva' }, { id: 'painel', label: 'Painel (Meu ano e Evolução)' }]
const tab = ref<Tab>('retrospectiva')
function onKey(e: KeyboardEvent) {
  const i = TABS.findIndex((t) => t.id === tab.value)
  const j = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : -1
  if (j < 0) return
  e.preventDefault(); tab.value = TABS[j]!.id
  ;(document.getElementById(`ws-${TABS[j]!.id}`) as HTMLElement | null)?.focus()
}
</script>

<template>
  <div>
    <p v-if="imp.state.source === 'saved' && storage.state.saved" class="msg info" role="status">
      Abrimos os dados que você guardou neste navegador: {{ formatInteger(storage.state.saved.count) }} atividades
      <template v-if="storage.state.saved.firstDate">({{ formatDateBR(storage.state.saved.firstDate) }} a {{ formatDateBR(storage.state.saved.lastDate!) }})</template>.
      Exportou um arquivo novo do Garmin? <button class="btn" type="button" @click="imp.cancel()">Adicionar arquivo novo</button>
    </p>
    <div role="tablist" aria-label="Áreas do aplicativo" class="ws-tabs" @keydown="onKey">
      <button v-for="t in TABS" :id="`ws-${t.id}`" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" :aria-controls="`ws-panel-${t.id}`" :tabindex="tab === t.id ? 0 : -1" :class="{ on: tab === t.id }" @click="tab = t.id">{{ t.label }}</button>
    </div>
    <!-- v-show: a retrospectiva mantém ordem, cenas removidas e textos editados ao alternar de aba -->
    <div v-show="tab === 'retrospectiva'" id="ws-panel-retrospectiva" role="tabpanel" aria-labelledby="ws-retrospectiva"><StoryExperience /></div>
    <div v-show="tab === 'painel'" id="ws-panel-painel" role="tabpanel" aria-labelledby="ws-painel"><Dashboard /></div>
    <DataControls />
  </div>
</template>

<style scoped>
.ws-tabs { display: flex; gap: 8px; flex-wrap: wrap; border-bottom: 1px solid var(--line); margin-bottom: 16px; padding-bottom: 12px; }
.ws-tabs button { font: inherit; font-weight: 700; padding: 10px 20px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); cursor: pointer; }
.ws-tabs button.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
</style>
