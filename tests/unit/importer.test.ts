import { describe, it, expect } from 'vitest'
import { analyzeCsvText, analyzeCsvBytes } from '../../services/importers/garminCsv'
import {
  BASE_CSV, HEADER, csv, row, RUN_A, RUN_B, RUN_C, BAD_DATE, YOGA, RUN_OVERLAP, STRENGTH, WALK, RIDE,
} from '../fixtures/synthetic-garmin-csv'

const byRow = (r: ReturnType<typeof analyzeCsvText>, n: number) => r.activities.find((a) => a.rawRowIndex === n)!

describe('importação — caminho feliz', () => {
  const r = analyzeCsvText(BASE_CSV)
  it('lê tudo, pode confirmar, sem pular linhas', () => {
    expect(r.rowsRead).toBe(6)
    expect(r.activities).toHaveLength(6)
    expect(r.skippedRows).toEqual([])
    expect(r.canConfirm).toBe(true)
    expect(r.delimiter).toBe(',')
  })
  it('infere unidade km pela coerência e avisa para confirmar', () => {
    expect(r.settings.distanceUnit).toBe('km')
    expect(r.settings.distanceUnitSource).toBe('inferred')
    expect(r.issues.some((i) => i.code === 'distance_unit_inferred')).toBe(true)
  })
  it('converte corrida: metros, segundos, ritmo, FC, cadência', () => {
    const a = byRow(r, 1)
    expect(a).toMatchObject({
      normalizedType: 'run', startDate: '2025-01-10T07:00:00', distanceMeters: 10000,
      elapsedTimeSeconds: 3030, timerTimeSeconds: 3030, movingTimeSeconds: 3000, averagePaceSecondsPerKm: 300,
      averageHeartRateBpm: 150, maxHeartRateBpm: 170, averageCadenceSpm: 160,
      elevationGainMeters: 20, caloriesKcal: 700,
    })
  })
  it('milhar em calorias ("1,500") vira 1500 e distância 21,10 km → 21100 m', () => {
    expect(byRow(r, 3).caloriesKcal).toBe(1500)
    expect(byRow(r, 3).distanceMeters).toBeCloseTo(21100, 6)
  })
  it('força: sem distância (ausente, não zero) e sem aviso; ritmo ausente', () => {
    const a = byRow(r, 4)
    expect(a.normalizedType).toBe('strength')
    expect(a.distanceMeters).toBeUndefined()
    expect(a.availableMetrics).not.toContain('distance')
    expect(a.warnings).toEqual([])
    expect(a.averageHeartRateBpm).toBe(100)
  })
  it('cadência só para modalidades a pé; ciclismo converte km/h → m/s', () => {
    expect(byRow(r, 5).averageCadenceSpm).toBe(110)
    expect(byRow(r, 6).averageCadenceSpm).toBeUndefined()
    expect(byRow(r, 6).averageSpeedMetersPerSecond).toBeCloseTo(30 / 3.6, 9)
    expect(byRow(r, 5).averagePaceSecondsPerKm).toBe(720)
  })
  it('cobertura', () => {
    expect(r.coverage).toMatchObject({
      firstDate: '2025-01-10T07:00:00', lastDate: '2025-01-17T08:00:00',
      years: [2025], months: ['2025-01'], activeDays: 6,
      types: { run: 3, strength: 1, walk: 1, ride: 1 },
    })
  })
  it('colunas não usadas são listadas', () => {
    expect(r.unusedColumns).toContain('Favorito')
  })
})

