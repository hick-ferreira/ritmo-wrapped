<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Activity } from '~/domain/activities/types'
import { useImport } from '~/composables/useImport'
import { downloadBytes, sceneToPng } from '~/services/export/png'
import { pngName, zipName } from '~/services/export/files'
import { createZip } from '~/services/export/zip'
import type { Discovery } from '~/domain/discoveries'
import { watch } from 'vue'
import { useStory } from '~/composables/useStory'
import { renderScene } from '~/design/scenes'
import { FONT_FACE_CSS, loadFonts } from '~/design/fonts'
import { canvasMeasurer, type Measurer } from '~/design/text'
import { FORMATS, PALETTES, PALETTE_IDS } from '~/design/tokens'
import { MAX_SUBTITLE, MAX_TITLE } from '~/domain/story/plan'
import { formatDateBR } from '~/utils/dates'
import { formatInteger } from '~/utils/formatters'

const imp = useImport()
const story = useStory(() => imp.state.coverage
  ? { activities: imp.state.activities as Activity[], firstDate: imp.state.coverage.firstDate, lastDate: imp.state.coverage.lastDate, years: imp.state.coverage.years }
  : undefined)

const fontsReady = ref(false)
const fontsFailed = ref(false)
let measure: Measurer | undefined
onMounted(async () => {
  try { await loadFonts(); measure = canvasMeasurer(); fontsReady.value = true } catch { fontsFailed.value = true }
})

const fmt = computed(() => FORMATS[story.format])
const edit = computed(() => (story.current ? story.plan.edits[story.current.id] : undefined))

/** Única função que desenha uma cena: prévia e exportação passam por aqui (mesmo SVG). */
function sceneFor(d: Discovery) {
  const e = story.plan.edits[d.id]
  return renderScene(d, {
    format: story.format, palette: story.palette, signature: story.signature, measure, fontCss: FONT_FACE_CSS,
    title: e?.title, subtitle: e?.subtitle,
  })
}
const scene = computed(() => (story.current && fontsReady.value ? sceneFor(story.current) : undefined))

// ----- exportação -----
type Prepared = { name: string; title: string; bytes: Uint8Array }
const busy = ref(false)
const exportError = ref('')
const exportInfo = ref('')
const progress = ref(0)
const prepared = ref<Prepared[]>([])
const kb = (n: number) => `${Math.round(n / 1024)} KB`

// Qualquer mudança que altere o desenho invalida a sequência já preparada (evita baixar algo diferente da prévia).
watch(() => [story.format, story.palette, story.signature, story.plan, story.year, story.includeIndoor], () => {
  if (prepared.value.length) exportInfo.value = 'Você alterou a retrospectiva depois de preparar a sequência. Prepare de novo para baixar a versão atual.'
  prepared.value = []
}, { deep: true })

