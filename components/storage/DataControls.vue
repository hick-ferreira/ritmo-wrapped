<script setup lang="ts">
import { computed } from 'vue'
import type { Activity } from '~/domain/activities/types'
import { useImport } from '~/composables/useImport'
import { useStorage } from '~/composables/useStorage'
import { formatInteger } from '~/utils/formatters'
import { formatDateBR } from '~/utils/dates'

const imp = useImport()
const storage = useStorage()
const remembered = computed(() => storage.state.saved !== null)

async function toggle(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  if (on) await storage.remember(imp.state.activities as Activity[])
  else await storage.forget()
}

async function eraseAll() {
  const msg = remembered.value
    ? 'Apagar TODOS os seus dados, da memória desta aba e do armazenamento deste navegador? Você precisará importar o CSV novamente. Esta ação não pode ser desfeita.'
    : 'Apagar todos os dados importados desta sessão? Você precisará importar o CSV novamente. Esta ação não pode ser desfeita.'
  if (window.confirm(msg)) await storage.eraseAll()
}
</script>

<template>
  <section class="card data-controls" aria-labelledby="titulo-dados">
    <h2 id="titulo-dados">Seus dados e privacidade</h2>
    <p>
      O arquivo foi lido aqui, no seu navegador. <strong>Nada foi enviado a servidores</strong> e o Ritmo Wrapped não usa login nem cadastro.
      <template v-if="remembered">Você optou por guardar os dados neste navegador; eles continuam aqui depois de fechar a página, até você desmarcar ou apagar.</template>
      <template v-else>Por padrão, os dados ficam só na memória desta aba: ao fechar ou recarregar, eles somem.</template>
    </p>

    <template v-if="storage.state.supported">
      <label class="remember">
        <input type="checkbox" :checked="remembered" :disabled="storage.state.busy" @change="toggle">
        <span><strong>Lembrar neste navegador</strong> (opcional)</span>
      </label>
      <p class="hint">
        Se você marcar, guardamos neste navegador (IndexedDB, nada sai do aparelho) apenas: data e hora, modalidade, distância, tempos, ritmo médio e ganho de elevação de cada atividade.
        <strong>Não guardamos</strong> título, frequência cardíaca, cadência, calorias nem o arquivo CSV. Desmarcar ou “Apagar meus dados” remove tudo.
      </p>
      <p v-if="storage.state.saved" class="msg info" role="status">
        Guardado neste navegador: {{ formatInteger(storage.state.saved.count) }} atividades
        <template v-if="storage.state.saved.firstDate">({{ formatDateBR(storage.state.saved.firstDate) }} a {{ formatDateBR(storage.state.saved.lastDate!) }})</template>,
        salvas em {{ formatDateBR(storage.state.saved.savedAt.slice(0, 10) + 'T00:00:00') }}.
      </p>
    </template>
    <p v-else class="hint">Este navegador não oferece armazenamento local; os dados ficam só na memória desta aba.</p>

    <p v-if="storage.state.error" class="msg blocking" role="alert">{{ storage.state.error }}</p>
    <p v-else-if="storage.state.notice" class="msg info" role="status">{{ storage.state.notice }}</p>

    <div class="actions">
      <button v-if="remembered" class="btn" type="button" :disabled="storage.state.busy" @click="imp.cancel()">Adicionar arquivo novo</button>
      <button class="btn" type="button" :disabled="storage.state.busy" @click="eraseAll">Apagar meus dados</button>
    </div>
  </section>
</template>

<style scoped>
.remember { display: flex; gap: 10px; align-items: center; margin: 10px 0 4px; cursor: pointer; }
.remember input { width: 22px; height: 22px; }
</style>
