import Papa from 'papaparse'
import { coverageOf } from './coverage'
import type { Activity } from '../../domain/activities/types'
import { ACTIVITY_TYPE_LABELS } from '../../domain/activities/labels'
import { dayKey, getYear, monthKey, parseLocalIso } from '../../utils/dates'
import { decodeCsvBytes, detectDelimiter } from './decode'
import { lenientSplit } from './lenient'
import { mapHeaders, normalizeHeader } from './headers'
import { DISTANCE_EXPECTED, STEP_CADENCE_TYPES, normalizeActivityType } from './activityType'
import {
  inferDateOrder, inferNumberStyle, isMissing, parseClock, parseDateTime, parseNumber,
} from './values'
import type {
  DateOrder, DistanceUnit, DuplicateGroup, FieldKey, ImportOptions, ImportReport,
  Issue, NumberStyle, SkippedRow,
} from './types'

const METERS_PER_UNIT: Record<DistanceUnit, number> = { km: 1000, mi: 1609.344, m: 1 }
const NUMERIC_FIELDS: { field: FieldKey; integerOnly: boolean }[] = [
  { field: 'distance', integerOnly: false },
  { field: 'calories', integerOnly: true },
  { field: 'avgHr', integerOnly: true },
  { field: 'maxHr', integerOnly: true },
  { field: 'avgCadence', integerOnly: true },
  { field: 'elevationGain', integerOnly: false },
]
const PACE_TEXT = /^\d{1,2}:\d{2}$/
const COHERENCE_TOLERANCE = 0.15
const PREVIEW_ROWS = 5

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/** Lê arquivo (bytes) → relatório. Nada é persistido nem enviado. */
export function analyzeCsvBytes(bytes: ArrayBuffer | Uint8Array, options: ImportOptions = {}): ImportReport {
  const d = decodeCsvBytes(bytes)
  return analyzeCsvText(d.text, options, d.encoding)
}