async function render(d: Discovery, position: number): Promise<Prepared> {
  const sc = sceneFor(d)
  if (sc.overflow) throw new Error(`O texto da cena “${d.title}” não cabe. Encurte o título ou a explicação antes de exportar.`)
  const bytes = await sceneToPng(sc)
  return { name: pngName({ year: story.year!, position, total: story.visible.length, sceneId: d.id, format: story.format }), title: d.title, bytes }
}
async function guarded(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; exportError.value = ''; exportInfo.value = ''; progress.value = 0
  try { await fn() } catch (e) { exportError.value = e instanceof Error ? e.message : 'Falha desconhecida na exportação.' } finally { busy.value = false }
}
const downloadCurrent = () => guarded(async () => {
  const d = story.current
  if (!d) return
  const p = await render(d, story.index + 1)
  downloadBytes(p.bytes, p.name, 'image/png')
  exportInfo.value = `Arquivo ${p.name} gerado (${fmt.value.width}×${fmt.value.height}, ${kb(p.bytes.length)}).`
})
// ----- compartilhar pela folha do sistema (Web Share): o usuário escolhe o aplicativo; nada é publicado automaticamente -----
const canShare = ref(false)
onMounted(() => {
  try {
    const probe = new File([new Uint8Array(1)], 'ritmo-wrapped.png', { type: 'image/png' })
    canShare.value = typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] })
  } catch { canShare.value = false }
})
const shareCurrent = () => guarded(async () => {
  const d = story.current
  if (!d) return
  const p = await render(d, story.index + 1)
  const file = new File([p.bytes as BlobPart], p.name, { type: 'image/png' })
  if (!navigator.canShare?.({ files: [file] })) throw new Error('Este navegador não aceita compartilhar essa imagem. Baixe o PNG e envie pelo aplicativo.')
  try {
    // Só o arquivo: alguns aplicativos descartam a imagem quando recebem texto junto.
    await navigator.share({ files: [file] })
    exportInfo.value = 'Compartilhamento aberto. A imagem só sai do seu aparelho se você escolher um aplicativo.'
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') { exportInfo.value = 'Compartilhamento cancelado.'; return }
    throw new Error('Não foi possível abrir o compartilhamento. Baixe o PNG e envie pelo aplicativo.')
  }
})
const prepare = () => guarded(async () => {
  const list: Prepared[] = []
  for (const [i, d] of story.visible.entries()) { list.push(await render(d, i + 1)); progress.value = i + 1 }
  prepared.value = list
  exportInfo.value = `${list.length} imagens prontas, na ordem da retrospectiva.`
})
const downloadOne = (p: Prepared) => downloadBytes(p.bytes, p.name, 'image/png')
const downloadZip = () => {
  if (!prepared.value.length) return
  try {
    downloadBytes(createZip(prepared.value.map((p) => ({ name: p.name, data: p.bytes }))), zipName(story.year!, story.format), 'application/zip')
  } catch (e) { exportError.value = e instanceof Error ? e.message : 'Não foi possível montar o ZIP.' }
}

const result = computed(() => story.result)
const empty = computed(() => !!result.value && result.value.sequence.length === 0)
const total = computed(() => story.visible.length)

// Moldura da prévia: proporção do formato e altura limitada à janela.
const frameStyle = computed(() => ({ aspectRatio: `${fmt.value.width} / ${fmt.value.height}`, width: `min(100%, calc(72vh * ${fmt.value.width / fmt.value.height}))` }))

const stage = ref<HTMLElement | null>(null)
const isFull = ref(false)
function onKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const k = e.key
  if (k === 'ArrowRight' || k === 'PageDown') story.next()
  else if (k === 'ArrowLeft' || k === 'PageUp') story.prev()
  else if (k === 'Home') story.go(0)
  else if (k === 'End') story.go(total.value - 1)
  else return
  e.preventDefault()
}
async function toggleFull() {
  if (!stage.value) return
  if (document.fullscreenElement) await document.exitFullscreen()
  else await stage.value.requestFullscreen?.()
}
onMounted(() => document.addEventListener('fullscreenchange', () => { isFull.value = !!document.fullscreenElement }))

function onFrameClick(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  if (e.clientX - r.left < r.width * 0.3) story.prev()
  else story.next()
}

const onInput = (field: 'title' | 'subtitle', e: Event) => {
  if (story.current) story.edit(story.current.id, field, (e.target as HTMLInputElement).value)
}
const resetTexts = () => { if (story.current) { story.edit(story.current.id, 'title', ''); story.edit(story.current.id, 'subtitle', '') } }
const onYear = (e: Event) => { story.year = Number((e.target as HTMLSelectElement).value) }
</script>

