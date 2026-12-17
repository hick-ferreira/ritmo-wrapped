import { describe, expect, it } from 'vitest'
import { crc32, createZip } from '../../services/export/zip'
import { pngName, pngSize, slug, zipName } from '../../services/export/files'

const enc = new TextEncoder()
const dec = new TextDecoder()

/** Leitor independente do ZIP (não reutiliza código do escritor) para validar a estrutura. */
function readZip(z: Uint8Array) {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength)
  const eocd = z.length - 22
  expect(v.getUint32(eocd, true)).toBe(0x06054b50)
  const count = v.getUint16(eocd + 10, true)
  expect(v.getUint16(eocd + 8, true)).toBe(count)
  const cdSize = v.getUint32(eocd + 12, true)
  const cdOff = v.getUint32(eocd + 16, true)
  expect(cdOff + cdSize).toBe(eocd) // diretório central termina exatamente no EOCD
  const out: { name: string; data: Uint8Array; crc: number; method: number; flags: number }[] = []
  let p = cdOff
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50)
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true)
    const crc = v.getUint32(p + 16, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true)
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true)
    const lho = v.getUint32(p + 42, true)
    const name = dec.decode(z.subarray(p + 46, p + 46 + nlen))
    expect(v.getUint32(lho, true)).toBe(0x04034b50)
    const lnlen = v.getUint16(lho + 26, true), lxlen = v.getUint16(lho + 28, true)
    expect(dec.decode(z.subarray(lho + 30, lho + 30 + lnlen))).toBe(name)
    expect(v.getUint32(lho + 14, true)).toBe(crc) // cabeçalho local e central concordam
    const start = lho + 30 + lnlen + lxlen
    expect(csize).toBe(usize)
    out.push({ name, data: z.subarray(start, start + usize), crc, method, flags })
    p += 46 + nlen + xlen + clen
  }
  return out
}

describe('CRC-32', () => {
  it('vetor de referência padrão', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
    expect(crc32(enc.encode('a'))).toBe(0xe8b7be43)
  })
})

describe('ZIP', () => {
  const files = [
    { name: 'a.png', data: Uint8Array.from([1, 2, 3, 4, 5]) },
    { name: 'ritmo-wrapped-2026-01-abertura-story.png', data: new Uint8Array(70000).map((_, i) => (i * 7) % 251) },
    { name: 'vazio.bin', data: new Uint8Array() },
  ]
  it('estrutura, offsets, método armazenado e CRC conferem', () => {
    const entries = readZip(createZip(files, new Date(2026, 11, 17, 10, 30, 20)))
    expect(entries.map((e) => e.name)).toEqual(files.map((f) => f.name))
    entries.forEach((e, i) => {
      expect(e.method).toBe(0)
      expect(e.flags & 0x0800).toBe(0x0800)
      expect([...e.data]).toEqual([...files[i]!.data])
      expect(e.crc).toBe(crc32(files[i]!.data))
    })
  })
  it('codifica data e hora MS-DOS', () => {
    const z = createZip([files[0]!], new Date(2026, 11, 17, 10, 30, 20))
    const v = new DataView(z.buffer)
    expect(v.getUint16(10, true)).toBe((10 << 11) | (30 << 5) | 10)
    expect(v.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 17)
  })
  it('recusa ZIP vazio, nomes repetidos e nomes com caminho', () => {
    expect(() => createZip([])).toThrow()
    expect(() => createZip([files[0]!, files[0]!])).toThrow(/repetido/)
    for (const name of ['../x.png', 'a/b.png', 'a\\b.png', '']) expect(() => createZip([{ name, data: new Uint8Array(1) }])).toThrow(/inválido/)
  })
  it('nome com acento sobrevive como UTF-8', () => {
    expect(readZip(createZip([{ name: 'ação.txt', data: enc.encode('x') }]))[0]!.name).toBe('ação.txt')
  })
})

describe('nomes de arquivo', () => {
  it('slug remove acentos e símbolos', () => {
    expect(slug('Maratona: 42,195 km!')).toBe('maratona-42-195-km')
    expect(slug('Ação & Reação')).toBe('acao-reacao')
    expect(slug('///')).toBe('')
  })
  it('PNG tem posição com zeros à esquerda, só ASCII seguro e extensão', () => {
    const n = pngName({ year: 2026, position: 3, total: 9, sceneId: 'longest-run', format: 'story' })
    expect(n).toBe('ritmo-wrapped-2026-03-longest-run-story.png')
    expect(pngName({ year: 2026, position: 7, total: 120, sceneId: 'x', format: 'feed' })).toBe('ritmo-wrapped-2026-007-x-feed.png')
    expect(n).toMatch(/^[a-z0-9.-]+$/)
  })
  it('ordenar por nome mantém a ordem da sequência', () => {
    const names = Array.from({ length: 12 }, (_, i) => pngName({ year: 2026, position: i + 1, total: 12, sceneId: 's', format: 'square' }))
    expect([...names].sort()).toEqual(names)
  })
  it('nome do ZIP', () => { expect(zipName(2026, 'story')).toBe('ritmo-wrapped-2026-story.zip') })
})

describe('leitura do cabeçalho PNG', () => {
  const png = (w: number, h: number) => {
    const b = new Uint8Array(33); const v = new DataView(b.buffer)
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); v.setUint32(8, 13); v.setUint32(12, 0x49484452); v.setUint32(16, w); v.setUint32(20, h)
    return b
  }
  it('lê as dimensões', () => { expect(pngSize(png(1080, 1920))).toEqual({ width: 1080, height: 1920 }) })
  it('rejeita lixo e arquivos curtos', () => {
    expect(pngSize(new Uint8Array(40))).toBeUndefined()
    expect(pngSize(new Uint8Array(5))).toBeUndefined()
    expect(pngSize(enc.encode('<svg></svg> não sou png, mas tenho mais de 24 bytes'))).toBeUndefined()
  })
})
