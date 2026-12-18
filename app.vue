<template>
  <div class="shell">
    <a class="skip" href="#conteudo">Ir para o conteúdo</a>
    <header class="top">
      <span class="brand">Ritmo <b>Wrapped</b></span>
      <span class="privacy-pill"><span class="pill-long">Seus dados ficam neste navegador</span><span class="pill-short">Dados só neste navegador</span></span>
    </header>
    <main id="conteudo" tabindex="-1">
      <component :is="DevGallery" v-if="showGallery && DevGallery" />
      <Workspace v-else-if="imp.state.status === 'confirmed'" />
      <ImportPanel v-else />
    </main>
  </div>
</template>

<script setup lang="ts">
// Galeria de QA visual: só em desenvolvimento e só com ?qa=1; nunca aparece na versão publicada.
const imp = useImport()
// `import.meta.dev` é substituído por `false` no build: o import abaixo e o código de QA (com dados sintéticos) não entram no pacote publicado.
const DevGallery = import.meta.dev ? defineAsyncComponent(() => import('~/dev/SceneGallery.vue')) : undefined
const showGallery = import.meta.dev && typeof location !== 'undefined' && new URLSearchParams(location.search).has('qa')

const storage = useStorage()
onMounted(() => { if (!showGallery) storage.init() }) // a galeria de QA nunca lê dados reais

useHead({
  htmlAttrs: { lang: 'pt-BR' },
  title: 'Ritmo Wrapped — a retrospectiva do seu ano',
  meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' }, { name: 'description', content: 'Importe o CSV do Garmin Connect e veja seu ano de atividades. Tudo é processado no seu navegador.' }],
})
</script>
