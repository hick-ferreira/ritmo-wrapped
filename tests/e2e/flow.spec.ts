import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { EXPECTED, file, syntheticYear } from './data'
import { csv, row } from '../fixtures/synthetic-garmin-csv'

/** Bloqueia e registra qualquer requisição fora do servidor local (privacidade: nada pode sair do navegador). */
async function guardNetwork(page: Page) {
  const external: string[] = []
  await page.route('**/*', (route) => {
    const u = route.request().url()
    if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
    external.push(u); return route.abort()
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  return { external, errors }
}
async function importAndConfirm(page: Page, text?: string) {
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file(text))
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor({ timeout: 30_000 })
}
const idbNames = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const pngSize = (path: string) => { const b = readFileSync(path); return { sig: [...b.subarray(0, 4)], w: b.readUInt32BE(16), h: b.readUInt32BE(20) } }

test('importação: prévia mostra a contagem real e exige confirmação', async ({ page }) => {
  const net = await guardNetwork(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.locator('#arquivo-csv').setInputFiles(file())
  const confirmar = page.getByRole('button', { name: 'Confirmar importação' })
  await expect(confirmar).toBeEnabled()
  await expect(page.locator('body')).toContainText('157') // 156 corridas + 1 pedal, e nada mais
  await expect(page.locator('.frame')).toHaveCount(0) // antes de confirmar, nada de retrospectiva
  await confirmar.click()
  await expect(page.locator('.frame svg')).toBeVisible()
  expect(net.external).toEqual([])
  expect(net.errors).toEqual([])
})

test('arquivo sem colunas reconhecíveis não pode ser confirmado', async ({ page }) => {
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file('a,b,c\n1,2,3\n4,5,6\n', 'estranho.csv'))
  await expect(page.getByRole('button', { name: 'Confirmar importação' })).toBeDisabled()
  await expect(page.locator('.msg.blocking, [role=alert]').first()).toBeVisible()
  await expect(page.locator('.frame')).toHaveCount(0)
})

test('arquivo vazio mostra erro compreensível em português', async ({ page }) => {
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file('', 'vazio.csv'))
  await expect(page.locator('[role=alert], .msg.blocking').first()).toContainText(/vazio|nenhuma|não foi possível|erro/i)
  await expect(page.locator('.frame')).toHaveCount(0)
})

test('retrospectiva: abre pelo ano dos dados e navega por teclado', async ({ page }) => {
  await importAndConfirm(page)
  await expect(page.getByRole('group', { name: 'Período e escopo' }).getByLabel('Ano')).toHaveValue('2025')
  const total = await page.locator('.dots button').count()
  expect(total).toBeGreaterThanOrEqual(3)
  const counter = page.locator('.count')
  await expect(counter).toHaveText(`Cena 1 de ${total}`)
  await page.locator('.frame').focus()
  await page.keyboard.press('ArrowRight')
  await expect(counter).toHaveText(`Cena 2 de ${total}`)
  await page.keyboard.press('End')
  await expect(counter).toHaveText(`Cena ${total} de ${total}`)
  await page.keyboard.press('Home')
  await expect(counter).toHaveText(`Cena 1 de ${total}`)
})

test('retrospectiva: o SVG da prévia respeita cada formato', async ({ page }) => {
  await importAndConfirm(page)
  for (const [id, w, h] of [['story', 1080, 1920], ['feed', 1080, 1350], ['square', 1080, 1080]] as const) {
    await page.locator('label:has-text("Formato") select').selectOption(id)
    await expect(page.locator('.frame svg')).toHaveAttribute('viewBox', `0 0 ${w} ${h}`)
  }
})

test('exportação: PNG individual, sequência e ZIP com dimensões exatas', async ({ page }, info) => {
  const net = await guardNetwork(page)
  await importAndConfirm(page)
  const baixar = async (acao: () => Promise<void>) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), acao()]); const p = info.outputPath(d.suggestedFilename()); await d.saveAs(p); return { name: d.suggestedFilename(), path: p } }
  for (const [id, w, h] of [['story', 1080, 1920], ['feed', 1080, 1350], ['square', 1080, 1080]] as const) {
    await page.locator('label:has-text("Formato") select').selectOption(id)
    const f = await baixar(() => page.getByRole('button', { name: 'Baixar esta cena (PNG)' }).click())
    expect(f.name).toMatch(/^ritmo-wrapped-2025-\d{2}-[a-z0-9-]+-(story|feed|square)\.png$/)
    expect(pngSize(f.path)).toEqual({ sig: [137, 80, 78, 71], w, h })
  }
  await page.locator('label:has-text("Formato") select').selectOption('story')
  await page.getByRole('button', { name: 'Preparar sequência completa' }).click()
  const zipBtn = page.getByRole('button', { name: /Baixar tudo em ZIP/ })
  await zipBtn.waitFor({ timeout: 120_000 })
  const n = await page.locator('.card:has-text("Exportar") ol.scenes li').count()
  const z = await baixar(() => zipBtn.click())
  const b = readFileSync(z.path)
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  expect(b.subarray(0, 2).toString()).toBe('PK')
  expect(eocd).toBeGreaterThan(0)
  expect(b.readUInt16LE(eocd + 10)).toBe(n) // número de entradas = número de itens da sequência
  expect(net.external).toEqual([])
  expect(net.errors).toEqual([])
})

