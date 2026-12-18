<script setup lang="ts">
import { computed } from 'vue'
import type { MonthBucket } from '~/domain/statistics'
import { formatKm } from '~/utils/formatters'

const props = defineProps<{ months: readonly MonthBucket[]; highlight?: number; year: number }>()
const LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const W = 720, H = 300, PAD_B = 44, PAD_T = 40
const max = computed(() => Math.max(...props.months.map((m) => m.distanceMeters ?? 0), 1))
const col = W / 12
const bars = computed(() => props.months.map((m, i) => {
  const h = m.distanceMeters ? Math.max(4, (m.distanceMeters / max.value) * (H - PAD_B - PAD_T)) : 0
  return { m, x: col * i + col * 0.18, w: col * 0.64, h, y: H - PAD_B - h, cx: col * i + col / 2, hi: m.month === props.highlight }
}))
const statusText = (m: MonthBucket) => m.status === 'outside-coverage' ? 'fora do período do arquivo' : m.status === 'no-activities' ? 'sem atividades' : formatKm(m.distanceMeters, 1)
const summary = computed(() => `Distância por mês em ${props.year}. ` + props.months.map((m, i) => `${LABELS[i]}: ${statusText(m)}`).join('; ') + '.')
</script>

<template>
  <figure class="chart">
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="summary" preserveAspectRatio="xMidYMid meet">
      <line :x1="0" :x2="W" :y1="H - PAD_B" :y2="H - PAD_B" stroke="var(--line)" stroke-width="2" />
      <g v-for="(b, i) in bars" :key="b.m.key">
        <rect v-if="b.h" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :fill="b.hi ? 'var(--accent)' : 'var(--muted)'" />
        <rect v-else-if="b.m.status === 'outside-coverage'" :x="b.x" :y="H - PAD_B - 18" :width="b.w" height="18" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 4" />
        <rect v-else :x="b.x" :y="H - PAD_B - 4" :width="b.w" height="4" fill="var(--line)" />
        <text :x="b.cx" :y="H - 16" text-anchor="middle" font-size="16" :fill="b.hi ? 'var(--text)' : 'var(--muted)'" :font-weight="b.hi ? 700 : 400">{{ LABELS[i] }}</text>
        <text v-if="b.hi && b.m.distanceMeters" :x="b.cx" :y="b.y - 10" text-anchor="middle" font-size="18" font-weight="700" fill="var(--text)">{{ formatKm(b.m.distanceMeters, 0) }}</text>
      </g>
    </svg>
    <figcaption class="hint">Barra tracejada: mês fora do período coberto pelo arquivo (sem dado, não zero). Traço fino: mês coberto sem atividades.</figcaption>
    <details>
      <summary>Ver os valores em tabela</summary>
      <div class="tscroll" tabindex="0" role="region" aria-label="Distância por mês (tabela)"><table>
        <caption class="sr-only">Distância por mês em {{ year }}</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col">Distância</th><th scope="col">Corridas por dia</th></tr></thead>
        <tbody>
          <tr v-for="(m, i) in months" :key="m.key"><th scope="row">{{ LABELS[i] }}</th><td>{{ statusText(m) }}</td><td>{{ m.status === 'ok' ? m.sessionCount : '—' }}</td></tr>
        </tbody>
      </table></div>
    </details>
  </figure>
</template>

<style scoped>
.chart { margin: 0; }
svg { width: 100%; height: auto; display: block; max-width: 760px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
details { margin-top: 8px; }
.tscroll { overflow-x: auto; max-width: 100%; }
summary { cursor: pointer; font-weight: 700; }
.hint { color: var(--muted); font-size: .85rem; margin: 6px 0; }
</style>
