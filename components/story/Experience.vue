<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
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
import { PHOTO_ZOOM, type ScenePhoto } from '~/design/scenes/photo'
import { preparePhoto } from '~/services/photo/prepare'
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
function sceneFor(d: Discovery, motion = false) {
  const e = story.plan.edits[d.id]
  return renderScene(d, {
    format: story.format, palette: story.palette, signature: story.signature, tone: story.tone, measure, fontCss: FONT_FACE_CSS,
    title: e?.title, subtitle: e?.subtitle, photo: story.photos[d.id], motion,
  })
}
// A prévia é animada; a exportação (`render`) chama `sceneFor` sem movimento e sempre sai com o quadro final.
const scene = computed(() => (story.current && fontsReady.value ? sceneFor(story.current, true) : undefined))

// ----- movimento na prévia: contagem dos números e reprodução automática -----
const SCENE_MS = 6500
const reduced = ref(false)
const playing = ref(false)
let countToken = 0
function runCounts() {
  const token = ++countToken
  if (reduced.value) return
  const els = [...document.querySelectorAll<SVGTextElement>('.frame .svg [data-count]')]
  for (const el of els) {
    const original = el.textContent ?? ''
    const ok = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(original) || /^\d+,\d+$/.test(original) || /^\d{1,3}$/.test(original)
    if (!ok) continue
    const decimals = original.includes(',') ? original.split(',')[1]!.length : 0
    const target = Number(original.replace(/\./g, '').replace(',', '.'))
    const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    const t0 = performance.now(), dur = 1000
    const tick = (now: number) => {
      if (token !== countToken || !el.isConnected) return
      const p = Math.min(1, (now - t0) / dur)
      el.textContent = p >= 1 ? original : fmt(target * (1 - Math.pow(1 - p, 3)))
      if (p < 1) requestAnimationFrame(tick)
    }
    el.textContent = fmt(0)
    requestAnimationFrame(tick)
  }
}
let playTimer: ReturnType<typeof setTimeout> | undefined
function schedulePlay() {
  clearTimeout(playTimer)
  if (!playing.value) return
  playTimer = setTimeout(() => {
    if (document.hidden || busy.value || sheetOpen.value) { schedulePlay(); return }
    if (story.index >= total.value - 1) { playing.value = false; return }
    story.next()
  }, SCENE_MS)
}
const togglePlay = () => {
  if (!playing.value && story.index >= total.value - 1) story.go(0)
  playing.value = !playing.value
}
watch([playing, () => story.index], schedulePlay)
onMounted(() => {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
  reduced.value = mq.matches
  mq.addEventListener?.('change', (e) => { reduced.value = e.matches })
})
onBeforeUnmount(() => { clearTimeout(playTimer); countToken++ })

// ----- exportação -----
type Prepared = { name: string; title: string; bytes: Uint8Array }
const busy = ref(false)
const exportError = ref('')
const exportInfo = ref('')
const progress = ref(0)
const prepared = ref<Prepared[]>([])
const kb = (n: number) => `${Math.round(n / 1024)} KB`