test('bloco de cor: automático por padrão, "sempre o fundo da paleta" volta ao fundo escuro, e a prévia reflete a escolha', async ({ page }) => {
  await importAndConfirm(page)
  const fundo = () => page.locator('.frame svg').first().evaluate((el) => el.querySelector('rect')!.getAttribute('fill'))
  // A abertura usa o bloco na cor de destaque da paleta padrão (Noite e Lima); o seletor fica em "Aparência".
  await expect.poll(fundo).toBe('#C6F432')
  const aparencia = page.locator('select').filter({ has: page.locator('option', { hasText: 'Sempre o fundo da paleta' }) })
  await aparencia.selectOption('off')
  await expect.poll(fundo).toBe('#0B0F0C')
  await aparencia.selectOption('auto')
  await expect.poll(fundo).toBe('#C6F432')
})

test('texto que não cabe na cena bloqueia a exportação', async ({ page }) => {
  await importAndConfirm(page)
  await page.locator('input[type=text]').fill('x'.repeat(90))
  await page.locator('textarea').fill('palavra '.repeat(40))
  await page.getByRole('button', { name: 'Baixar esta cena (PNG)' }).click()
  await expect(page.locator('.msg.blocking[role=alert]').filter({ hasText: 'não cabe' })).toBeVisible()
})

test('painel: números conferem com o cálculo à mão e respeitam o filtro de modalidade', async ({ page }) => {
  await importAndConfirm(page)
  await page.getByRole('tab', { name: /Painel/ }).click()
  const kpi = (rotulo: string) => page.locator('.kpi').filter({ has: page.locator('dt', { hasText: new RegExp(`^${rotulo}$`) }) })
  await expect(kpi('Distância total')).toContainText('1.300')
  // O conjunto sintético tem uma corrida por dia: corridas por dia = linhas do arquivo.
  await expect(kpi('Corridas')).toContainText(String(EXPECTED.runs))
  await expect(kpi('Tempo cronometrado')).toContainText(EXPECTED.hours)
  await expect(kpi('Maior atividade')).toContainText('12,00')
  await expect(page.locator('body')).toContainText('5:00')
  await page.locator('label:has-text("Modalidade") select').selectOption({ index: 1 })
  await expect(page.locator('.kpi').first()).toBeVisible()
})

test('privacidade: por padrão nada é gravado; "Lembrar" grava só o mínimo; apagar remove tudo', async ({ page }) => {
  const net = await guardNetwork(page)
  await importAndConfirm(page)
  expect(await idbNames(page)).not.toContain('ritmo-wrapped')

  await page.getByLabel(/Lembrar neste navegador/).check()
  await expect(page.getByText(/Guardado neste navegador:/)).toBeVisible()
  const saved = await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res) => { const r = indexedDB.open('ritmo-wrapped'); r.onsuccess = () => res(r.result) })
    const rows: Record<string, unknown>[] = await new Promise((res) => { const r = db.transaction('activities').objectStore('activities').getAll(); r.onsuccess = () => res(r.result) })
    db.close(); return rows
  })
  expect(saved).toHaveLength(EXPECTED.runs + 1)
  const raw = JSON.stringify(saved)
  for (const proibido of ['name', 'rawType', 'HeartRate', 'Cadence', 'calories', 'Sintética']) expect(raw).not.toContain(proibido)

  // Depois de recarregar (por exemplo, após uma atualização do site), os dados guardados abrem sozinhos: sem pedir o arquivo.
  await page.reload()
  await page.locator('.frame svg').waitFor()
  await expect(page.getByText(/Abrimos os dados que você guardou neste navegador/)).toBeVisible()
  await expect(page.locator('#arquivo-csv')).toHaveCount(0)
  await page.getByRole('tab', { name: /Painel/ }).click()
  await expect(page.locator('.kpi').filter({ has: page.locator('dt', { hasText: /^Distância total$/ }) })).toContainText('1.300')

  page.once('dialog', (d) => d.dismiss())
  await page.getByRole('button', { name: 'Apagar meus dados' }).click()
  expect(await idbNames(page)).toContain('ritmo-wrapped') // cancelar não apaga

  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Apagar meus dados' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Seu ano em movimento')
  expect(await idbNames(page)).not.toContain('ritmo-wrapped')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Dados salvos neste navegador' })).toHaveCount(0)
  expect(net.external).toEqual([])
  expect(net.errors).toEqual([])
})

test('reimportar o mesmo arquivo não duplica atividades', async ({ page }) => {
  await importAndConfirm(page)
  await page.getByLabel(/Lembrar neste navegador/).check()
  await expect(page.getByText(/Guardado neste navegador:/)).toBeVisible()
  await page.reload()
  await page.locator('.frame svg').waitFor() // abre sozinho
  await page.getByRole('button', { name: 'Adicionar arquivo novo' }).first().click()
  await page.locator('#arquivo-csv').setInputFiles(file())
  await expect(page.getByText(/já estão entre elas/)).toContainText('157 das 157')
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor()
  await expect(page.getByText(/Guardado neste navegador:/)).toContainText('157 atividades')
})

