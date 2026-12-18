import { describe, expect, it } from 'vitest'
import { analyzeCsvText } from '../../services/importers/garminCsv'
import { coverageOf } from '../../services/importers/coverage'
import {
  buildDataset, countRepeated, fromStored, isStoredActivity, memoryStore, mergeActivities, readDataset, toStored, STORAGE_VERSION,
} from '../../services/storage/stored'
import { act } from '../fixtures/make'
import { BASE_CSV } from '../fixtures/synthetic-garmin-csv'

const base = () => ({
  ...act({ date: '2025-03-10T06:30:00', km: 10, timer: 3000, pace: 300, elapsed: 3100, moving: 2990, up: 80 }),
  name: 'Corrida em Pelotas', rawType: 'Corrida', averageHeartRateBpm: 150, maxHeartRateBpm: 180, averageCadenceSpm: 170, caloriesKcal: 700, averageSpeedMetersPerSecond: 3.3,
  warnings: ['aviso'], availableMetrics: ['distance', 'heartRate'],
})

describe('minimização: o que é guardado', () => {
  const s = toStored(base())
  it('não guarda título, frequência cardíaca, cadência, calorias, velocidade nem avisos', () => {
    const json = JSON.stringify(s)
    for (const banned of ['Pelotas', 'name', 'rawType', 'HeartRate', 'Cadence', 'calories', 'Speed', 'warnings', 'availableMetrics', 'rawRowIndex']) expect(json, banned).not.toContain(banned)
  })
  it('guarda o que as contas usam, sem alterar valores', () => {
    expect(s).toMatchObject({ normalizedType: 'run', startDate: '2025-03-10T06:30:00', distanceMeters: 10000, timerTimeSeconds: 3000, elapsedTimeSeconds: 3100, movingTimeSeconds: 2990, averagePaceSecondsPerKm: 300, elevationGainMeters: 80 })
  })
  it('ida e volta preserva todos os campos usados nas estatísticas', () => {
    const back = fromStored(s)
    expect(back).toMatchObject({ id: base().id ? s.id : '', source: 'garmin-csv', startDate: s.startDate, distanceMeters: 10000, timerTimeSeconds: 3000 })
    expect(back.name).toBeUndefined()
    expect(back.averageHeartRateBpm).toBeUndefined()
  })
  it('ausente continua ausente (nunca vira zero)', () => {
    const s2 = toStored({ ...act({ date: '2025-03-10T06:30:00', type: 'strength', timer: 1800 }), distanceMeters: undefined })
    expect('distanceMeters' in s2).toBe(false)
    expect(fromStored(s2).distanceMeters).toBeUndefined()
  })
  it('esteira é preservada', () => {
    expect(toStored(act({ date: '2025-03-10T06:30:00', km: 5, indoor: true })).indoor).toBe(true)
    expect('indoor' in toStored(act({ date: '2025-03-10T06:30:00', km: 5 }))).toBe(false)
  })
})

describe('validação ao ler (armazenamento pode estar corrompido)', () => {
  const ok = toStored(base())
  it('aceita registro válido', () => expect(isStoredActivity(ok)).toBe(true))
  it('rejeita lixo', () => {
    for (const bad of [null, 5, 'x', {}, { ...ok, id: '' }, { ...ok, normalizedType: 'foguete' }, { ...ok, startDate: '2025-13-40T00:00:00' }, { ...ok, startDate: '2025-03-10' },
      { ...ok, distanceMeters: -1 }, { ...ok, distanceMeters: NaN }, { ...ok, timerTimeSeconds: '3000' }, { ...ok, indoor: false }, { ...ok, id: 'x'.repeat(400) }]) {
      expect(isStoredActivity(bad), JSON.stringify(bad)).toBe(false)
    }
  })
  it('readDataset descarta os inválidos e informa quantos', () => {
    const d = readDataset({ meta: { version: STORAGE_VERSION, savedAt: '2026-01-01T00:00:00.000Z', count: 3 }, activities: [ok, { ...ok, id: 'b', startDate: 'lixo' }, null] })
    expect(d?.activities).toHaveLength(1)
    expect(d?.dropped).toBe(2)
  })
  it('versão desconhecida ou formato quebrado: ignora tudo em vez de arriscar', () => {
    expect(readDataset({ meta: { version: 99, savedAt: 'x' }, activities: [ok] })).toBeUndefined()
    expect(readDataset({ activities: [ok] })).toBeUndefined()
    expect(readDataset({ meta: { version: STORAGE_VERSION, savedAt: 'x' }, activities: 'não é lista' })).toBeUndefined()
    expect(readDataset(undefined)).toBeUndefined()
  })
})

