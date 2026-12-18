<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MonthlyChart from './MonthlyChart.vue'
import { useImport } from '~/composables/useImport'
import { ACTIVITY_TYPE_LABELS } from '~/domain/activities/labels'
import type { Activity, NormalizedActivityType } from '~/domain/activities/types'
import { buildEvolution, buildMyYear } from '~/domain/dashboard/build'
import type { Scope } from '~/domain/statistics'
import { formatDateBR } from '~/utils/dates'
import { formatInteger, formatKm } from '~/utils/formatters'

const imp = useImport()
const years = computed(() => [...(imp.state.coverage?.years ?? [])].sort((a, b) => b - a))
const year = ref<number | undefined>(undefined)
watch(years, (ys) => { if (ys.length && (year.value === undefined || !ys.includes(year.value))) year.value = ys[0] }, { immediate: true })

const scopeKey = ref('running')
const includeIndoor = ref(true)
const typeOptions = computed(() => Object.keys(imp.state.coverage?.types ?? {}) as NormalizedActivityType[])
const scope = computed<Scope>(() => (scopeKey.value === 'running' || scopeKey.value === 'all' ? scopeKey.value : [scopeKey.value as NormalizedActivityType]))

const input = computed(() => {
  const r = imp.state.coverage
  if (!r || year.value === undefined) return undefined
  return { activities: imp.state.activities as Activity[], year: year.value, range: { firstDate: r.firstDate, lastDate: r.lastDate }, scope: scope.value, includeIndoor: includeIndoor.value }
})
const myYear = computed(() => (input.value ? buildMyYear(input.value) : undefined))
const evo = computed(() => (input.value ? buildEvolution(input.value) : undefined))

const view = ref<'ano' | 'evolucao'>('ano')
const VIEWS = [{ id: 'ano', label: 'Meu ano' }, { id: 'evolucao', label: 'Evolução' }] as const
function onTabKey(e: KeyboardEvent) {
  const i = VIEWS.findIndex((v) => v.id === view.value)
  const j = e.key === 'ArrowRight' ? (i + 1) % VIEWS.length : e.key === 'ArrowLeft' ? (i + VIEWS.length - 1) % VIEWS.length : -1
  if (j < 0) return
  e.preventDefault(); view.value = VIEWS[j]!.id
  ;(document.getElementById(`tab-${VIEWS[j]!.id}`) as HTMLElement | null)?.focus()
}
const maxType = computed(() => Math.max(...(myYear.value?.types.map((t) => t.count) ?? [1]), 1))
const maxYear = computed(() => Math.max(...(evo.value?.years.map((y) => y.distanceMeters ?? 0) ?? [1]), 1))
const onYear = (e: Event) => { year.value = Number((e.target as HTMLSelectElement).value) }
</script>