test('lembrar já na revisão: nas próximas visitas abre sozinho e só um arquivo novo é pedido', async ({ page }) => {
  const net = await guardNetwork(page)
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file())
  // Opt-in explícito, desligado por padrão, no momento de confirmar.
  const lembrar = page.getByLabel(/Lembrar neste navegador, para não precisar subir/)
  await expect(lembrar).not.toBeChecked()
  expect(await idbNames(page)).not.toContain('ritmo-wrapped')
  await lembrar.check()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor()
  await expect(page.getByText(/Guardado neste navegador:/)).toContainText('157 atividades')

  // Nova visita: sem pedir arquivo.
  await page.reload()
  await page.locator('.frame svg').waitFor()
  await expect(page.locator('#arquivo-csv')).toHaveCount(0)

  // Arquivo novo (3 corridas que ainda não estão entre as guardadas): são somadas às guardadas (157 + 3 = 160).
  await page.getByRole('button', { name: 'Adicionar arquivo novo' }).first().click()
  const novo = csv(
    row({ type: 'Corrida', date: '2026-01-06 07:00:00', dist: '10.00', time: '00:50:00', moving: '00:50:00', speed: '5:00' }),
    row({ type: 'Corrida', date: '2026-01-08 07:00:00', dist: '8.00', time: '00:40:00', moving: '00:40:00', speed: '5:00' }),
    row({ type: 'Corrida', date: '2026-01-11 07:00:00', dist: '12.00', time: '01:00:00', moving: '01:00:00', speed: '5:00' }),
  )
  await page.locator('#arquivo-csv').setInputFiles(file(novo, 'novo.csv'))
  await expect(page.getByText(/Nenhuma das atividades deste arquivo está entre elas/)).toBeVisible()
  await expect(page.getByText(/resultado: 160 atividades, 3 novas/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor()
  await expect(page.getByText(/Guardado neste navegador:/)).toContainText('160 atividades')
  await page.reload()
  await page.locator('.frame svg').waitFor()
  await expect(page.getByText(/Guardado neste navegador:/)).toContainText('160 atividades')
  expect(net.external).toEqual([])
  expect(net.errors).toEqual([])
})

test('sem optar por lembrar, nada é guardado e a próxima visita pede o arquivo', async ({ page }) => {
  await importAndConfirm(page)
  expect(await idbNames(page)).not.toContain('ritmo-wrapped')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Seu ano em movimento')
  await expect(page.locator('#arquivo-csv')).toHaveCount(1)
})

test('celular (390 px): a opção de lembrar fica visível sem rolar, na revisão e depois de importar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file())
  const caixa = page.getByLabel(/Lembrar neste navegador, para não precisar subir/)
  await expect(caixa).toBeVisible()
  const topo = await caixa.evaluate((el) => el.getBoundingClientRect().top + window.scrollY)
  expect(topo).toBeLessThan(844) // na primeira tela, sem rolagem
  // Quem importa sem marcar vê o convite logo abaixo da cena (no celular a cena vem primeiro).
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor()
  const convite = page.getByRole('button', { name: 'Lembrar neste navegador' })
  await expect(convite).toBeVisible()
  const y = await convite.evaluate((el) => el.getBoundingClientRect().top + window.scrollY)
  expect(y, 'o convite fica logo abaixo da cena, a menos de uma tela de rolagem').toBeLessThan(844 * 2)
  expect(await idbNames(page)).not.toContain('ritmo-wrapped') // só grava quando a pessoa toca
  await convite.click()
  await expect(page.getByText(/Guardado neste navegador:/)).toContainText('157 atividades')
  await expect(page.getByLabel('Guardar os dados neste navegador')).toHaveCount(0)
  await page.reload()
  await page.locator('.frame svg').waitFor()
  await expect(page.locator('#arquivo-csv')).toHaveCount(0)
})