// Qualquer mudança que altere o desenho invalida a sequência já preparada (evita baixar algo diferente da prévia).
watch(() => [story.format, story.palette, story.signature, story.tone, story.plan, story.year, story.includeIndoor, story.photos], () => {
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
// A altura máxima vem de `--scene-h` (CSS): 72% da janela no computador; no celular, a janela inteira menos o cabeçalho e a barra de ações.
const frameStyle = computed(() => ({ aspectRatio: `${fmt.value.width} / ${fmt.value.height}`, width: `min(100%, calc(var(--scene-h) * ${fmt.value.width / fmt.value.height}))` }))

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

// Deslizar para os lados troca de cena (celular). Um deslize não conta também como toque na borda.
let touch0: { x: number; y: number } | null = null
let swiped = false
function onTouchStart(e: TouchEvent) { const t = e.touches[0]; touch0 = t ? { x: t.clientX, y: t.clientY } : null; swiped = false }
function onTouchEnd(e: TouchEvent) {
  const t = e.changedTouches[0]
  if (!touch0 || !t) return
  const dx = t.clientX - touch0.x, dy = t.clientY - touch0.y
  touch0 = null
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    swiped = true; setTimeout(() => { swiped = false }, 500)
    if (dx < 0) story.next(); else story.prev()
  }
}

// Personalização no celular: um painel que sobe de baixo (docs/USABILIDADE.md, UX1). Fechado por padrão.
// É um diálogo de verdade: foco preso dentro dele, Esc e toque fora fecham, a página de trás fica inerte e parada.
const toolsOpen = ref(false)
const isNarrow = ref(false)
const sheetOpen = computed(() => toolsOpen.value && isNarrow.value)
let narrowQuery: MediaQueryList | undefined
function syncNarrow() {
  isNarrow.value = !!narrowQuery?.matches
  if (!isNarrow.value && toolsOpen.value) toolsOpen.value = false // ao alargar a janela, as ferramentas voltam à coluna lateral
}
onMounted(() => { narrowQuery = matchMedia('(max-width: 900px)'); syncNarrow(); narrowQuery.addEventListener('change', syncNarrow) })
onBeforeUnmount(() => { narrowQuery?.removeEventListener('change', syncNarrow); document.body.style.overflow = '' })
watch(sheetOpen, (open) => { document.body.style.overflow = open ? 'hidden' : '' })
async function toggleTools() {
  toolsOpen.value = !toolsOpen.value
  await nextTick()
  if (toolsOpen.value) {
    const sheet = document.getElementById('ferramentas')
    if (sheet) sheet.scrollTop = 0
    ;(document.getElementById('ferramentas-titulo') as HTMLElement | null)?.focus({ preventScroll: true })
  } else {
    document.getElementById('barra-personalizar')?.focus()
  }
}
const closeTools = () => { if (toolsOpen.value) toggleTools() }

// Aviso da barra: confirmações somem sozinhas (não ficam cobrindo a cena); erros ficam até a próxima ação.
const toastShown = ref(false)
let toastTimer: ReturnType<typeof setTimeout> | undefined
watch([exportInfo, exportError], () => {
  clearTimeout(toastTimer)
  toastShown.value = !!(exportInfo.value || exportError.value)
  if (toastShown.value && !exportError.value) toastTimer = setTimeout(() => { toastShown.value = false }, 5000)
})
// O aviso fala da cena que acabou de ser gerada: ao trocar de cena, some.
watch(() => story.index, () => { toastShown.value = false })
onBeforeUnmount(() => clearTimeout(toastTimer))
let lastTabBackwards = false
/**
 * Rede de segurança do foco preso: no Safari o Tab pula botões, então o primeiro item "focável" do painel (Fechar) pode não
 * ser o primeiro que o navegador realmente alcança, e Shift+Tab escaparia. Se o foco sair do painel aberto, ele volta.
 */
function keepFocusInside(e: FocusEvent) {
  if (!sheetOpen.value) return
  const sheet = document.getElementById('ferramentas')
  if (!sheet || (e.target instanceof Node && sheet.contains(e.target))) return
  const items = [...sheet.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]')].filter((el) => el.getClientRects().length)
  const target = lastTabBackwards ? items.at(-1) : items[0]
  ;(target ?? sheet).focus()
}
onMounted(() => document.addEventListener('focusin', keepFocusInside))
onBeforeUnmount(() => document.removeEventListener('focusin', keepFocusInside))
/** Tab e Shift+Tab circulam dentro do painel enquanto ele está aberto. */
function trapTab(e: KeyboardEvent) {
  if (!sheetOpen.value) return
  const sheet = document.getElementById('ferramentas')
  if (!sheet) return
  const items = [...sheet.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]')].filter((el) => el.getClientRects().length > 0)
  if (!items.length) return
  const first = items[0]!, last = items[items.length - 1]!
  lastTabBackwards = e.shiftKey
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === document.getElementById('ferramentas-titulo') || !sheet.contains(active))) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && (active === last || !sheet.contains(active))) { e.preventDefault(); first.focus() }
}

function onFrameClick(e: MouseEvent) {
  if (swiped) { swiped = false; return }
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  if (e.clientX - r.left < r.width * 0.3) story.prev()
  else story.next()
}