<template>
  <section aria-labelledby="titulo-retro" class="retro">
    <div class="head">
      <div>
        <h1 id="titulo-retro" class="h-retro">Sua retrospectiva</h1>
        <p class="lead" v-if="imp.state.coverage?.firstDate">
          {{ formatInteger(imp.state.activities.length) }} atividades importadas, de
          {{ formatDateBR(imp.state.coverage.firstDate) }} a {{ formatDateBR(imp.state.coverage.lastDate) }}.
          Veja abaixo, em “Seus dados e privacidade”, onde ficam e como apagar.
        </p>
      </div>
    </div>

    <div class="filters card" role="group" aria-label="Período e escopo">
      <label>Ano
        <select :value="story.year" @change="onYear">
          <option v-for="y in story.years" :key="y" :value="y">{{ y }}</option>
        </select>
      </label>
      <label class="check"><input v-model="story.includeIndoor" type="checkbox"> Incluir corridas em esteira</label>
      <p class="hint">Escopo: corrida (inclui corrida de trilha). Outras modalidades não entram nos totais.</p>
    </div>

    <template v-if="result">
      <p v-for="n in result.notes" :key="n" class="msg info" role="note">{{ n }}</p>

      <div v-if="empty" class="card" role="status">
        <h2>Sem dados suficientes para {{ story.year }}</h2>
        <p>Não encontrei corridas elegíveis neste ano com os filtros atuais. Experimente outro ano{{ story.includeIndoor ? '' : ' ou incluir as corridas em esteira' }}.</p>
      </div>

      <div v-else class="layout">
        <div class="viewer-col">
          <div ref="stage" class="stage" :class="{ full: isFull }">
            <div
              class="frame" :style="frameStyle" tabindex="0" role="group" aria-roledescription="retrospectiva"
              :aria-label="`Cena ${story.index + 1} de ${total}`" @keydown="onKey" @click="onFrameClick"
            >
              <p v-if="!fontsReady && !fontsFailed" class="loading" role="status">Carregando fontes locais…</p>
              <p v-else-if="fontsFailed" class="loading" role="alert">Não foi possível carregar as fontes locais.</p>
              <Transition name="scene" mode="out-in">
                <div v-if="scene" :key="story.current!.id + story.format + story.palette + story.signature + JSON.stringify(edit)" class="svg" v-html="scene.svg" />
              </Transition>
            </div>
          </div>
          <p v-if="scene?.overflow" class="msg warning" role="alert">O texto desta cena não cabe com o tamanho mínimo legível. Encurte o título ou a explicação.</p>

          <nav class="controls" aria-label="Navegação da retrospectiva">
            <button class="btn" type="button" :disabled="story.index === 0" @click="story.prev()">Anterior</button>
            <span class="count" role="status" aria-live="polite">Cena {{ story.index + 1 }} de {{ total }}</span>
            <button class="btn primary" type="button" :disabled="story.index >= total - 1" @click="story.next()">Próxima</button>
            <button class="btn" type="button" @click="toggleFull">{{ isFull ? 'Sair da tela cheia' : 'Tela cheia' }}</button>
          </nav>
          <ol class="dots" aria-label="Cenas">
            <li v-for="(d, i) in story.visible" :key="d.id">
              <button type="button" :aria-current="i === story.index ? 'step' : undefined" :aria-label="`Ir para a cena ${i + 1}: ${d.title}`" :class="{ on: i === story.index }" @click="story.go(i)" />
            </li>
          </ol>
          <p class="hint">Use as setas do teclado, toque na borda esquerda para voltar ou no restante da cena para avançar.</p>
        </div>

        <aside class="side">
          <div class="card">
            <h2>Aparência</h2>
            <label>Formato
              <select v-model="story.format"><option v-for="f in FORMATS" :key="f.id" :value="f.id">{{ f.label }}</option></select>
            </label>
            <label>Paleta
              <select v-model="story.palette"><option v-for="p in PALETTE_IDS" :key="p" :value="p">{{ PALETTES[p].name }}</option></select>
            </label>
            <label class="check"><input v-model="story.signature" type="checkbox"> Mostrar assinatura “Ritmo Wrapped”</label>
          </div>

          <div v-if="story.current" class="card">
            <h2>Textos desta cena</h2>
            <label>Título
              <input type="text" :maxlength="MAX_TITLE" :value="edit?.title ?? ''" :placeholder="story.current.title" @input="onInput('title', $event)">
            </label>
            <label>Explicação
              <textarea rows="3" :maxlength="MAX_SUBTITLE" :value="edit?.subtitle ?? ''" :placeholder="story.current.explanation" @input="onInput('subtitle', $event)" />
            </label>
            <p class="hint">Você edita só os textos. Números, gráficos e fontes dos dados não mudam.</p>
            <button class="btn" type="button" :disabled="!edit" @click="resetTexts">Restaurar textos originais</button>
          </div>

          <div class="card">
            <h2>Cenas</h2>
            <ol class="scenes">
              <li v-for="(d, i) in story.visible" :key="d.id" :class="{ cur: i === story.index }">
                <button type="button" class="name" @click="story.go(i)">{{ i + 1 }}. {{ d.title }}</button>
                <span class="row">
                  <button type="button" class="mini" :disabled="i === 0" :aria-label="`Mover “${d.title}” para cima`" @click="story.move(d.id, -1)">Subir</button>
                  <button type="button" class="mini" :disabled="i === total - 1" :aria-label="`Mover “${d.title}” para baixo`" @click="story.move(d.id, 1)">Descer</button>
                  <button type="button" class="mini" :disabled="total <= 1" :aria-label="`Remover “${d.title}”`" @click="story.remove(d.id)">Remover</button>
                </span>
              </li>
            </ol>
            <template v-if="story.removed.length">
              <h3>Fora da retrospectiva</h3>
              <p class="hint">Cenas que os seus dados sustentam, mas que não entraram (por escolha sua ou porque o motor mantém a retrospectiva enxuta). Adicione as que quiser.</p>
              <ul class="scenes">
                <li v-for="d in story.removed" :key="d.id">
                  <span class="name dim">{{ d.title }}<span v-if="story.extraReason.get(d.id)"> · não incluída automaticamente: {{ story.extraReason.get(d.id) }}</span></span>
                  <button type="button" class="mini" :aria-label="`Adicionar “${d.title}” à retrospectiva`" @click="story.restore(d.id)">Adicionar</button>
                </li>
              </ul>
            </template>
          </div>

          <div class="card">
            <h2>Exportar</h2>
            <p class="hint">Os arquivos são gerados neste navegador e baixados direto; nada é enviado. Eles têm {{ fmt.width }}×{{ fmt.height }} px, exatamente o que você vê na prévia.</p>
            <div class="actions">
              <button v-if="canShare" class="btn primary" type="button" :disabled="busy || !scene" @click="shareCurrent">Compartilhar (WhatsApp, Instagram…)</button>
              <button class="btn" :class="{ primary: !canShare }" type="button" :disabled="busy || !scene" @click="downloadCurrent">Baixar esta cena (PNG)</button>
              <button class="btn" type="button" :disabled="busy || !fontsReady" @click="prepare">{{ busy && progress ? `Preparando ${progress} de ${total}…` : 'Preparar sequência completa' }}</button>
            </div>
            <p v-if="canShare" class="hint">“Compartilhar” abre a lista de aplicativos do seu aparelho. Para o Stories do Instagram, prefira o formato Stories 1080×1920 e escolha o Instagram na lista.</p>
            <p v-else class="hint">Este navegador não abre o compartilhamento direto. Baixe o PNG e envie pelo WhatsApp ou, no Instagram, escolha a imagem da galeria para o Stories (formato 1080×1920).</p>
            <p v-if="exportError" class="msg blocking" role="alert">{{ exportError }}</p>
            <p v-else-if="exportInfo" class="hint" role="status">{{ exportInfo }}</p>
            <template v-if="prepared.length">
              <div class="actions"><button class="btn primary" type="button" @click="downloadZip">Baixar tudo em ZIP ({{ prepared.length }} imagens)</button></div>
              <ol class="scenes">
                <li v-for="p in prepared" :key="p.name">
                  <span class="name">{{ p.title }} <span class="dim">· {{ kb(p.bytes.length) }}</span></span>
                  <span class="row"><button type="button" class="mini" :aria-label="`Baixar ${p.name}`" @click="downloadOne(p)">Baixar PNG</button></span>
                </li>
              </ol>
            </template>
          </div>

          <details v-if="story.current" class="card">
            <summary>Origem e limitações desta cena</summary>
            <p><strong>Métrica:</strong> {{ story.current.evidence.metric }}</p>
            <p><strong>Atividades usadas:</strong> {{ story.current.evidence.activitiesUsed }} · <strong>excluídas:</strong> {{ story.current.evidence.activitiesExcluded }}</p>
            <p><strong>Colunas do CSV:</strong> {{ story.current.evidence.sourceColumns.join(', ') }}</p>
            <ul><li v-for="l in story.current.limitations" :key="l">{{ l }}</li></ul>
          </details>

          <details class="card">
            <summary>Por que algumas descobertas não aparecem ({{ result.discarded.length }})</summary>
            <ul class="why"><li v-for="x in result.discarded" :key="x.id + x.reason"><code>{{ x.id }}</code>: {{ x.reason }}</li></ul>
          </details>
        </aside>
      </div>
    </template>
  </section>