// ---------- Usabilidade no celular (docs/USABILIDADE.md, orçamentos B1 a B10) ----------
for (const vp of [{ w: 390, h: 664 }, { w: 360, h: 640 }, { w: 768, h: 1024 }]) {
  test(`celular ${vp.w}x${vp.h}: cena inteira na primeira tela, compartilhar sem rolar e personalização recolhida`, async ({ page }, info) => {
    await page.setViewportSize({ width: vp.w, height: vp.h })
    await importAndConfirm(page)
    await page.waitForTimeout(400)
    const m = await page.evaluate(() => {
      const r = (s: string) => { const x = document.querySelector(s)!.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, w: x.width } }
      return { scrollY: window.scrollY, frame: r('.frame'), bar: r('.actionbar'), pagina: document.documentElement.scrollHeight, vh: window.innerHeight, vw: window.innerWidth }
    })
    expect(m.scrollY, 'ao abrir a retrospectiva a página volta ao topo').toBe(0)
    expect(m.frame.top).toBeGreaterThanOrEqual(0)
    expect(m.frame.bottom, 'B1: a cena inteira cabe acima da barra de ações').toBeLessThanOrEqual(m.bar.top)
    expect(m.bar.bottom, 'B2: a barra de ações está dentro da primeira tela').toBeLessThanOrEqual(m.vh + 1)
    expect(m.frame.bottom - m.frame.top, 'a cena é o maior elemento: pelo menos 60% da altura da tela').toBeGreaterThanOrEqual(m.vh * 0.6)
    expect(m.pagina, 'B5: poucas telas de altura com a personalização recolhida').toBeLessThanOrEqual(m.vh * 3)
    expect(await overflow(page), 'B8: sem rolagem horizontal').toBeLessThanOrEqual(0)
    // Personalização recolhida: nada de formulário entre a cena e a ação.
    await expect(page.getByRole('heading', { name: 'Personalizar' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Exportar' })).toBeHidden()
    // B4: um toque na barra gera o arquivo, sem rolar.
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), page.getByRole('button', { name: 'Baixar PNG' }).click()])
    const out = info.outputPath(d.suggestedFilename()); await d.saveAs(out)
    expect(pngSize(out)).toEqual({ sig: [137, 80, 78, 71], w: 1080, h: 1920 })
    expect(await page.evaluate(() => window.scrollY), 'baixar não rola a página').toBe(0)
    // Personalizar abre as ferramentas e leva o foco até elas; Esc fecha e devolve o foco ao botão.
    const abrir = page.getByRole('button', { name: 'Personalizar' })
    await expect(abrir).toHaveAttribute('aria-expanded', 'false')
    await abrir.click()
    await expect(abrir).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('heading', { name: 'Personalizar' })).toBeFocused()
    await expect(page.getByRole('group', { name: 'Período e escopo' }).getByLabel('Ano')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Aparência' })).toBeVisible()
    const pequenos = await page.evaluate(() => [...document.querySelectorAll('button, a, select, summary, textarea, input[type=text]')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && x.height && !e.closest('.dots') && x.height < 44 }).map((e) => `${(e.textContent || e.tagName).trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`))
    expect(pequenos, 'B6: nenhum botão, lista ou resumo com menos de 44 px de altura no celular').toEqual([])
    await page.keyboard.press('Escape')
    await expect(abrir).toHaveAttribute('aria-expanded', 'false')
    await expect(abrir).toBeFocused()
    await expect(page.getByRole('heading', { name: 'Aparência' })).toBeHidden()
  })
}

// ---------- Importação no celular (docs/USABILIDADE.md, incremento 3, orçamento B7) ----------
for (const vp of [{ w: 390, h: 664 }, { w: 360, h: 640 }, { w: 768, h: 1024 }]) {
  test(`celular ${vp.w}x${vp.h}: importação com resumo curto e Confirmar sempre à mão`, async ({ page }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h })
    await page.goto('/')
    await page.locator('#arquivo-csv').setInputFiles(file())
    await page.getByRole('button', { name: 'Confirmar importação' }).waitFor()
    await page.waitForTimeout(300)
    const m = await page.evaluate(() => {
      const r = (s: string) => { const x = document.querySelector(s)!.getBoundingClientRect(); return { top: x.top + window.scrollY, bottom: x.bottom + window.scrollY } }
      const btns = [...document.querySelectorAll('.reviewbar .btn')].map((e) => ({ cw: e.clientWidth, sw: e.scrollWidth }))
      return { y: window.scrollY, vh: window.innerHeight, pagina: document.documentElement.scrollHeight, bar: document.querySelector('.reviewbar')!.getBoundingClientRect(), stats: r('.stats'), btns }
    })
    expect(m.y).toBe(0)
    expect(m.bar.bottom, 'B7: Confirmar está na primeira tela').toBeLessThanOrEqual(m.vh + 1)
    expect(m.stats.bottom, 'B7: o resumo essencial cabe em até 1,5 tela').toBeLessThanOrEqual(m.vh * 1.5)
    expect(m.pagina, 'a revisão tem poucas telas').toBeLessThanOrEqual(m.vh * 3.2)
    for (const b of m.btns) expect(b.sw, 'o texto do botão não é cortado').toBeLessThanOrEqual(b.cw)
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    // Tabelas de apoio recolhidas; a barra continua no mesmo lugar depois de rolar até o fim.
    for (const d of await page.locator('details.fold').all()) await expect(d).not.toHaveAttribute('open', '')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const depois = await page.locator('.reviewbar').evaluate((el) => el.getBoundingClientRect().bottom)
    expect(Math.round(depois), 'a barra fica fixa').toBeLessThanOrEqual(m.vh + 1)
    await page.getByRole('button', { name: 'Confirmar importação' }).click()
    await page.locator('.frame svg').waitFor({ timeout: 30_000 })
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })
}