describe('importação — validação e relatório', () => {
  it('data inválida: linha ignorada com motivo', () => {
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, BAD_DATE))
    expect(r.activities).toHaveLength(3)
    expect(r.skippedRows).toHaveLength(1)
    expect(r.skippedRows[0]).toMatchObject({ rowIndex: 4 })
    expect(r.skippedRows[0]!.reason).toContain('Data inválida')
  })
  it('modalidade desconhecida vira "other" e é reportada', () => {
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, YOGA))
    expect(r.activities.find((a) => a.rawType === 'Yoga Sintético')!.normalizedType).toBe('other')
    expect(r.unknownTypes).toEqual(['Yoga Sintético'])
  })
  it('linha com número de colunas errado é ignorada', () => {
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, '"Corrida","2025-01-20 07:00:00"'))
    expect(r.skippedRows[0]!.reason).toContain('colunas')
    expect(r.activities).toHaveLength(3)
  })
  it('ritmo do Garmin usa o tempo cronometrado, não o em movimento (treino intervalado)', () => {
    // 8,00 km, cronometrado 40:00 (ritmo 5:00), em movimento 33:20 (ritmo derivado 4:10), decorrido 45:00
    const iv = row({ type: 'Corrida', date: '2025-01-22 07:00:00', dist: '8.00', time: '00:40:00', speed: '5:00', moving: '00:33:20', elapsed: '00:45:00' })
    const a = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, iv)).activities.at(-1)!
    expect(a.averagePaceSecondsPerKm).toBe(300)
    expect(a.timerTimeSeconds).toBe(2400)
    expect(a.movingTimeSeconds).toBe(2000)
    expect(a.elapsedTimeSeconds).toBe(2700)
    expect(a.warnings).toEqual([])
  })
  it('ritmo incoerente é descartado com aviso', () => {
    const bad = row({ type: 'Corrida', date: '2025-01-20 07:00:00', dist: '5.00', time: '00:25:00', speed: '9:00', moving: '00:25:00' })
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, bad))
    const a = r.activities.at(-1)!
    expect(a.averagePaceSecondsPerKm).toBeUndefined()
    expect(a.warnings.join(' ')).toContain('incoerente')
  })
  it('distância zero em corrida avisa e exclui; FC implausível é descartada', () => {
    const z = row({ type: 'Corrida', date: '2025-01-21 07:00:00', dist: '0.00', time: '00:25:00', hr: '400', moving: '00:25:00' })
    const a = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, z)).activities.at(-1)!
    expect(a.distanceMeters).toBeUndefined()
    expect(a.averageHeartRateBpm).toBeUndefined()
    expect(a.warnings.length).toBe(2)
  })
  it('duplicidades são sinalizadas, nunca removidas', () => {
    const r = analyzeCsvText(csv(RUN_A, RUN_A, RUN_B, RUN_C, RUN_OVERLAP))
    expect(r.activities).toHaveLength(5)
    expect(new Set(r.activities.map((a) => a.id)).size).toBe(5)
    expect(r.duplicates.filter((d) => d.kind === 'identical')).toHaveLength(1)
    expect(r.duplicates.filter((d) => d.kind === 'similar')).toHaveLength(2)
    expect(r.activities.filter((a) => a.warnings.some((w) => w.includes('duplicidade'))).length).toBeGreaterThan(0)
  })
  it('importar o mesmo conteúdo duas vezes gera ids idênticos (detectável)', () => {
    const a = analyzeCsvText(BASE_CSV).activities.map((x) => x.id)
    const b = analyzeCsvText(BASE_CSV).activities.map((x) => x.id)
    expect(a).toEqual(b)
  })
})