describe('mesclar sem repetir', () => {
  const a = [act({ date: '2025-01-01T07:00:00', km: 5, timer: 1500 }), act({ date: '2025-01-02T07:00:00', km: 6, timer: 1800 })].map((x, i) => ({ ...x, id: `id${i + 1}` }))
  const b = [{ ...a[1]!, distanceMeters: 6000 }, { ...act({ date: '2025-01-03T07:00:00', km: 7, timer: 2100 }), id: 'id3' }]
  it('conta novas e repetidas; não duplica', () => {
    const m = mergeActivities(a, b)
    expect(m.added).toBe(1)
    expect(m.repeated).toBe(1)
    expect(m.merged.map((x) => x.id)).toEqual(['id1', 'id2', 'id3'])
  })
  it('reimportar o MESMO arquivo: tudo repetido, nada novo, nada duplicado', () => {
    const m = mergeActivities(a, a)
    expect(m).toMatchObject({ added: 0, repeated: 2 })
    expect(m.merged).toHaveLength(2)
  })
  it('resultado ordenado por data', () => {
    expect(mergeActivities([b[1]!], a).merged.map((x) => x.id)).toEqual(['id1', 'id2', 'id3'])
  })
  it('countRepeated', () => expect(countRepeated(new Set(['id1', 'id9']), a)).toBe(1))
})

describe('arquivo real do formato Garmin (sintético): ida e volta pelo armazenamento', () => {
  const report = analyzeCsvText(BASE_CSV, {})
  it('o fixture realmente tem atividades (os testes abaixo não passam no vazio)', () => {
    expect(report.activities).toHaveLength(6)
    expect(report.coverage.years).toEqual([2025])
  })
  it('o mesmo CSV importado duas vezes gera os mesmos ids (detecção de reimportação)', () => {
    const r2 = analyzeCsvText(BASE_CSV, {})
    expect(r2.activities.map((a) => a.id)).toEqual(report.activities.map((a) => a.id))
    expect(mergeActivities(report.activities, r2.activities)).toMatchObject({ added: 0, repeated: report.activities.length })
  })
  it('cobertura dos dados salvos = cobertura do importador', () => {
    const stored = readDataset(buildDataset(report.activities))!
    expect(coverageOf(stored.activities)).toEqual(report.coverage)
  })
  it('ids únicos dentro do arquivo', () => {
    expect(new Set(report.activities.map((a) => a.id)).size).toBe(report.activities.length)
  })
})

describe('armazenamento (contrato com memória)', () => {
  it('salvar, carregar, apagar e conferir vazio', async () => {
    const st = memoryStore()
    expect(await st.isEmpty()).toBe(true)
    await st.save(buildDataset([base()], new Date('2026-05-01T10:00:00Z')))
    expect(await st.isEmpty()).toBe(false)
    const r = readDataset(await st.load())!
    expect(r.activities).toHaveLength(1)
    expect(r.meta?.savedAt).toBe('2026-05-01T10:00:00.000Z')
    await st.clear()
    expect(await st.isEmpty()).toBe(true)
    expect(await st.load()).toBeUndefined()
  })
  it('regravar substitui (não acumula)', async () => {
    const st = memoryStore()
    await st.save(buildDataset([base(), base()]))
    await st.save(buildDataset([base()]))
    expect(readDataset(await st.load())!.activities).toHaveLength(1)
  })
})

describe('compatibilidade entre versões do aplicativo (atualizar o site não pode exigir novo upload)', () => {
  // Retrato CONGELADO do formato v1 gravado no navegador do usuário. Se alguém mudar o formato, este teste obriga a escrever uma migração.
  const v1 = {
    meta: { version: 1, savedAt: '2026-12-18T10:00:00.000Z', count: 2 },
    activities: [
      { id: 'a1', normalizedType: 'run', startDate: '2026-03-01T07:00:00', distanceMeters: 5000, timerTimeSeconds: 1500, averagePaceSecondsPerKm: 300 },
      { id: 'a2', normalizedType: 'run', indoor: true, startDate: '2026-03-02T18:30:00', distanceMeters: 8000, timerTimeSeconds: 2400, elevationGainMeters: 40 },
    ],
  }
  it('o formato v1 gravado hoje continua legível por versões futuras', () => {
    expect(STORAGE_VERSION).toBe(1)
    const r = readDataset(structuredClone(v1))!
    expect(r.dropped).toBe(0)
    expect(r.activities.map((a) => [a.id, a.distanceMeters, a.indoor])).toEqual([['a1', 5000, undefined], ['a2', 8000, true]])
  })
  it('versão desconhecida não é lida (e o aplicativo avisa em vez de apagar): readDataset devolve indefinido', () => {
    expect(readDataset({ ...structuredClone(v1), meta: { ...v1.meta, version: 99 } })).toBeUndefined()
  })
})