const onInput = (field: 'title' | 'subtitle', e: Event) => {
  if (story.current) story.edit(story.current.id, field, (e.target as HTMLInputElement).value)
}
const resetTexts = () => { if (story.current) { story.edit(story.current.id, 'title', ''); story.edit(story.current.id, 'subtitle', '') } }
// ----- foto (só em memória; o arquivo original nunca sai do navegador) -----
const photoError = ref('')
const canPhoto = computed(() => !!story.current)
const photo = computed(() => (story.current ? story.photos[story.current.id] : undefined))
const photoMissing = computed(() => !!photo.value && !!scene.value && !scene.value.photoShown)
async function onPhotoFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !story.current) return
  photoError.value = ''
  try {
    const p = await preparePhoto(file)
    story.setPhoto(story.current.id, { ...p, zoom: 1, x: 0.5, y: 0.5 })
  } catch (err) { photoError.value = err instanceof Error ? err.message : 'Não consegui usar essa foto.' }
}
const onPhotoAdjust = (field: 'zoom' | 'x' | 'y', e: Event) => {
  if (!story.current || !photo.value) return
  story.setPhoto(story.current.id, { ...photo.value, [field]: Number((e.target as HTMLInputElement).value) } as ScenePhoto)
}
const removePhoto = () => { if (story.current) { story.clearPhoto(story.current.id); photoError.value = '' } }
const onYear = (e: Event) => { story.year = Number((e.target as HTMLSelectElement).value) }
</script>