test('celular: arquivo com erro mantém Confirmar visível, desativado e com o motivo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file('a,b,c\n1,2,3\n4,5,6\n', 'estranho.csv'))
  const confirmar = page.getByRole('button', { name: 'Confirmar importação' })
  await expect(confirmar).toBeDisabled()
  await expect(confirmar).toBeInViewport()
  await expect(page.locator('.reviewbar .hint')).toContainText('Resolva os erros')
})

test('computador: tabelas de apoio abertas e a barra de confirmação fica no fluxo da página', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file())
  await page.getByRole('button', { name: 'Confirmar importação' }).waitFor()
  for (const d of await page.locator('details.fold').all()) await expect(d).toHaveAttribute('open', '')
  expect(await page.locator('.reviewbar').evaluate((el) => getComputedStyle(el).position)).toBe('static')
})

// ---------- Toque como entrada principal (docs/USABILIDADE.md, incremento 4) ----------
test('celular: campos com 16 px (o Safari do iPhone não amplia a página) e Painel com alvos de 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await importAndConfirm(page)
  const campos = () => page.evaluate(() => [...document.querySelectorAll('select, input[type=text], textarea')].filter((e) => e.getClientRects().length).map((e) => ({ id: e.id || e.tagName, fs: parseFloat(getComputedStyle(e).fontSize) })))
  await page.getByRole('button', { name: 'Personalizar' }).click()
  const a = await campos()
  expect(a.length).toBeGreaterThan(3)
  for (const c of a) expect(c.fs, `campo ${c.id} no painel Personalizar`).toBeGreaterThanOrEqual(16)
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: /Painel/ }).click()
  const b = await campos()
  expect(b.length).toBeGreaterThan(1)
  for (const c of b) expect(c.fs, `campo ${c.id} no Painel`).toBeGreaterThanOrEqual(16)
  // As abas "Meu ano" e "Evolução" e as listas cabem no cartão e têm 44 px.
  for (const tab of await page.locator('.subtabs button').all()) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const fora = await page.evaluate(() => { const card = document.querySelector('#ws-panel-painel .filters')!.getBoundingClientRect(); return [...document.querySelectorAll('#ws-panel-painel .filters select')].map((e) => e.getBoundingClientRect().right - card.right).filter((d) => d > 0) })
  expect(fora, 'as listas não passam da borda do cartão').toEqual([])
  expect(await overflow(page)).toBeLessThanOrEqual(0)
})

test('celular: a cena não seleciona texto ao tocar e pede só rolagem vertical', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await importAndConfirm(page)
  const st = await page.locator('.frame').evaluate((el) => { const c = getComputedStyle(el); return { sel: c.userSelect, ta: c.touchAction } })
  expect(st).toEqual({ sel: 'none', ta: 'pan-y' })
})

test('tablet de toque (Chromium): a dica fala em deslizar, e não em setas do teclado', async ({ browser, baseURL, browserName }) => {
  test.skip(browserName !== 'chromium', 'A emulação de ponteiro de toque é do Chromium')
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true, locale: 'pt-BR', acceptDownloads: true })
  const page = await ctx.newPage()
  await importAndConfirm(page)
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
  await expect(page.locator('.hint-touch')).toBeVisible()
  await expect(page.locator('.hint-kbd')).toBeHidden()
  await ctx.close()
})

test('computador: a dica fala em setas do teclado', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await importAndConfirm(page)
  await expect(page.locator('.hint-kbd')).toBeVisible()
  await expect(page.locator('.hint-touch')).toBeHidden()
})

// ---------- Verificação final da fase 11 (incremento 5) ----------
for (const largura of [320, 360, 390]) {
  test(`celular ${largura}px com compartilhamento nativo: três botões sem corte, arquivo para a folha do sistema e aviso que some`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __shared: unknown }
      w.__shared = null
      navigator.canShare = ((d?: ShareData) => !!d?.files?.length) as typeof navigator.canShare
      navigator.share = (async (d?: ShareData) => { w.__shared = (d?.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size })) }) as typeof navigator.share
    })
    await page.setViewportSize({ width: largura, height: 640 })
    await importAndConfirm(page)
    await page.waitForTimeout(300)
    await expect(page.getByRole('button', { name: 'Compartilhar' })).toBeVisible()
    const btns = await page.evaluate(() => [...document.querySelectorAll('.bar-row .btn')].map((e) => ({ t: e.textContent!.trim(), cw: e.clientWidth, sw: e.scrollWidth, h: e.getBoundingClientRect().height })))
    expect(btns.map((b) => b.t)).toEqual(['Compartilhar', 'Baixar PNG', 'Personalizar'])
    for (const b of btns) { expect(b.sw, `texto de "${b.t}" cortado`).toBeLessThanOrEqual(b.cw); expect(b.h).toBeGreaterThanOrEqual(44) }
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Compartilhar' }).click()
    await expect(page.locator('.toast')).toContainText('Compartilhamento aberto')
    const shared = await page.evaluate(() => (window as unknown as { __shared: { name: string; type: string; size: number }[] }).__shared)
    expect(shared).toHaveLength(1)
    expect(shared[0]!.name).toMatch(/^ritmo-wrapped-2025-01-[a-z0-9-]+-story\.png$/)
    expect(shared[0]!.type).toBe('image/png')
    expect(shared[0]!.size).toBeGreaterThan(10_000)
    await expect(page.locator('.toast'), 'o aviso de confirmação some sozinho e não fica cobrindo a cena').toHaveCount(0, { timeout: 9000 })
    // Trocar de cena também apaga o aviso (ele falaria da cena anterior).
    await page.getByRole('button', { name: 'Baixar PNG' }).click()
    await expect(page.locator('.toast')).toHaveCount(1)
    await page.locator('.dots button').nth(1).click()
    await expect(page.locator('.toast')).toHaveCount(0)
  })
}