describe('importação — formatos reais do Garmin (regressões)', () => {
  it('título com aspas não escapadas (4\'34") é reparado, não descartado', () => {
    const q = (cells: string[]) => cells.map((c) => `"${c}"`).join(',')
    // 14 colunas, como o HEADER; o título traz aspas literais sem escape
    const bad = (title: string, date: string, dist: string, time: string) =>
      ['Corrida', date, 'false'].join(',') + ',' + q([title, dist, '300', time, '--', '--', '--', '5:00', '--', time, time])
    const text = csv(
      RUN_A, RUN_B, RUN_C,
      bad('Pelotas - 6x 600 RL - P.: 1\'30"', '2025-02-06 18:56:55', '5.00', '00:25:00'),
      bad('50\': 3\'x30" / 2\'x30" / 30"x30"', '2025-02-07 18:00:00', '5.00', '00:25:00'),
    )
    const r = analyzeCsvText(text)
    expect(r.skippedRows).toEqual([])
    expect(r.activities).toHaveLength(5)
    const a = r.activities[3]!
    expect(a.name).toBe('Pelotas - 6x 600 RL - P.: 1\'30"')
    expect(a.distanceMeters).toBe(5000)
    expect(a.warnings.join(' ')).toContain('reparadas')
    expect(r.activities[4]!.name).toBe('50\': 3\'x30" / 2\'x30" / 30"x30"')
    expect(r.activities[4]!.warnings.join(' ')).toContain('reparadas')
    expect(r.issues.some((i) => i.code === 'rows_repaired')).toBe(true)
    // linhas bem formadas não são alteradas
    expect(r.activities[0]!.warnings).toEqual([])
  })
  it('linha irreparável continua ignorada com motivo', () => {
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, '"Corrida","2025-02-06 18:56:55","x"'))
    expect(r.skippedRows).toHaveLength(1)
  })
  it('natação: distância em METROS (não km) e ritmo por 100 m não vira ritmo por km', () => {
    const swim = (d: string) => row({ type: 'Natação em piscina', date: `2025-02-0${d} 20:00:00`, dist: '100', time: '00:01:50.4', speed: '1:34', moving: '00:01:33.7', elapsed: '00:02:25.1' })
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, swim('1'), swim('2')))
    expect(r.settings.distanceUnit).toBe('km') // corrida continua em km
    const s = r.activities.filter((a) => a.normalizedType === 'swim')
    expect(s).toHaveLength(2)
    expect(s[0]!.distanceMeters).toBe(100)
    expect(s[0]!.averagePaceSecondsPerKm).toBeUndefined()
    expect(s[0]!.warnings).toEqual([])
  })
  it('natação com distância incoerente é excluída com aviso', () => {
    const bad = row({ type: 'Natação em piscina', date: '2025-02-01 20:00:00', dist: '1000', time: '00:01:50.4', speed: '1:34', moving: '00:01:33.7' })
    const a = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, bad)).activities.at(-1)!
    expect(a.distanceMeters).toBeUndefined()
    expect(a.warnings.join(' ')).toContain('natação')
  })
  it('esteira é corrida com indoor=true; corrida ao ar livre não tem a marca', () => {
    const t = row({ type: 'Corrida em esteira', date: '2025-02-01 20:00:00', dist: '5.00', time: '00:25:00', moving: '00:25:00' })
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, t))
    expect(r.activities.at(-1)).toMatchObject({ normalizedType: 'run', indoor: true })
    expect(r.activities[0]!.indoor).toBeUndefined()
  })
  it('"Cardiovascular" é modalidade conhecida (other) sem alerta de tipo desconhecido', () => {
    const r = analyzeCsvText(csv(RUN_A, RUN_B, RUN_C, row({ type: 'Cardiovascular', date: '2025-02-01 20:00:00', dist: '0.00', time: '00:30:00', moving: '00:30:00' })))
    expect(r.unknownTypes).toEqual([])
    expect(r.activities.at(-1)!.normalizedType).toBe('other')
  })
})

