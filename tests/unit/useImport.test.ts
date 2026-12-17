import { describe, it, expect, beforeEach } from 'vitest'
import { useImport } from '../../composables/useImport'
import { BASE_CSV, csv, row, STRENGTH } from '../fixtures/synthetic-garmin-csv'

const file = (text: string, name = 'amostra-sintetica.csv') => new File([text], name, { type: 'text/csv' })

describe('fluxo de importação (estado da interface)', () => {
  const imp = useImport()
  beforeEach(() => imp.cancel())

  it('começa vazio, sem dados', () => {
    expect(imp.state.status).toBe('idle')
    expect(imp.state.activities).toEqual([])
    expect(imp.canConfirm.value).toBe(false)
  })

  it('carregar → revisão: nada é persistido antes de confirmar', async () => {
    await imp.loadFile(file(BASE_CSV))
    expect(imp.state.status).toBe('review')
    expect(imp.state.report?.activities).toHaveLength(6)
    expect(imp.state.activities).toEqual([]) // ainda não confirmado
    expect(imp.canConfirm.value).toBe(true)
  })

  it('confirmar disponibiliza as atividades; apagar limpa tudo', async () => {
    await imp.loadFile(file(BASE_CSV))
    imp.confirm()
    expect(imp.state.status).toBe('confirmed')
    expect(imp.state.activities).toHaveLength(6)
    imp.cancel()
    expect(imp.state.status).toBe('idle')
    expect(imp.state.activities).toEqual([])
    expect(imp.state.report).toBeNull()
    expect(imp.state.fileName).toBe('')
  })

  it('cancelar na revisão descarta o relatório', async () => {
    await imp.loadFile(file(BASE_CSV))
    imp.cancel()
    expect(imp.state.report).toBeNull()
    expect(imp.state.activities).toEqual([])
  })

  it('erro bloqueante impede confirmar; ajuste do usuário libera', async () => {
    const text = csv(STRENGTH, row({ type: 'Corrida', date: '2025-01-01 07:00:00', dist: '5.00', time: '00:25:00', moving: '00:25:00' }))
    await imp.loadFile(file(text))
    expect(imp.canConfirm.value).toBe(false)
    imp.confirm() // não deve ter efeito
    expect(imp.state.status).toBe('review')
    expect(imp.state.activities).toEqual([])
    imp.updateOptions({ distanceUnit: 'km' })
    expect(imp.canConfirm.value).toBe(true)
    expect(imp.state.report?.settings.distanceUnitSource).toBe('override')
  })

  it('arquivo vazio vira erro compreensível', async () => {
    await imp.loadFile(file(''))
    expect(imp.state.status).toBe('error')
    expect(imp.state.error).toContain('vazio')
  })

  it('carregar outro arquivo substitui o anterior', async () => {
    await imp.loadFile(file(BASE_CSV))
    await imp.loadFile(file(csv(STRENGTH)))
    expect(imp.state.report?.rowsRead).toBe(1)
  })
})