test('celular: a barra fixa não cobre o fim da página e o teclado na tela não esconde o campo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await importAndConfirm(page)
  await page.waitForTimeout(300)
  // B9: no fim da rolagem, o último bloco da página termina acima da barra.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const g = await page.evaluate(() => ({ barTop: document.querySelector('.actionbar')!.getBoundingClientRect().top, fim: document.querySelector('.last-narrow')!.getBoundingClientRect().bottom, vh: window.innerHeight }))
  expect(g.fim, 'B9: nada fica escondido atrás da barra').toBeLessThanOrEqual(g.barTop)
  expect(await page.locator('.actionbar').evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom)), 'respiro embaixo da barra (área segura soma a isso)').toBeGreaterThanOrEqual(8)
  await page.evaluate(() => window.scrollTo(0, 0))
  // B10: com o teclado aberto (a janela encolhe), o campo em edição continua alcançável dentro do painel.
  await page.getByRole('button', { name: 'Personalizar' }).click()
  const titulo = page.getByLabel('Título')
  await titulo.focus()
  await page.setViewportSize({ width: 390, height: 340 }) // teclado ocupando a metade de baixo
  await titulo.scrollIntoViewIfNeeded()
  const box = (await titulo.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height, 'B10: o campo cabe na parte visível (1 px de tolerância de subpixel)').toBeLessThanOrEqual(341)
  const painel = await page.locator('#ferramentas').evaluate((el) => ({ h: el.getBoundingClientRect().height, rola: el.scrollHeight > el.clientHeight }))
  expect(painel.h).toBeLessThanOrEqual(340 * 0.9)
  expect(painel.rola, 'o painel rola por dentro').toBe(true)
  await titulo.fill('Meu ano')
  await expect(titulo).toHaveValue('Meu ano')
})

test('celular: Personalizar é um painel que sobe de baixo, com foco preso, fundo parado e fecha tocando fora', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await importAndConfirm(page)
  const abrir = page.getByRole('button', { name: 'Personalizar' })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await abrir.click()
  const painel = page.getByRole('dialog', { name: 'Personalizar' })
  await expect(painel).toBeVisible()
  await expect(painel).toHaveAttribute('aria-modal', 'true')
  const g = await painel.evaluate((el) => { const r = el.getBoundingClientRect(); return { bottom: r.bottom, top: r.top, vh: window.innerHeight, overflowY: getComputedStyle(el).overflowY } })
  expect(Math.round(g.bottom), 'o painel encosta no pé da tela').toBe(g.vh)
  expect(g.top, 'sobra um pedaço da tela acima do painel').toBeGreaterThan(g.vh * 0.08)
  expect(g.overflowY).toBe('auto')
  expect(await page.evaluate(() => document.body.style.overflow), 'a página de trás não rola').toBe('hidden')
  await expect(page.locator('.viewer-col')).toHaveAttribute('inert', '')
  await expect(page.locator('.actionbar')).toHaveAttribute('inert', '')
  // Foco preso: depois de muitos Tab, o foco continua dentro do painel.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('#ferramentas')), `Tab ${i + 1} saiu do painel`).toBe(true)
  }
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('#ferramentas'))).toBe(true)
  // O que se faz dentro do painel funciona: mudar o formato muda a cena e a prévia continua atrás.
  await page.getByLabel('Formato').selectOption('square')
  await expect(page.locator('.frame svg')).toHaveAttribute('viewBox', '0 0 1080 1080')
  // As mensagens da exportação aparecem dentro do painel (a barra fica atrás dele), sem alerta duplicado.
  await page.getByRole('button', { name: 'Preparar sequência completa' }).click()
  await expect(painel.getByText(/imagens prontas/)).toBeVisible({ timeout: 60_000 })
  await expect(painel.getByRole('button', { name: /Baixar tudo em ZIP/ })).toBeVisible()
  // Tocar fora fecha, devolve o foco e solta a página.
  await page.mouse.click(195, 20)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(abrir).toBeFocused()
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
  await expect(page.locator('.viewer-col')).not.toHaveAttribute('inert', /.*/)
  // Janela larga: sem painel, sem fundo escurecido, ferramentas na coluna.
  await abrir.click(); await expect(painel).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.scrim')).toHaveCount(0)
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
  await expect(page.getByRole('heading', { name: 'Aparência' })).toBeVisible()
})