<template>
  <section aria-labelledby="titulo-retro" class="retro">
    <div class="head">
      <div>
        <h1 id="titulo-retro" class="h-retro">Sua retrospectiva</h1>
        <p class="lead only-wide" v-if="imp.state.coverage?.firstDate">
          {{ formatInteger(imp.state.activities.length) }} atividades importadas, de
          {{ formatDateBR(imp.state.coverage.firstDate) }} a {{ formatDateBR(imp.state.coverage.lastDate) }}.
          Veja abaixo, em “Seus dados e privacidade”, onde ficam e como apagar.
        </p>
      </div>
    </div>

    <div v-if="!result || empty" class="filters card" role="group" aria-label="Período e escopo">
      <label>Ano
        <select :value="story.year" @change="onYear">
          <option v-for="y in story.years" :key="y" :value="y">{{ y }}</option>
        </select>
      </label>
      <label class="check"><input v-model="story.includeIndoor" type="checkbox"> Incluir corridas em esteira</label>
      <p class="hint">Escopo: corrida (inclui corrida de trilha). Outras modalidades não entram nos totais.</p>
    </div>

    <template v-if="result">
      <p v-for="n in result.notes" :key="n" class="msg info retro-note" role="note">{{ n }}</p>

      <div v-if="empty" class="card" role="status">
        <h2>Sem dados suficientes para {{ story.year }}</h2>
        <p>Não encontrei corridas elegíveis neste ano com os filtros atuais. Experimente outro ano{{ story.includeIndoor ? '' : ' ou incluir as corridas em esteira' }}.</p>
      </div>

      <div v-else class="layout">
        <div class="viewer-col" :inert="sheetOpen || undefined">
          <div ref="stage" class="stage" :class="{ full: isFull }">
            <div
              class="frame" :style="frameStyle" tabindex="0" role="group" aria-roledescription="retrospectiva"
              :aria-label="`Cena ${story.index + 1} de ${total}`" @keydown="onKey" @click="onFrameClick" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd"
            >
              <p v-if="!fontsReady && !fontsFailed" class="loading" role="status">Carregando fontes locais…</p>
              <p v-else-if="fontsFailed" class="loading" role="alert">Não foi possível carregar as fontes locais.</p>
              <Transition name="scene" mode="out-in" appear @after-enter="runCounts">
                <div v-if="scene" :key="story.current!.id + story.format + story.palette + story.signature + story.tone + JSON.stringify(edit)" class="svg" v-html="scene.svg" />
              </Transition>
            </div>
          </div>
          <p v-if="scene?.overflow" class="msg warning" role="alert">O texto desta cena não cabe com o tamanho mínimo legível. Encurte o título ou a explicação.</p>

          <nav class="controls" aria-label="Navegação da retrospectiva">
            <button class="btn only-wide" type="button" :disabled="story.index === 0" @click="story.prev()">Anterior</button>
            <span class="count" role="status" aria-live="polite">Cena {{ story.index + 1 }} de {{ total }}</span>
            <button class="btn primary only-wide" type="button" :disabled="story.index >= total - 1" @click="story.next()">Próxima</button>
            <button class="btn only-wide" type="button" @click="toggleFull">{{ isFull ? 'Sair da tela cheia' : 'Tela cheia' }}</button>
          </nav>
          <div class="dots-row">
            <button class="play" type="button" :aria-pressed="playing" :aria-label="playing ? 'Pausar' : 'Reproduzir'" :title="playing ? 'Pausar' : 'Reproduzir'" @click="togglePlay">
              <svg v-if="!playing" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
              <svg v-else viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>
            </button>
          <ol class="dots" :class="{ playing }" :style="{ '--dur': SCENE_MS + 'ms' }" aria-label="Cenas">
            <li v-for="(d, i) in story.visible" :key="d.id">
              <button type="button" :aria-current="i === story.index ? 'step' : undefined" :aria-label="`Ir para a cena ${i + 1}: ${d.title}`" :class="{ on: i === story.index }" @click="story.go(i)" />
            </li>
          </ol>
          </div>
          <p class="hint only-wide hint-kbd">Use as setas do teclado, toque na borda esquerda para voltar ou no restante da cena para avançar.</p>
          <p class="hint only-wide hint-touch">Deslize para os lados ou toque na borda esquerda para voltar e no restante da cena para avançar.</p>
        </div>

        <div v-if="sheetOpen" class="scrim" aria-hidden="true" @click="closeTools" />
        <aside
          id="ferramentas" class="side" :class="{ open: toolsOpen }" aria-labelledby="ferramentas-titulo"
          :role="sheetOpen ? 'dialog' : undefined" :aria-modal="sheetOpen ? 'true' : undefined"
          @keydown.esc="closeTools" @keydown.tab="trapTab"
        >
          <div class="tools-head">
            <h2 id="ferramentas-titulo" tabindex="-1">Personalizar</h2>
            <button class="btn" type="button" @click="closeTools">Fechar</button>
          </div>
          <p class="hint tools-hint">Deslize para os lados ou toque nas bordas da cena para trocar de cena. {{ imp.state.coverage?.firstDate ? `${formatInteger(imp.state.activities.length)} atividades importadas, de ${formatDateBR(imp.state.coverage.firstDate)} a ${formatDateBR(imp.state.coverage.lastDate)}.` : '' }}</p>
          <div class="filters card" role="group" aria-label="Período e escopo">
      <label>Ano
        <select :value="story.year" @change="onYear">
          <option v-for="y in story.years" :key="y" :value="y">{{ y }}</option>
        </select>
      </label>
      <label class="check"><input v-model="story.includeIndoor" type="checkbox"> Incluir corridas em esteira</label>
      <p class="hint">Escopo: corrida (inclui corrida de trilha). Outras modalidades não entram nos totais.</p>
    </div>
          <div class="card">
            <h2>Aparência</h2>
            <button class="btn tools-full" type="button" @click="toggleFull">{{ isFull ? 'Sair da tela cheia' : 'Ver em tela cheia' }}</button>
            <label>Formato
              <select v-model="story.format"><option v-for="f in FORMATS" :key="f.id" :value="f.id">{{ f.label }}</option></select>
            </label>
            <label>Paleta
              <select v-model="story.palette"><option v-for="p in PALETTE_IDS" :key="p" :value="p">{{ PALETTES[p].name }}</option></select>
            </label>
            <label>Blocos de cor
              <select v-model="story.tone"><option value="auto">Automático: uma cor por cena</option><option value="off">Sempre o fundo da paleta</option></select>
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

          <div v-if="canPhoto" class="card">
            <h2>Foto desta cena</h2>
            <label class="btn" for="foto-cena">{{ photo ? 'Trocar foto' : 'Escolher foto' }}</label>
            <input id="foto-cena" class="file-hidden" type="file" accept="image/*" @change="onPhotoFile">
            <template v-if="photo">
              <label>Aproximar
                <input type="range" class="range" :min="PHOTO_ZOOM.min" :max="PHOTO_ZOOM.max" step="0.05" :value="photo.zoom" @input="onPhotoAdjust('zoom', $event)">
              </label>
              <label>Posição na horizontal
                <input type="range" class="range" min="0" max="1" step="0.01" :value="photo.x" @input="onPhotoAdjust('x', $event)">
              </label>
              <label>Posição na vertical
                <input type="range" class="range" min="0" max="1" step="0.01" :value="photo.y" @input="onPhotoAdjust('y', $event)">
              </label>
              <button class="btn" type="button" @click="removePhoto">Remover foto</button>
            </template>
            <p v-if="photoMissing" class="msg info" role="status">Esta cena não tem espaço para a foto neste formato sem apertar demais os textos. Tente o formato Stories.</p>
            <p v-if="photoError" class="msg error" role="alert">{{ photoError }}</p>
            <p class="hint">A foto é reduzida e regravada aqui no seu navegador (a localização do arquivo original não vai junto) e fica só nesta página: não é enviada nem salva. Ao fechar ou recarregar, ela some.</p>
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
              <button v-if="canShare" class="btn primary only-wide" type="button" :disabled="busy || !scene" @click="shareCurrent">Compartilhar (WhatsApp, Instagram…)</button>
              <button class="btn only-wide" :class="{ primary: !canShare }" type="button" :disabled="busy || !scene" @click="downloadCurrent">Baixar esta cena (PNG)</button>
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

        <!-- Celular: ação principal sempre à mão, na zona do polegar (docs/USABILIDADE.md, U2) -->
        <div class="actionbar" role="region" aria-label="Ações da cena" :inert="sheetOpen || undefined">
          <!-- Com o painel aberto, as mensagens aparecem dentro dele (a barra fica atrás); sem duplicar o alerta. -->
          <p v-if="exportError && toastShown && !toolsOpen" class="toast err" role="alert">{{ exportError }}</p>
          <p v-else-if="exportInfo && toastShown && !toolsOpen" class="toast" role="status">{{ exportInfo }}</p>
          <div class="bar-row">
            <button v-if="canShare" class="btn primary" type="button" :disabled="busy || !scene" @click="shareCurrent">Compartilhar</button>
            <button class="btn" :class="{ primary: !canShare }" type="button" :disabled="busy || !scene" @click="downloadCurrent">{{ busy ? 'Gerando…' : 'Baixar PNG' }}</button>
            <button id="barra-personalizar" class="btn" type="button" aria-controls="ferramentas" :aria-expanded="toolsOpen" @click="toggleTools">Personalizar</button>
          </div>
        </div>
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
.file-hidden { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.file-hidden:focus-visible + * , label.btn:has(+ .file-hidden:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; }
.range { width: 100%; min-height: 44px; }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; }
.stage { display: flex; justify-content: center; }
.stage.full { background: #000; align-items: center; height: 100vh; }
.retro { --scene-h: 72vh; }
.frame { position: relative; background: #000; outline: 1px solid var(--line); cursor: pointer; max-height: var(--scene-h); overflow: hidden; touch-action: pan-y; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.hint-touch { display: none; }
@media (pointer: coarse) { .hint-kbd { display: none !important; } .hint-touch { display: block !important; } }
.stage.full .frame { max-height: 100vh; width: auto !important; height: 100vh; }
.frame:focus-visible { outline: 3px solid var(--accent); }
.svg { width: 100%; height: 100%; }
.svg :deep(svg) { display: block; width: 100%; height: auto; }
.loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); margin: 0; }
.controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center; margin-top: 14px; }
.count { min-width: 9ch; text-align: center; font-variant-numeric: tabular-nums; }
.dots-row { display: flex; align-items: center; gap: 8px; margin: 6px 0 4px; }
.play { flex: 0 0 44px; width: 44px; height: 44px; display: grid; place-items: center; padding: 0; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--text); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.play[aria-pressed='true'] { background: var(--accent); color: #0b0f0c; border-color: var(--accent); }
.play:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.dots { flex: 1 1 auto; min-width: 0; list-style: none; display: flex; gap: 4px; padding: 0; margin: 0; }
.dots li { flex: 1 1 0; min-width: 0; max-width: 64px; }
/* Progresso em segmentos, como em histórias: a barra tem 4 px, mas a área de toque tem 44 px. */
.dots button { display: block; position: relative; width: 100%; height: 44px; padding: 0; border: 0; background: transparent; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.dots button::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: #5b6a5f; }
.dots button.on::before { background: var(--accent); }
.dots.playing button.on::before { background: #5b6a5f; }
.dots.playing button.on::after { content: ''; position: absolute; left: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: var(--accent); animation: dot-fill var(--dur) linear both; }
@keyframes dot-fill { from { width: 0; } to { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .dots.playing button.on::after { animation: none; width: 100%; } }
.dots button:focus-visible { outline-offset: -2px; }
label.check { min-height: 44px; }
label.check input { width: 22px; height: 22px; }
.tools-head, .tools-hint, .tools-full, .actionbar, .scrim { display: none; }
.stage.full .frame { touch-action: none; }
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
/* Celular e tablet estreito: vem por último para vencer as regras base (docs/USABILIDADE.md). */
@media (max-width: 900px) {
  .layout { grid-template-columns: 1fr; gap: 0; order: 2; }
  .retro-note { order: 3; }
  .retro { display: flex; flex-direction: column; --scene-h: max(300px, calc(100vh - 232px - env(safe-area-inset-bottom, 0px))); }
  @supports (height: 100dvh) { .retro { --scene-h: max(300px, calc(100dvh - 232px - env(safe-area-inset-bottom, 0px))); } }
  .head { display: block; }
  .h-retro { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); margin: -1px; white-space: nowrap; }
  .viewer-col { display: flex; flex-direction: column; }
  .dots { order: -1; justify-content: center; }
  .stage { order: 0; }
  /* O contador "Cena 1 de N" continua para leitores de tela, só sai da vista. */
  .controls { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); margin: -1px; }
  .side { display: none; }
  /* Painel que sobe de baixo: o fundo escurecido só existe para mostrar que a página de trás está parada. */
  .scrim { display: block; position: fixed; inset: 0; z-index: 30; background: rgba(0, 0, 0, .65); }
  .side.open {
    display: block; position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; margin: 0;
    max-height: 88vh; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
    background: var(--bg); border-top: 1px solid var(--line); border-radius: 18px 18px 0 0;
    padding: 0 14px calc(20px + env(safe-area-inset-bottom, 0px));
  }
  @supports (height: 100dvh) { .side.open { max-height: 88dvh; } }
  .tools-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; position: sticky; top: 0; z-index: 2; background: var(--bg); padding: 12px 0 10px; }
  .tools-head h2 { margin: 0; }
  .tools-head h2:focus { outline: none; }
  .tools-head h2:focus-visible { outline: 3px solid var(--accent); outline-offset: 4px; }
  .tools-hint, .tools-full { display: block; }
  /* Alvos de toque de 44 px também dentro do painel */
  .mini { min-height: 44px; padding: 8px 16px; }
  .name { min-height: 44px; display: block; width: 100%; padding: 10px 0; }
  .name.dim { min-height: 0; padding: 0; }
  summary { display: list-item; min-height: 44px; padding: 10px 0; }
  .tools-full { margin-bottom: 12px; }
  .actionbar { display: block; position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; background: var(--panel); border-top: 1px solid var(--line); padding: 8px 14px calc(8px + env(safe-area-inset-bottom, 0px)); }
  .bar-row { display: flex; gap: 8px; }
  /* Três botões cabem em 360 px; em telas ainda mais estreitas o texto quebra em duas linhas em vez de ser cortado. */
  .bar-row { gap: 6px; }
  .bar-row .btn { flex: 1 1 auto; min-width: 0; padding: 8px 6px; font-size: .9rem; line-height: 1.15; text-wrap: balance; }
  @media (max-width: 340px) { .bar-row .btn { font-size: .78rem; padding: 8px 4px; } }
  .toast { margin: 0 0 8px; font-size: .85rem; color: var(--muted); }
  .toast.err { color: var(--danger); }
}
</style>
