import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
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
  await page.locator('input[type=file]').setInputFiles(file(text))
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
  await page.locator('input[type=file]').setInputFiles(file())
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
  await page.locator('input[type=file]').setInputFiles(file('a,b,c\n1,2,3\n4,5,6\n', 'estranho.csv'))
  await expect(page.getByRole('button', { name: 'Confirmar importação' })).toBeDisabled()
  await expect(page.locator('.msg.blocking, [role=alert]').first()).toBeVisible()
  await expect(page.locator('.frame')).toHaveCount(0)
})

test('arquivo vazio mostra erro compreensível em português', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(file('', 'vazio.csv'))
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
  await expect(page.locator('input[type=file]')).toHaveCount(0)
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
  await page.locator('input[type=file]').setInputFiles(file())
  await expect(page.getByText(/já estão entre elas/)).toContainText('157 das 157')
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await page.locator('.frame svg').waitFor()
  await expect(page.getByText(/Guardado neste navegador:/)).toContainText('157 atividades')
})

test('lembrar já na revisão: nas próximas visitas abre sozinho e só um arquivo novo é pedido', async ({ page }) => {
  const net = await guardNetwork(page)
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(file())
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
  await expect(page.locator('input[type=file]')).toHaveCount(0)

  // Arquivo novo (3 corridas que ainda não estão entre as guardadas): são somadas às guardadas (157 + 3 = 160).
  await page.getByRole('button', { name: 'Adicionar arquivo novo' }).first().click()
  const novo = csv(
    row({ type: 'Corrida', date: '2026-01-06 07:00:00', dist: '10.00', time: '00:50:00', moving: '00:50:00', speed: '5:00' }),
    row({ type: 'Corrida', date: '2026-01-08 07:00:00', dist: '8.00', time: '00:40:00', moving: '00:40:00', speed: '5:00' }),
    row({ type: 'Corrida', date: '2026-01-11 07:00:00', dist: '12.00', time: '01:00:00', moving: '01:00:00', speed: '5:00' }),
  )
  await page.locator('input[type=file]').setInputFiles(file(novo, 'novo.csv'))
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
  await expect(page.locator('input[type=file]')).toHaveCount(1)
})

test('celular (390 px): a opção de lembrar fica visível sem rolar, na revisão e depois de importar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(file())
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
  await expect(page.locator('input[type=file]')).toHaveCount(0)
})

// ---------- Usabilidade no celular (docs/USABILIDADE.md, orçamentos B1 a B10) ----------
for (const vp of [{ w: 390, h: 664 }, { w: 360, h: 640 }]) {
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
  await page.locator('input[type=file]').setInputFiles(file())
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
  await page.locator('input[type=file]').setInputFiles(file(renomeado))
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
