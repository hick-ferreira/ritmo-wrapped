import type { ScenePhoto } from '~/design/scenes/photo'

/**
 * Prepara a foto escolhida no próprio navegador: lê o arquivo, reduz para no máximo 1600 px no lado maior e a grava de novo
 * como JPEG. Ao redesenhar no canvas, a localização (GPS) e os demais metadados do arquivo original NÃO são levados adiante.
 * Nada é enviado: o resultado é um texto "data:" que fica só na memória da página.
 */
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024
const MAX_SIDE = 1600

export async function preparePhoto(file: File): Promise<Pick<ScenePhoto, 'dataUrl' | 'width' | 'height'>> {
  if (!file.type.startsWith('image/')) throw new Error('Esse arquivo não é uma imagem. Escolha uma foto em JPG, PNG ou WebP.')
  if (file.size > MAX_PHOTO_BYTES) throw new Error('A foto tem mais de 25 MB. Escolha uma menor.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file) // já respeita a orientação gravada na foto
  } catch {
    throw new Error('Não consegui abrir essa foto. Use JPG, PNG ou WebP (no iPhone, escolha a foto pelo seletor para ela vir em JPG).')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) { bitmap.close(); throw new Error('Este navegador não conseguiu preparar a foto.') }
  ctx.fillStyle = '#ffffff' // PNG com transparência vira fundo branco
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.86), width, height }
}
