import type { Scene } from '../../design/scenes'
import { pngSize } from './files'

/**
 * Rasteriza o MESMO SVG da prévia em PNG, no tamanho exato (somente navegador).
 * As fontes vão embutidas no próprio SVG, então não dependem do documento.
 * Falha de forma explícita se a dimensão do arquivo gerado não for a esperada.
 */
export async function sceneToPng(scene: Pick<Scene, 'svg' | 'width' | 'height'>): Promise<Uint8Array> {
  const img = new Image()
  img.decoding = 'sync'
  const url = URL.createObjectURL(new Blob([scene.svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    img.src = url
    await img.decode()
    // Fontes embutidas em SVG-imagem carregam de forma assíncrona em alguns navegadores: desenha duas vezes.
    const canvas = document.createElement('canvas')
    canvas.width = scene.width
    canvas.height = scene.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível criar a área de desenho.')
    ctx.drawImage(img, 0, 0, scene.width, scene.height)
    await new Promise((r) => setTimeout(r, 30))
    ctx.clearRect(0, 0, scene.width, scene.height)
    ctx.drawImage(img, 0, 0, scene.width, scene.height)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
    if (!blob) throw new Error('O navegador não conseguiu gerar o PNG.')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const size = pngSize(bytes)
    if (!size || size.width !== scene.width || size.height !== scene.height) {
      throw new Error(`O PNG saiu com ${size ? `${size.width}×${size.height}` : 'formato inválido'}; esperado ${scene.width}×${scene.height}.`)
    }
    return bytes
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Dispara o download de um arquivo gerado no próprio navegador (nada é enviado a servidores). */
export function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