<template>
  <section aria-labelledby="titulo-painel" class="dash">
    <h1 id="titulo-painel" class="h-dash">Painel do seu ano</h1>
    <p class="lead">Os mesmos dados da retrospectiva, com a origem e a definição de cada número. Tudo é calculado neste navegador.</p>

    <div class="filters card" role="group" aria-label="Filtros do painel">
      <label>Ano
        <select :value="year" @change="onYear"><option v-for="y in years" :key="y" :value="y">{{ y }}</option></select>
      </label>
      <label>Modalidade
        <select v-model="scopeKey">
          <option value="running">Corrida (inclui corrida de trilha)</option>
          <option value="all">Todas as modalidades (total multiesportivo)</option>
          <option v-for="t in typeOptions" :key="t" :value="t">Somente {{ ACTIVITY_TYPE_LABELS[t].toLowerCase() }}</option>
        </select>
      </label>
      <label class="check"><input v-model="includeIndoor" type="checkbox"> Incluir atividades em esteira</label>
    </div>

    <div role="tablist" aria-label="Seções do painel" class="subtabs" @keydown="onTabKey">
      <button v-for="v in VIEWS" :id="`tab-${v.id}`" :key="v.id" type="button" role="tab" :aria-selected="view === v.id" :aria-controls="`panel-${v.id}`" :tabindex="view === v.id ? 0 : -1" :class="{ on: view === v.id }" @click="view = v.id">{{ v.label }}</button>
    </div>

    <!-- ===== Meu ano ===== -->
    <div v-if="myYear" v-show="view === 'ano'" id="panel-ano" role="tabpanel" aria-labelledby="tab-ano">
      <p class="msg" :class="myYear.coverageKind === 'range-spans-year' ? 'info' : 'warning'" role="note">{{ myYear.coverageText }}</p>
      <p class="hint">Filtro: {{ myYear.scopeText }}{{ includeIndoor ? '' : ', sem esteira' }}.</p>

      <div v-if="myYear.empty" class="card" role="status">
        <h2>Sem atividades neste filtro</h2>
        <p>Não há atividades de {{ myYear.year }} com a modalidade e a esteira escolhidas. Experimente outro ano ou outra modalidade.</p>
      </div>

      <template v-else>
        <dl class="kpis">
          <div v-for="k in myYear.kpis" :key="k.id" class="kpi" :class="{ na: k.unavailable }">
            <dt>{{ k.label }}</dt>
            <dd class="val"><span>{{ k.value }}</span><small v-if="k.unit"> {{ k.unit }}</small></dd>
            <dd class="def">{{ k.definition }}</dd>
            <dd v-if="k.coverage" class="cov">{{ k.coverage }}</dd>
          </div>
        </dl>

        <div class="card">
          <h2>Distância por mês</h2>
          <MonthlyChart :months="myYear.months" :highlight="myYear.highlightMonth" :year="myYear.year" />
        </div>

        <div class="card">
          <h2>Registros por modalidade em {{ myYear.year }}</h2>
          <p class="hint">Cada linha do arquivo conta uma vez (por isso o total de corridas aqui pode ser maior que o dos indicadores, onde as corridas do mesmo dia valem uma). Todas as modalidades do arquivo neste ano, independentemente do filtro de modalidade. A distância só aparece quando o arquivo a informa (musculação, por exemplo, não tem).</p>
          <div class="tscroll" tabindex="0" role="region" aria-label="Registros por modalidade (tabela; role para os lados se necessário)"><table>
            <thead><tr><th scope="col">Modalidade</th><th scope="col">Registros</th><th scope="col">Distância</th></tr></thead>
            <tbody>
              <tr v-for="t in myYear.types" :key="t.type">
                <th scope="row">{{ t.label }}</th>
                <td><span class="bar" :style="{ width: (t.count / maxType) * 120 + 'px' }" aria-hidden="true" /> {{ formatInteger(t.count) }}</td>
                <td>{{ t.distanceMeters === undefined ? '—' : formatKm(t.distanceMeters, 1) }}</td>
              </tr>
            </tbody>
          </table></div>
        </div>

        <div v-if="myYear.best || myYear.bestShort" class="card">
          <h2>Melhor ritmo encontrado nos dados importados</h2>
          <template v-for="r in [myYear.best, myYear.bestShort]" :key="r?.range">
            <template v-if="r">
              <h3 class="range">{{ r.range }}</h3>
              <p class="big">{{ r.pace }} <small>em {{ formatKm(r.distanceMeters, 2) }}, {{ formatDateBR(r.date) }}</small></p>
              <p class="hint">{{ r.definition }}</p>
            </template>
          </template>
        </div>

        <details class="card">
          <summary>Limitações deste painel</summary>
          <ul><li v-for="l in myYear.limitations" :key="l">{{ l }}</li></ul>
        </details>
      </template>
    </div>

    <!-- ===== Evolução ===== -->
    <div v-if="evo" v-show="view === 'evolucao'" id="panel-evolucao" role="tabpanel" aria-labelledby="tab-evolucao">
      <p class="hint">Filtro: {{ evo.scopeText }}{{ includeIndoor ? '' : ', sem esteira' }}. As comparações abaixo descrevem diferenças observadas nos dados; não explicam causas.</p>

      <div class="card">
        <h2>Totais por ano</h2>
        <div class="tscroll" tabindex="0" role="region" aria-label="Totais por ano (tabela; role para os lados se necessário)"><table>
          <thead><tr><th scope="col">Ano</th><th scope="col">Distância</th><th scope="col">Corridas por dia</th><th scope="col">Dias</th><th scope="col">Cobertura no arquivo</th></tr></thead>
          <tbody>
            <tr v-for="y in evo.years" :key="y.year">
              <th scope="row">{{ y.year }}</th>
              <td><span class="bar" :style="{ width: ((y.distanceMeters ?? 0) / maxYear) * 120 + 'px' }" aria-hidden="true" /> {{ y.distanceMeters === undefined ? '—' : formatKm(y.distanceMeters, 0) }}</td>
              <td>{{ formatInteger(y.activityCount) }}</td><td>{{ formatInteger(y.activeDays) }}</td><td>{{ y.coverageText }}</td>
            </tr>
          </tbody>
        </table></div>
        <p class="hint">Um ano parcial tem totais menores só porque o arquivo cobre menos dias; não indica menos treino.</p>
      </div>

      <div class="card">
        <h2>{{ evo.year }} contra {{ evo.yoy.previousYear }}</h2>
        <template v-if="evo.yoy.comparable">
          <p class="big">{{ evo.yoy.percent }} <small>de distância, de {{ evo.yoy.window }}</small></p>
          <p>{{ evo.yoy.current }} em {{ evo.year }} contra {{ evo.yoy.previous }} em {{ evo.yoy.previousYear }}, na mesma janela de datas.</p>
        </template>
        <p v-else class="msg info" role="note">Comparação indisponível. {{ evo.yoy.reason }}</p>
      </div>

      <div class="card">
        <h2>Ritmo por faixa de distância</h2>
        <p class="hint">{{ evo.paceNote }}</p>
        <ul class="pace">
          <li v-for="p in evo.pace" :key="p.id">
            <h3>Corridas de {{ p.label }}</h3>
            <template v-if="p.available">
              <p>De <strong>{{ p.first }}</strong> ({{ p.runsFirst }} corridas) para <strong>{{ p.second }}</strong> ({{ p.runsSecond }} corridas): {{ p.deltaText }} ({{ p.percentText }}).</p>
            </template>
            <p v-else class="hint">{{ p.reason }}</p>
          </li>
        </ul>
      </div>

      <details class="card">
        <summary>Limitações desta análise</summary>
        <ul><li v-for="l in evo.limitations" :key="l">{{ l }}</li></ul>
      </details>
    </div>
  </section>