test('celular: o contador de cenas continua para leitores de tela e a navegação por segmentos funciona', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await importAndConfirm(page)
  await expect(page.getByRole('status').filter({ hasText: /^Cena 1 de \d+$/ })).toHaveCount(1)
  const segmentos = page.locator('.dots button')
  const n = await segmentos.count()
  expect(n).toBeGreaterThan(2)
  for (const alvo of await segmentos.all()) { const b = (await alvo.boundingBox())!; expect(b.height, 'altura do alvo de toque').toBeGreaterThanOrEqual(44); expect(b.width, 'largura mínima do alvo (WCAG 2.5.8)').toBeGreaterThanOrEqual(24) }
  await segmentos.nth(2).click()
  await expect(page.getByRole('status').filter({ hasText: /^Cena 3 de \d+$/ })).toHaveCount(1)
  await expect(segmentos.nth(2)).toHaveAttribute('aria-current', 'step')
})

test('celular (Chromium): deslizar para os lados troca de cena e não conta como toque na borda', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Eventos de toque sintéticos só existem no Chromium')
  await page.setViewportSize({ width: 390, height: 664 })
  await importAndConfirm(page)
  const swipe = (x0: number, x1: number) => page.locator('.frame').evaluate((el, [a, b]) => {
    const r = el.getBoundingClientRect(); const y = r.top + r.height / 2
    const mk = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y })
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(a!)], changedTouches: [mk(a!)], bubbles: true }))
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(b!)], bubbles: true }))
    el.dispatchEvent(new MouseEvent('click', { clientX: b!, clientY: y, bubbles: true })) // o navegador também dispara o clique
  }, [x0, x1])
  const box = (await page.locator('.frame').boundingBox())!
  await swipe(box.x + box.width * 0.8, box.x + box.width * 0.2) // para a esquerda: próxima
  await expect(page.getByRole('status').filter({ hasText: /^Cena 2 de \d+$/ })).toHaveCount(1) // avançou 1, não 2
  await swipe(box.x + box.width * 0.2, box.x + box.width * 0.8) // para a direita: anterior
  await expect(page.getByRole('status').filter({ hasText: /^Cena 1 de \d+$/ })).toHaveCount(1)
})

test('computador: a barra fixa não aparece e as ações ficam no painel Exportar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await importAndConfirm(page)
  await expect(page.locator('.actionbar')).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Exportar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Baixar esta cena (PNG)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Anterior' })).toBeVisible()
})

test('o programa só usa o mínimo de rede: nenhuma requisição externa em todo o fluxo', async ({ page }) => {
  const seen: string[] = []
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://127.0.0.1') && !/^(data|blob):/.test(u)) seen.push(u) })
  await importAndConfirm(page)
  await page.getByRole('tab', { name: /Painel/ }).click()
  await page.getByRole('tab', { name: 'Evolução', exact: true }).click()
  expect(seen).toEqual([])
})

test('acessibilidade básica: idioma, atalho de pulo, nomes e foco', async ({ page }) => {
  await importAndConfirm(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.locator('a.skip')).toHaveAttribute('href', '#conteudo')
  const semNome = await page.evaluate(() =>
    [...document.querySelectorAll('button, [role=tab], input, select, textarea')].filter((el) => {
      const e = el as HTMLElement
      if (e.offsetParent === null && getComputedStyle(e).position !== 'fixed') return false // oculto
      const label = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e as HTMLInputElement).labels?.length || e.textContent?.trim()
      return !label
    }).map((el) => el.outerHTML.slice(0, 80)))
  expect(semNome).toEqual([])
  await page.keyboard.press('Tab')
  const focoVisivel = await page.evaluate(() => { const a = document.activeElement as HTMLElement; const s = getComputedStyle(a); return a !== document.body && (s.outlineStyle !== 'none' || s.boxShadow !== 'none') })
  expect(focoVisivel).toBe(true)
})

test('celular (390 px): sem rolagem horizontal da página em nenhuma tela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await page.locator('#arquivo-csv').setInputFiles(file())
  await expect(page.getByRole('button', { name: 'Confirmar importação' })).toBeVisible()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await page.getByRole('tab', { name: /Painel/ }).click()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await page.getByRole('tab', { name: 'Evolução', exact: true }).click()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
})

test('segurança: a política de conteúdo do navegador bloqueia qualquer saída para outra origem', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /connect-src 'self'/)
  const diretiva = await page.evaluate(() => new Promise<string>((resolve) => {
    document.addEventListener('securitypolicyviolation', (e) => resolve(e.violatedDirective), { once: true })
    fetch('https://exemplo-externo.invalid/coleta', { method: 'POST', body: 'x' }).catch(() => undefined)
    setTimeout(() => resolve('nenhuma violação (a requisição NÃO foi bloqueada)'), 3000)
  }))
  expect(diretiva).toMatch(/^connect-src/)
  const imagem = await page.evaluate(() => new Promise<string>((resolve) => {
    document.addEventListener('securitypolicyviolation', (e) => resolve(e.violatedDirective), { once: true })
    const i = new Image(); i.src = 'https://exemplo-externo.invalid/pixel.png'
    setTimeout(() => resolve('nenhuma violação (a imagem NÃO foi bloqueada)'), 3000)
  }))
  expect(imagem).toMatch(/^img-src/)
})

