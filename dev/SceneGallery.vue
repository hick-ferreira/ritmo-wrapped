<script setup lang="ts">
/**
 * Galeria de QA visual (somente desenvolvimento, aberta com ?qa=1).
 * Usa EXCLUSIVAMENTE dados sintéticos de dev/qaFixtures.ts e os rotula como DEMONSTRAÇÃO.
 * Nunca recebe nem exibe os dados importados pelo usuário.
 */
import { computed, onMounted, ref } from 'vue'
import { evaluateAll } from '~/domain/discoveries'
import { qaDatasets, QA_LONG_TITLE } from '~/dev/qaFixtures'
import { renderScene } from '~/design/scenes'
import { TONE_IDS, type ToneId } from '~/design/tokens'
import { FONT_FACE_CSS, loadFonts } from '~/design/fonts'
import { canvasMeasurer, type Measurer } from '~/design/text'
import { FORMATS, PALETTES, PALETTE_IDS, type FormatId, type PaletteId } from '~/design/tokens'

const datasets = qaDatasets()
const datasetId = ref(datasets[0]!.id)
const format = ref<FormatId>('story')
const palette = ref<PaletteId>('noite-lima')
const longText = ref(false)
const tone = ref<'off' | 'auto' | ToneId>('off')
const showSafe = ref(true)
const ready = ref(false)
let measure: Measurer | undefined

onMounted(async () => {
  await loadFonts()
  measure = canvasMeasurer()
  ready.value = true
})

const dataset = computed(() => datasets.find((d) => d.id === datasetId.value)!)
const discoveries = computed(() => evaluateAll({ activities: dataset.value.activities, year: dataset.value.year, range: dataset.value.range, scope: dataset.value.scope }))

const scenes = computed(() => {
  if (!ready.value) return []
  return discoveries.value.map((d) => ({
    d,
    scene: renderScene(d, {
      format: format.value, palette: palette.value, tone: tone.value, measure, fontCss: FONT_FACE_CSS,
      ...(longText.value && (d.id === 'opening' || d.id === 'closing') ? { title: QA_LONG_TITLE } : {}),
    }),
  }))
})

const fmt = computed(() => FORMATS[format.value])
const thumbW = computed(() => (format.value === 'story' ? 270 : 360))
const scale = computed(() => thumbW.value / fmt.value.width)
const safeStyle = computed(() => {
  const s = fmt.value.safe
  return {
    top: `${s.top * scale.value}px`, bottom: `${s.bottom * scale.value}px`,
    left: `${s.left * scale.value}px`, right: `${s.right * scale.value}px`,
  }
})
</script>

<template>
  <section class="gallery" aria-labelledby="gal-title">
    <p class="demo-banner" role="note"><strong>DEMONSTRAÇÃO</strong> — dados sintéticos de QA visual. Não são atividades suas e nunca se misturam à sua importação.</p>
    <h1 id="gal-title">Galeria de QA visual</h1>
    <div class="controls">
      <label>Conjunto de dados
        <select v-model="datasetId"><option v-for="d in datasets" :key="d.id" :value="d.id">{{ d.label }}</option></select>
      </label>
      <label>Formato
        <select v-model="format"><option v-for="f in FORMATS" :key="f.id" :value="f.id">{{ f.label }}</option></select>
      </label>
      <label>Paleta
        <select v-model="palette"><option v-for="p in PALETTE_IDS" :key="p" :value="p">{{ PALETTES[p].name }}</option></select>
      </label>
      <label>Bloco de cor
        <select v-model="tone"><option value="off">Desligado (fundo da paleta)</option><option value="auto">Automático por cena</option><option v-for="t in TONE_IDS" :key="t" :value="t">{{ t }}</option></select>
      </label>
      <label class="check"><input v-model="longText" type="checkbox"> Texto longo na abertura e no encerramento</label>
      <label class="check"><input v-model="showSafe" type="checkbox"> Mostrar margens de segurança</label>
    </div>
    <p v-if="!ready" role="status">Carregando fontes locais…</p>
    <p v-else-if="!scenes.length" role="status">Este conjunto não gerou nenhuma descoberta.</p>
    <ol v-else class="grid">
      <li v-for="s in scenes" :key="s.d.id">
        <div class="thumb" :style="{ width: thumbW + 'px', height: fmt.height * scale + 'px' }">
          <div class="svg" :style="{ transform: `scale(${scale})`, width: fmt.width + 'px', height: fmt.height + 'px' }" v-html="s.scene.svg" />
          <div v-if="showSafe" class="safe" :style="safeStyle" aria-hidden="true" />
        </div>
        <p class="cap"><code>{{ s.d.id }}</code> · pontuação {{ s.d.score }}<span v-if="s.scene.overflow" class="bad"> · TEXTO NÃO CABE</span></p>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.gallery { padding: 24px; max-width: 1400px; margin: 0 auto; }
.demo-banner { background: #FFD43B; color: #111; padding: 10px 14px; margin: 0 0 16px; font-size: 16px; }
.controls { display: flex; flex-wrap: wrap; gap: 16px; margin: 16px 0 24px; align-items: end; }
.controls label { display: grid; gap: 4px; font-size: 14px; }
.controls .check { display: flex; align-items: center; gap: 8px; }
select { font-size: 16px; padding: 6px; }
.grid { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 24px; }
.thumb { position: relative; overflow: hidden; outline: 1px solid #555; }
.svg { transform-origin: top left; }
.safe { position: absolute; border: 1px dashed #ff3b6b; pointer-events: none; }
.cap { font-size: 13px; margin: 6px 0 0; }
.bad { color: #ff5c5c; font-weight: 700; }
</style>