</template>

<style scoped>
.tscroll { overflow-x: auto; max-width: 100%; }
.tscroll table { min-width: 460px; }
.h-dash { font-size: clamp(1.8rem, 5vw, 2.6rem); }
.filters { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: end; }
label { display: grid; gap: 4px; font-size: .9rem; }
label.check { display: flex; align-items: center; gap: 8px; }
select { font: inherit; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); }
.subtabs { display: flex; gap: 8px; margin: 8px 0 16px; }
.subtabs button { font: inherit; font-weight: 700; padding: 8px 18px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); cursor: pointer; }
.subtabs button.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.hint { color: var(--muted); font-size: .88rem; }
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; margin: 16px 0; }
.kpi { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: 16px; }
.kpi dt { font-weight: 700; color: var(--muted); font-size: .9rem; }
.kpi dd { margin: 0; }
.kpi .val { font-size: 2rem; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; margin: 4px 0; }
.kpi .val small { font-size: 1rem; color: var(--muted); font-weight: 600; margin-left: .3em; }
.kpi.na .val { color: var(--muted); }
.kpi .def { font-size: .85rem; color: var(--text); }
.kpi .cov { font-size: .8rem; color: var(--warn); margin-top: 6px; }
.bar { display: inline-block; height: 10px; background: var(--accent); vertical-align: middle; border-radius: 2px; min-width: 2px; }
.big { font-size: 2rem; font-weight: 800; margin: 4px 0; }
.range { font-size: 1rem; margin: 14px 0 0; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
.big small { font-size: 1rem; font-weight: 600; color: var(--muted); margin-left: .3em; }
.pace { list-style: none; padding: 0; margin: 0; display: grid; gap: 12px; }
summary { cursor: pointer; font-weight: 700; }
/* Celular (docs/USABILIDADE.md, incremento 4): filtros lado a lado, listas dentro do cartão e abas de 44 px. */
@media (max-width: 900px) {
  .filters { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 14px; align-items: end; }
  .filters select { width: 100%; min-width: 0; }
  .filters label.check { grid-column: 1 / -1; min-height: 44px; }
  .subtabs button { min-height: 44px; }
}
</style>