</template>

<style scoped>
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
.h-retro { font-size: clamp(1.8rem, 5vw, 2.6rem); }
.filters { display: flex; flex-wrap: wrap; gap: 16px 24px; align-items: end; }
label { display: grid; gap: 4px; font-size: .9rem; margin-bottom: 10px; }
label.check { display: flex; align-items: center; gap: 8px; }
select, input[type='text'], textarea { font: inherit; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); width: 100%; }
.hint { color: var(--muted); font-size: .85rem; }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; }
@media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
.stage { display: flex; justify-content: center; }
.stage.full { background: #000; align-items: center; height: 100vh; }
.frame { position: relative; background: #000; outline: 1px solid var(--line); cursor: pointer; max-height: 72vh; overflow: hidden; }
.stage.full .frame { max-height: 100vh; width: auto !important; height: 100vh; }
.frame:focus-visible { outline: 3px solid var(--accent); }
.svg { width: 100%; height: 100%; }
.svg :deep(svg) { display: block; width: 100%; height: auto; }
.loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); margin: 0; }
.controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center; margin-top: 14px; }
.count { min-width: 9ch; text-align: center; font-variant-numeric: tabular-nums; }
.dots { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; padding: 0; margin: 12px 0; }
.dots button { width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--muted); background: transparent; cursor: pointer; padding: 0; }
.dots button.on { background: var(--accent); border-color: var(--accent); }
.scenes { list-style: none; padding: 0; margin: 0 0 8px; display: grid; gap: 8px; }
.scenes li { display: grid; gap: 4px; border-bottom: 1px solid var(--line); padding-bottom: 8px; }
.scenes li.cur .name { color: var(--accent); }
.name { background: none; border: 0; color: var(--text); font: inherit; text-align: left; cursor: pointer; padding: 0; }
.name.dim { color: var(--muted); cursor: default; }
.row { display: flex; gap: 6px; flex-wrap: wrap; }
.mini { font: inherit; font-size: .8rem; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); cursor: pointer; }
.mini:disabled { opacity: .4; cursor: not-allowed; }
.why { padding-left: 18px; font-size: .85rem; }
summary { cursor: pointer; font-weight: 700; }
.scene-enter-active, .scene-leave-active { transition: opacity .22s ease, transform .22s ease; }
.scene-enter-from { opacity: 0; transform: translateY(6px); }
.scene-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .scene-enter-active, .scene-leave-active { transition: none; } .scene-enter-from { transform: none; } }
</style>
