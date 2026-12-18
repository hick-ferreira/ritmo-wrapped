<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Activity } from '~/domain/activities/types'
import DataControls from '~/components/storage/DataControls.vue'
import { useImport } from '~/composables/useImport'
import { useStorage } from '~/composables/useStorage'
import { formatInteger } from '~/utils/formatters'
import { formatDateBR } from '~/utils/dates'

const imp = useImport()
const storage = useStorage()
/** A revisão da importação é longa e termina no botão Confirmar; ao abrir a retrospectiva, volta ao topo, onde está a cena. */
onMounted(() => window.scrollTo({ top: 0 }))
/** Quem já importou sem optar por guardar vê o convite no topo, sem precisar rolar até o fim da página. */
const showRememberInvite = computed(() => imp.state.source === 'file' && !storage.state.saved && storage.state.supported)
async function rememberNow() { await storage.remember(imp.state.activities as Activity[]) }

type Tab = 'retrospectiva' | 'painel'
const TABS: { id: Tab; label: string; full: string }[] = [{ id: 'retrospectiva', label: 'Retrospectiva', full: 'Retrospectiva' }, { id: 'painel', label: 'Painel', full: 'Painel (Meu ano e Evolução)' }]
/** Convite compacto: quem toca em "Agora não" não o vê de novo nesta visita. */
const inviteDismissed = ref(false)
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
  <div class="ws" :class="{ 'bar-pad': tab === 'retrospectiva' }">
    <section v-if="showRememberInvite && !inviteDismissed" class="invite below-narrow" aria-label="Guardar os dados neste navegador">
      <p>Não precisar subir o arquivo de novo? Guarde só o essencial (datas, distâncias, tempos, ritmo e subida) <strong>neste aparelho</strong>. Nada sai dele, e dá para apagar quando quiser.</p>
      <div class="invite-actions">
        <button class="btn primary" type="button" :disabled="storage.state.busy" @click="rememberNow">Lembrar neste navegador</button>
        <button class="btn" type="button" @click="inviteDismissed = true">Agora não</button>
      </div>
      <p v-if="storage.state.error" class="msg blocking" role="alert">{{ storage.state.error }}</p>
    </section>
    <p v-if="imp.state.source === 'saved' && storage.state.saved" class="msg info below-narrow" role="status">
      Abrimos os dados que você guardou neste navegador: {{ formatInteger(storage.state.saved.count) }} atividades
      <template v-if="storage.state.saved.firstDate">({{ formatDateBR(storage.state.saved.firstDate) }} a {{ formatDateBR(storage.state.saved.lastDate!) }})</template>.
      Exportou um arquivo novo do Garmin? <button class="btn" type="button" @click="imp.cancel()">Adicionar arquivo novo</button>
    </p>
    <div role="tablist" aria-label="Áreas do aplicativo" class="ws-tabs" @keydown="onKey">
      <button v-for="t in TABS" :id="`ws-${t.id}`" :key="t.id" type="button" role="tab" :aria-label="t.full" :aria-selected="tab === t.id" :aria-controls="`ws-panel-${t.id}`" :tabindex="tab === t.id ? 0 : -1" :class="{ on: tab === t.id }" @click="tab = t.id">{{ t.label }}</button>
    </div>
    <!-- v-show: a retrospectiva mantém ordem, cenas removidas e textos editados ao alternar de aba -->
    <div v-show="tab === 'retrospectiva'" id="ws-panel-retrospectiva" role="tabpanel" aria-labelledby="ws-retrospectiva"><StoryExperience /></div>
    <div v-show="tab === 'painel'" id="ws-panel-painel" role="tabpanel" aria-labelledby="ws-painel"><Dashboard /></div>
    <DataControls class="last-narrow" />
  </div>
</template>

<style scoped>
.ws-tabs { display: flex; gap: 8px; border-bottom: 1px solid var(--line); margin-bottom: 16px; padding-bottom: 12px; }
.invite { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin: 0 0 12px; }
.invite > p { margin: 0; flex: 1 1 260px; font-size: .9rem; }
.invite .msg { flex-basis: 100%; }
.invite-actions { display: flex; flex-wrap: wrap; gap: 8px; }
/* No celular a cena vem primeiro: avisos e convites descem para depois da retrospectiva. */
@media (max-width: 900px) {
  .ws { display: flex; flex-direction: column; }
  /* Espaço para a barra de ações fixa não cobrir o fim da página. */
  .ws.bar-pad { padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }
  .below-narrow { order: 5; }
  .last-narrow { order: 6; }
  .ws-tabs { margin-bottom: 4px; padding-bottom: 6px; border-bottom: 0; }
}
.ws-tabs button { font: inherit; font-weight: 700; padding: 10px 20px; min-height: 44px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); cursor: pointer; }
.ws-tabs button.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
</style>