describe('importação — ambiguidades exigem confirmação', () => {
  it('sem coluna de data: bloqueia', () => {
    const r = analyzeCsvText('Tipo de atividade,Distância\n"Corrida","5.0"')
    expect(r.canConfirm).toBe(false)
    expect(r.issues[0]!.code).toBe('missing_date_column')
  })
  it('permite mapear a coluna de data manualmente', () => {
    const text = 'Tipo de atividade,Quando,Distância,Tempo\n"Corrida","2025-01-01 07:00:00","5.00","00:25:00"'
    expect(analyzeCsvText(text).canConfirm).toBe(false)
    const r = analyzeCsvText(text, { columnOverrides: { date: 1 }, distanceUnit: 'km' })
    expect(r.canConfirm).toBe(true)
    expect(r.activities[0]!.distanceMeters).toBe(5000)
    // só há "Tempo": é tempo cronometrado, nunca tratado como decorrido
    expect(r.activities[0]!.timerTimeSeconds).toBe(1500)
    expect(r.activities[0]!.elapsedTimeSeconds).toBeUndefined()
  })
  it('unidade indeterminada (sem ritmo para validar) bloqueia até o usuário escolher', () => {
    const text = csv(STRENGTH, row({ type: 'Corrida', date: '2025-01-01 07:00:00', dist: '5.00', time: '00:25:00', moving: '00:25:00' }))
    const r = analyzeCsvText(text)
    expect(r.canConfirm).toBe(false)
    expect(r.issues.some((i) => i.code === 'distance_unit_undetermined')).toBe(true)
    const ok = analyzeCsvText(text, { distanceUnit: 'mi' })
    expect(ok.canConfirm).toBe(true)
    expect(ok.settings.distanceUnitSource).toBe('override')
    expect(ok.activities[1]!.distanceMeters).toBeCloseTo(5 * 1609.344, 6)
  })
  it('detecta metros quando distância e ritmo só fecham em metros', () => {
    const mk = (d: string, dist: string) => row({ type: 'Corrida', date: `2025-01-0${d} 07:00:00`, dist, time: '00:50:00', speed: '5:00', moving: '00:50:00' })
    const r = analyzeCsvText(csv(mk('1', '10000'), mk('2', '10000'), mk('3', '10000')))
    expect(r.settings.distanceUnit).toBe('m')
    expect(r.activities[0]!.distanceMeters).toBe(10000)
  })
  it('distância só com "1,315": ambígua → bloqueia; com estilo escolhido, importa', () => {
    const text = csv(row({ type: 'Corrida', date: '2025-01-01 07:00:00', dist: '1,315', time: '00:07:00', moving: '00:07:00' }))
    expect(analyzeCsvText(text).issues.some((i) => i.code === 'distance_style_ambiguous')).toBe(true)
    const r = analyzeCsvText(text, { numberStyles: { distance: 'br' }, distanceUnit: 'km' })
    expect(r.activities[0]!.distanceMeters).toBeCloseTo(1315, 6) // estilo br: "1,315" = 1,315 km
  })
  it('datas dd/mm vs mm/dd ambíguas bloqueiam', () => {
    const t = csv(row({ type: 'Corrida', date: '03/04/2025 07:00', dist: '5.00', time: '00:25:00', moving: '00:25:00' }))
    expect(analyzeCsvText(t).issues.some((i) => i.code === 'date_order_ambiguous')).toBe(true)
  })
  it('arquivo vazio', () => {
    expect(analyzeCsvText('').canConfirm).toBe(false)
    expect(analyzeCsvText(HEADER).issues[0]!.code).toBe('empty_file')
  })
})

describe('importação — bytes', () => {
  it('lê UTF-8 com BOM e acentos', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(BASE_CSV)])
    const r = analyzeCsvBytes(bytes)
    expect(r.canConfirm).toBe(true)
    expect(r.activities).toHaveLength(6)
    expect(r.headers[0]).toBe('Tipo de atividade')
  })
  it('separador ponto e vírgula + vírgula decimal', () => {
    const t = [
      'Tipo de atividade;Data;Distância;Tempo;Velocidade média',
      ...[1, 2, 3].map((d) => `Corrida;2025-01-0${d} 07:00:00;"10,00";00:50:00;5:00`),
    ].join('\n')
    const r = analyzeCsvText(t)
    expect(r.delimiter).toBe(';')
    expect(r.activities[0]!.distanceMeters).toBe(10000)
    expect(r.settings.numberStyles.distance).toBe('br')
  })
})
