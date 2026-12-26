// Conferência de geometria das cenas no navegador (fontes reais embutidas).
// Uso: node scripts/qa/build.mjs <pasta>/qa.js && node scripts/qa/run.mjs <pasta>/qa.js
// Para cada cena × formato × paleta × variante: texto dentro das margens de segurança, sem sobreposição de
// textos, formas dentro da arte e sem aviso de overflow. Dados 100% sintéticos (dev/qaFixtures.ts).
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const bundle = process.argv[2]
if (!bundle) { console.error('Informe o caminho do qa.js gerado por scripts/qa/build.mjs'); process.exit(2) }
const code = await readFile(bundle, 'utf8')
const browser = await chromium.launch()
const page = await (await browser.newContext()).newPage()
await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"></body>')
await page.addScriptTag({ content: code })

const result = await page.evaluate(async () => {
  const QA = window.QA
  const items = await QA.build()
  const problems = []
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:0;top:0'
  document.body.appendChild(host)
  const SAFE = QA.FORMATS
  for (const it of items) {
    host.innerHTML = it.svg
    const svg = host.querySelector('svg')
    const f = SAFE[it.format]
    const { width: W, height: H, safe } = f
    const bad = (msg) => problems.push(`${it.key}: ${msg}`)
    if (it.overflow) bad('overflow declarado pelo renderizador')
    const boxes = []
    for (const t of svg.querySelectorAll('text')) {
      const s = t.textContent.trim()
      if (!s) continue
      const b = t.getBBox()
      boxes.push({ s, x: b.x, y: b.y, w: b.width, h: b.height })
      const tol = 6
      if (b.x < safe.left - tol || b.x + b.width > W - safe.right + tol) bad(`texto fora das margens laterais: "${s.slice(0, 40)}" (${Math.round(b.x)}–${Math.round(b.x + b.width)})`)
      if (b.y < safe.top - tol || b.y + b.height > H - safe.bottom + tol) bad(`texto fora das margens verticais: "${s.slice(0, 40)}" (${Math.round(b.y)}–${Math.round(b.y + b.height)})`)
    }
    // Sobreposição de textos (a altura da caixa do SVG inclui o entrelinha; usa só o miolo para evitar falso positivo).
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.h * 0.8, b.y + b.h * 0.8) - Math.max(a.y + a.h * 0.2, b.y + b.h * 0.2)
      if (ox > 4 && oy > 4) bad(`textos sobrepostos: "${a.s.slice(0, 24)}" e "${b.s.slice(0, 24)}"`)
    }
    for (const el of svg.querySelectorAll('rect, circle, path')) {
      const b = el.getBBox()
      if (b.width >= W - 1 && b.height >= H - 1) continue // fundo
      if (b.x < -1 || b.y < -1 || b.x + b.width > W + 1 || b.y + b.height > H + 1) bad(`forma fora da arte: <${el.tagName}>`)
    }
  }
  host.remove()
  return { total: items.length, problems }
})
await browser.close()
console.log(`cenas verificadas: ${result.total} · problemas: ${result.problems.length}`)
for (const p of result.problems.slice(0, 40)) console.log(' -', p)
process.exit(result.problems.length ? 1 : 0)