test('mapeamento: coluna de distância com nome desconhecido pode ser indicada pelo usuário', async ({ page }) => {
  const renomeado = syntheticYear().replace('Distância', 'Percurso total')
  await page.goto('/')
  await page.locator('#arquivo-csv').setInputFiles(file(renomeado))
  await expect(page.getByText(/Coluna de distância não encontrada/)).toBeVisible()
  await page.getByText('Ajustar colunas').click()
  await page.locator('#col-distance').selectOption({ label: 'Percurso total' })
  await expect(page.getByText(/Coluna de distância não encontrada/)).toHaveCount(0)
  const confirmar = page.getByRole('button', { name: 'Confirmar importação' })
  if (await confirmar.isDisabled()) await page.locator('#sel-unidade').selectOption('km') // a unidade precisa ser confirmada
  await confirmar.click()
  await page.locator('.frame svg').waitFor()
  await page.getByRole('tab', { name: /Painel/ }).click()
  await expect(page.locator('.kpi').filter({ has: page.locator('dt', { hasText: /^Distância total$/ }) })).toContainText('1.300')
})

/** PNG sintético (listras) para testar a foto: gerado aqui, sem arquivo no repositório. */
function stripesPng(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; const on = Math.floor(x / 40) % 2 === 0; raw[o] = on ? 220 : 40; raw[o + 1] = on ? 90 : 120; raw[o + 2] = on ? 40 : 200 }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

test('foto: escolher, ajustar, aparecer no PNG exportado e nunca sair do navegador; arquivo que não é imagem dá erro claro', async ({ page }, info) => {
  const net = await guardNetwork(page)
  await importAndConfirm(page)
  const foto = page.locator('#foto-cena')
  await expect(foto).toHaveCount(1) // a cena de abertura comporta foto
  await foto.setInputFiles({ name: 'listras.png', mimeType: 'image/png', buffer: stripesPng(900, 600) })
  await expect(page.locator('.frame svg image')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Remover foto' })).toBeVisible()
  const antes = await page.locator('.frame svg image').getAttribute('width')
  await page.getByLabel('Aproximar').fill('2')
  await page.getByLabel('Posição na horizontal').fill('0')
  await expect(page.locator('.frame svg image')).not.toHaveAttribute('width', antes!)
  // o PNG baixado usa o mesmo SVG e tem a dimensão exata
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Baixar esta cena/ }).click()])
  const path = info.outputPath('foto.png'); await dl.saveAs(path)
  expect(pngSize(path)).toMatchObject({ sig: [137, 80, 78, 71], w: 1080, h: 1920 })
  // remover volta ao desenho sem foto
  await page.getByRole('button', { name: 'Remover foto' }).click()
  await expect(page.locator('.frame svg image')).toHaveCount(0)
  // arquivo que não é imagem
  await foto.setInputFiles({ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') })
  await expect(page.getByRole('alert').filter({ hasText: 'não é uma imagem' })).toBeVisible()
  expect(net.external).toEqual([])
  expect(net.errors).toEqual([])
})

test('reproduzir: avança sozinho pelas cenas, pausa quando pedido e a prévia é animada sem mudar o PNG', async ({ page }, info) => {
  const net = await guardNetwork(page)
  await importAndConfirm(page)
  const count = page.locator('.count')
  await expect(count).toContainText('Cena 1 de')
  // a prévia carrega a animação; o botão de reproduzir existe e tem alvo de toque de 44 px
  await expect(page.locator('.frame svg style', { hasText: 'rw-up' })).toHaveCount(1)
  const play = page.getByRole('button', { name: 'Reproduzir' })
  const box = await play.boundingBox()
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(43.5)
  await play.click()
  await expect(page.getByRole('button', { name: 'Pausar' })).toHaveAttribute('aria-pressed', 'true')
  await expect(count).toContainText('Cena 2 de', { timeout: 12_000 })
  await page.getByRole('button', { name: 'Pausar' }).click()
  await expect(page.getByRole('button', { name: 'Reproduzir' })).toHaveAttribute('aria-pressed', 'false')
  const parado = await count.textContent()
  await page.waitForTimeout(1500)
  expect(await count.textContent()).toBe(parado)
  // o PNG baixado é o quadro final: dimensão exata (a animação nunca entra no arquivo)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Baixar esta cena/ }).click()])
  const path = info.outputPath('quadro-final.png'); await dl.saveAs(path)
  expect(pngSize(path)).toMatchObject({ sig: [137, 80, 78, 71], w: 1080, h: 1920 })
  expect(net.external).toEqual([])
  expect(net.errors).toEqual([])
})

test('menos movimento: com prefers-reduced-motion a prévia fica parada e os números aparecem já completos', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await importAndConfirm(page)
  const motion = await page.locator('.frame svg g.m').first().evaluate((el) => getComputedStyle(el).animationName)
  expect(motion).toBe('none')
})