export function analyzeCsvText(text: string, options: ImportOptions = {}, encoding = 'utf-8'): ImportReport {
  const issues: Issue[] = []
  const add = (severity: Issue['severity'], code: string, message: string, rowIndex?: number) =>
    issues.push({ severity, code, message, rowIndex })

  const { delimiter, confident } = detectDelimiter(text)
  if (!confident) add('warning', 'delimiter_fallback', `Separador não identificado com certeza; usando "${delimiter === '\t' ? 'tab' : delimiter}".`)

  const parsed = Papa.parse<string[]>(text, { delimiter, skipEmptyLines: 'greedy' })
  const parseErrors = new Map<string, { count: number; lines: number[] }>()
  for (const e of parsed.errors) {
    if (e.code === 'TooFewFields' || e.code === 'TooManyFields') continue // tratado por linha
    const g = parseErrors.get(e.code) ?? { count: 0, lines: [] }
    g.count++
    if (e.row !== undefined && !g.lines.includes(e.row + 1)) g.lines.push(e.row + 1)
    parseErrors.set(e.code, g)
  }
  for (const [code, g] of parseErrors) {
    const where = g.lines.slice(0, 5).join(', ') + (g.lines.length > 5 ? '…' : '')
    add('warning', `csv_${code}`, `Leitura do CSV (${code}): ${g.count} ocorrência(s) em ${g.lines.length} linha(s) (${where}). Linhas afetadas foram reparadas quando possível ou ignoradas.`)
  }
  const all = parsed.data
  const headers = (all[0] ?? []).map((h) => h.trim())

  // Reparo de aspas não escapadas: só em linhas com colunas a mais/menos e só quando
  // as linhas físicas correspondem 1:1 às linhas lidas (sem quebras de linha em campos).
  const repaired = new Set<number>()
  const physical = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '')
  if (physical.length === all.length) {
    for (let k = 1; k < all.length; k++) {
      if (all[k]!.length === headers.length) continue
      const fixed = lenientSplit(physical[k]!, delimiter)
      if (fixed.length === headers.length) { all[k] = fixed; repaired.add(k) }
    }
  }
  const dataRows = all.slice(1)
  const report: ImportReport = {
    encoding, delimiter, headers, mapping: {}, unusedColumns: [],
    settings: { distanceUnitSource: 'undetermined', numberStyles: {} },
    rowsRead: dataRows.length, previewRows: dataRows.slice(0, PREVIEW_ROWS),
    activities: [], skippedRows: [], issues, duplicates: [], unknownTypes: [],
    coverage: { years: [], months: [], activeDays: 0, types: {} }, canConfirm: false,
  }

  if (headers.length === 0 || dataRows.length === 0) {
    add('blocking', 'empty_file', 'O arquivo não tem cabeçalho ou linhas de dados.')
    return report
  }

  // ----- mapeamento de colunas -----
  const { mapping, duplicates: repeatedHeaders } = mapHeaders(headers)
  for (const [k, v] of Object.entries(options.columnOverrides ?? {})) {
    if (typeof v === 'number' && v >= 0 && v < headers.length) mapping[k as FieldKey] = v
  }
  report.mapping = mapping
  const usedIdx = new Set(Object.values(mapping))
  report.unusedColumns = headers.filter((_, i) => !usedIdx.has(i))
  for (const h of repeatedHeaders) add('warning', 'duplicate_header', `Coluna repetida ignorada: "${h}".`)
  if (mapping.date === undefined) {
    add('blocking', 'missing_date_column', 'Não encontrei a coluna de data da atividade. Indique qual coluna contém a data.')
    return report
  }
  if (mapping.type === undefined) add('warning', 'missing_type_column', 'Coluna de tipo de atividade não encontrada: as modalidades ficarão como não identificadas.')
  if (mapping.distance === undefined) add('warning', 'missing_distance_column', 'Coluna de distância não encontrada: indicadores de distância ficarão indisponíveis.')

  const col = (field: FieldKey) => (mapping[field] === undefined ? [] : dataRows.map((r) => r[mapping[field]!] ?? ''))
  const cell = (r: string[], f: FieldKey) => (mapping[f] === undefined ? undefined : r[mapping[f]!]?.trim())

  // ----- ordem de data -----
  let dateOrder: DateOrder | undefined = options.dateOrder
  if (!dateOrder) {
    const inferred = inferDateOrder(col('date'))
    if (inferred === 'ambiguous') {
      add('blocking', 'date_order_ambiguous', 'Não consegui determinar se as datas são dia/mês/ano ou mês/dia/ano. Escolha o formato.')
    } else dateOrder = inferred
  }
  report.settings.dateOrder = dateOrder

  // ----- estilo numérico por coluna -----
  const styles: Partial<Record<FieldKey, NumberStyle | 'plain'>> = {}
  for (const { field, integerOnly } of NUMERIC_FIELDS) {
    if (mapping[field] === undefined) continue
    const style = options.numberStyles?.[field] ?? inferNumberStyle(col(field), integerOnly)
    if (style === 'ambiguous') {
      if (field === 'distance') {
        add('blocking', 'distance_style_ambiguous', 'Os números da coluna de distância são ambíguos (vírgula/ponto). Escolha o formato numérico.')
      } else {
        add('warning', 'number_style_ambiguous', `Formato numérico ambíguo na coluna "${headers[mapping[field]!]}": coluna ignorada.`)
        delete mapping[field]
      }
    } else {
      styles[field] = style
      if (style !== 'plain') report.settings.numberStyles[field] = style
    }
  }
  if (!dateOrder || issues.some((i) => i.severity === 'blocking')) return report

  // ----- primeira passagem: valores brutos -----
  type Raw = {
    i: number; row: string[]; start?: string; distance?: number; time?: number
    elapsed?: number; timer?: number; moving?: number; paceText?: number; speedNum?: number
    isSwim?: boolean
  }
  const raws: Raw[] = dataRows.map((row, i) => {
    const r: Raw = { i: i + 1, row }
    if (row.length !== headers.length) return r
    r.isSwim = normalizeActivityType(cell(row, 'type')).type === 'swim'
    r.start = parseDateTime(cell(row, 'date') ?? '', dateOrder!)
    const dist = cell(row, 'distance')
    if (dist !== undefined && !isMissing(dist)) {
      const n = parseNumber(dist, styles.distance ?? 'plain')
      if (!Number.isNaN(n)) r.distance = n
    }
    const clock = (f: FieldKey) => {
      const v = cell(row, f)
      if (v === undefined || isMissing(v)) return undefined
      const s = parseClock(v)
      return Number.isNaN(s) ? undefined : s
    }
    r.elapsed = clock('elapsedTime')
    r.timer = clock('time')
    r.moving = clock('movingTime')
    const sp = cell(row, 'avgSpeed')
    if (sp && !isMissing(sp)) {
      if (PACE_TEXT.test(sp)) r.paceText = parseClock(sp)
      else {
        const n = parseNumber(sp, 'plain')
        if (!Number.isNaN(n)) r.speedNum = n
      }
    }
    return r
  })

  // ----- unidade da distância -----
  let unit: DistanceUnit | undefined = options.distanceUnit
  if (unit) report.settings.distanceUnitSource = 'override'
  else if (mapping.distance !== undefined) {
    const sample = raws.filter((r) => !r.isSwim && r.distance && r.distance > 0 && r.paceText && (r.timer ?? r.moving ?? r.elapsed))
    if (sample.length >= 3) {
      let best: { u: DistanceUnit; err: number } | undefined
      for (const u of Object.keys(METERS_PER_UNIT) as DistanceUnit[]) {
        const ratios = sample.map((r) => ((r.timer ?? r.moving ?? r.elapsed)! / (r.distance! * METERS_PER_UNIT[u] / 1000)) / r.paceText!)
        const err = Math.abs(median(ratios) - 1)
        if (!best || err < best.err) best = { u, err }
      }
      if (best && best.err <= 0.1) {
        unit = best.u
        report.settings.distanceUnitSource = 'inferred'
        add('info', 'distance_unit_inferred', `Unidade da distância inferida como "${unit}" pela coerência com tempo e ritmo (${sample.length} atividades). Confirme se está correto.`)
      }
    }
    if (!unit) add('blocking', 'distance_unit_undetermined', 'Não foi possível confirmar a unidade da distância (km, milhas ou metros). Escolha a unidade antes de importar.')
  }
  report.settings.distanceUnit = unit
  if (issues.some((i) => i.severity === 'blocking')) return report
  const mPerUnit = unit ? METERS_PER_UNIT[unit] : 1000

  // ----- normalização por linha -----
  const unknownTypes = new Set<string>()
  const idCount = new Map<string, number>()
  const activities: Activity[] = []
  const skipped: SkippedRow[] = []

  for (const r of raws) {
    if (r.row.length !== headers.length) {
      skipped.push({ rowIndex: r.i, reason: `Número de colunas (${r.row.length}) diferente do cabeçalho (${headers.length}).` })
      continue
    }
    if (!r.start) {
      skipped.push({ rowIndex: r.i, reason: `Data inválida ou ilegível: "${cell(r.row, 'date') ?? ''}".` })
      continue
    }
    const warnings: string[] = []
    if (repaired.has(r.i)) warnings.push('Aspas não escapadas no texto da linha: reparadas automaticamente; confira o título.')
    const rawType = cell(r.row, 'type')
    const t = normalizeActivityType(rawType)
    if (!t.recognized && rawType && rawType.trim()) unknownTypes.add(rawType.trim())

    // distância
    // Natação: o Garmin exporta a distância em METROS e o ritmo por 100 m (não por km).
    const swim = t.type === 'swim'
    let distanceMeters: number | undefined
    if (r.distance !== undefined) {
      if (r.distance > 0) distanceMeters = r.distance * (swim ? 1 : mPerUnit)
      else if (DISTANCE_EXPECTED.includes(t.type)) warnings.push('Distância zero: excluída dos indicadores de distância.')
    } else if (mapping.distance !== undefined && DISTANCE_EXPECTED.includes(t.type)) {
      warnings.push('Distância ausente ou ilegível: excluída dos indicadores de distância.')
    }

    const elapsed = r.elapsed, moving = r.moving, timer = r.timer
    if (elapsed !== undefined && moving !== undefined && moving > elapsed + 1)
      warnings.push('Tempo em movimento maior que o tempo decorrido; verifique os dados.')
    if (elapsed !== undefined && elapsed > 48 * 3600) warnings.push('Duração acima de 48 h; verifique os dados.')

    // ritmo / velocidade
    let pace: number | undefined, speed: number | undefined
    if (swim && distanceMeters) {
      const swimTime = moving ?? timer
      if (r.paceText !== undefined && swimTime) {
        const per100 = swimTime / (distanceMeters / 100)
        if (Math.abs(per100 - r.paceText) / r.paceText > COHERENCE_TOLERANCE) {
          warnings.push('Distância de natação incoerente com tempo e ritmo por 100 m: distância excluída.')
          distanceMeters = undefined
        }
      } else warnings.push('Distância de natação assumida em metros (convenção do Garmin), sem ritmo para validar.')
    }
    // O ritmo do Garmin é calculado sobre o tempo cronometrado ("Tempo").
    const refTime = timer ?? moving ?? elapsed
    if (swim) {
      // ritmo por 100 m não é ritmo por km: não armazenado
    } else if (r.paceText !== undefined) {
      const perKm = r.paceText / (unit === 'mi' ? 1.609344 : 1)
      if (distanceMeters && refTime) {
        const derived = refTime / (distanceMeters / 1000)
        if (Math.abs(derived - perKm) / perKm <= COHERENCE_TOLERANCE) pace = perKm
        else warnings.push('Ritmo informado incoerente com tempo e distância: ritmo descartado.')
      } else warnings.push('Ritmo informado sem distância/tempo para validação: descartado.')
    } else if (r.speedNum !== undefined) {
      if (distanceMeters && refTime) {
        const kmh = distanceMeters / 1000 / (refTime / 3600)
        if (Math.abs(kmh - r.speedNum) / kmh <= COHERENCE_TOLERANCE) speed = r.speedNum / 3.6
        else warnings.push('Velocidade informada incoerente com tempo e distância: descartada.')
      }
    }

    const num = (f: FieldKey) => {
      const v = cell(r.row, f)
      if (v === undefined || isMissing(v)) return undefined
      const n = parseNumber(v, styles[f] ?? 'plain')
      return Number.isNaN(n) ? undefined : n
    }
    let avgHr = num('avgHr'), maxHr = num('maxHr')
    if (avgHr !== undefined && (avgHr < 30 || avgHr > 250)) { warnings.push('FC média fora do intervalo plausível: descartada.'); avgHr = undefined }
    if (maxHr !== undefined && (maxHr < 30 || maxHr > 250)) { warnings.push('FC máxima fora do intervalo plausível: descartada.'); maxHr = undefined }
    let cadence = num('avgCadence')
    if (cadence !== undefined && (!STEP_CADENCE_TYPES.includes(t.type) || cadence > 300)) cadence = undefined
    const calories = num('calories'), elevation = num('elevationGain')
    const title = cell(r.row, 'title')

    const metrics: string[] = []
    if (distanceMeters !== undefined) metrics.push('distance')
    if (elapsed !== undefined) metrics.push('elapsedTime')
    if (timer !== undefined) metrics.push('timerTime')
    if (moving !== undefined) metrics.push('movingTime')
    if (pace !== undefined) metrics.push('pace')
    if (speed !== undefined) metrics.push('speed')
    if (avgHr !== undefined) metrics.push('heartRate')
    if (maxHr !== undefined) metrics.push('maxHeartRate')
    if (cadence !== undefined) metrics.push('cadence')
    if (elevation !== undefined) metrics.push('elevationGain')
    if (calories !== undefined) metrics.push('calories')

    const base = `garmin-csv:${r.start}:${t.type}:${distanceMeters ?? 'x'}:${elapsed ?? timer ?? 'x'}`
    const n = (idCount.get(base) ?? 0) + 1
    idCount.set(base, n)

    const a: Activity = {
      id: n === 1 ? base : `${base}#${n}`, source: 'garmin-csv', normalizedType: t.type,
      startDate: r.start, availableMetrics: metrics, warnings, rawRowIndex: r.i,
    }
    if (title && !isMissing(title)) a.name = title
    if (rawType && /\b(esteira|treadmill|indoor)\b/.test(normalizeHeader(rawType))) a.indoor = true
    if (rawType && rawType.trim()) a.rawType = rawType.trim()
    if (distanceMeters !== undefined) a.distanceMeters = distanceMeters
    if (elapsed !== undefined) a.elapsedTimeSeconds = elapsed
    if (timer !== undefined) a.timerTimeSeconds = timer
    if (moving !== undefined) a.movingTimeSeconds = moving
    if (pace !== undefined) a.averagePaceSecondsPerKm = pace
    if (speed !== undefined) a.averageSpeedMetersPerSecond = speed
    if (avgHr !== undefined) a.averageHeartRateBpm = avgHr
    if (maxHr !== undefined) a.maxHeartRateBpm = maxHr
    if (cadence !== undefined) a.averageCadenceSpm = cadence
    if (elevation !== undefined) a.elevationGainMeters = elevation
    if (calories !== undefined) a.caloriesKcal = calories
    activities.push(a)
  }

  // ----- duplicidades (apenas sinalizar) -----
  const duplicates: DuplicateGroup[] = []
  for (const [base, c] of idCount) {
    if (c > 1) {
      duplicates.push({
        kind: 'identical',
        activityIds: activities.filter((a) => a.id === base || a.id.startsWith(`${base}#`)).map((a) => a.id),
        reason: 'Linhas com mesma data/hora, modalidade, distância e duração.',
      })
    }
  }
  const epoch = (iso: string) => {
    const p = parseLocalIso(iso)!
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000
  }
  const sorted = [...activities].sort((a, b) => epoch(a.startDate) - epoch(b.startDate))
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!
    const dur = a.elapsedTimeSeconds ?? a.timerTimeSeconds
    if (!dur) continue
    const aEnd = epoch(a.startDate) + dur
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!
      if (epoch(b.startDate) >= aEnd) break
      if (b.normalizedType !== a.normalizedType || b.startDate === a.startDate) continue
      duplicates.push({ kind: 'similar', activityIds: [a.id, b.id], reason: 'Atividades da mesma modalidade com horários sobrepostos.' })
    }
  }
  for (const g of duplicates) {
    for (const id of g.activityIds) {
      activities.find((a) => a.id === id)?.warnings.push(
        g.kind === 'identical' ? 'Possível duplicidade: linha idêntica a outra do arquivo.' : 'Possível duplicidade: horário sobreposto a outra atividade da mesma modalidade.',
      )
    }
  }

  // ----- cobertura -----
  report.coverage = coverageOf(activities)

  // ----- relatório final -----
  report.activities = activities
  report.skippedRows = skipped
  report.duplicates = duplicates
  report.unknownTypes = [...unknownTypes]
  if (repaired.size) add('info', 'rows_repaired', `${repaired.size} linha(s) com aspas não escapadas no título foram reparadas automaticamente.`)
  if (activities.some((a) => a.normalizedType === 'swim')) add('info', 'swim_units', 'Natação: distância lida em metros e ritmo por 100 m (não convertido para ritmo por km).')
  if (skipped.length) add('warning', 'rows_skipped', `${skipped.length} linha(s) ignorada(s); veja o motivo de cada uma.`)
  if (unknownTypes.size) add('warning', 'unknown_types', `Modalidades não reconhecidas (tratadas como "${ACTIVITY_TYPE_LABELS.other}"): ${[...unknownTypes].join(', ')}.`)
  if (duplicates.length) add('warning', 'possible_duplicates', `${duplicates.length} possível(is) duplicidade(s) sinalizada(s); nada foi removido.`)
  if (activities.length === 0) add('blocking', 'no_valid_activities', 'Nenhuma atividade válida encontrada no arquivo.')
  report.canConfirm = !issues.some((i) => i.severity === 'blocking')
  return report
}
