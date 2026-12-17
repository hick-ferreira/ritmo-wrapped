/**
 * Escritor ZIP mínimo, sem dependência: método "armazenado" (sem compressão; PNG já é comprimido),
 * CRC-32, nomes em UTF-8. Limitado ao ZIP clássico (até 65.535 arquivos e 4 GiB) e falha de forma explícita.
 */
export type ZipEntry = { name: string; data: Uint8Array }

const TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Data e hora no formato MS-DOS (ano mínimo 1980). */
function dosDateTime(d: Date): { time: number; date: number } {
  const y = Math.max(1980, d.getFullYear())
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

const enc = new TextEncoder()
const LIMIT = 0xffffffff

export function createZip(entries: readonly ZipEntry[], when: Date = new Date()): Uint8Array {
  if (entries.length === 0) throw new Error('O ZIP não pode ficar vazio.')
  if (entries.length > 0xfffe) throw new Error('Arquivos demais para um ZIP clássico.')
  const names = new Set<string>()
  const { time, date } = dosDateTime(when)

  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const e of entries) {
    if (!e.name || e.name.includes('/') || e.name.includes('\\') || e.name.includes('..')) throw new Error(`Nome de arquivo inválido: "${e.name}".`)
    if (names.has(e.name)) throw new Error(`Nome de arquivo repetido: "${e.name}".`)
    names.add(e.name)
    const name = enc.encode(e.name)
    if (e.data.length > LIMIT || offset > LIMIT) throw new Error('Arquivo grande demais para um ZIP clássico.')
    const crc = crc32(e.data)

    const lh = new DataView(new ArrayBuffer(30))
    lh.setUint32(0, 0x04034b50, true)
    lh.setUint16(4, 20, true) // versão necessária
    lh.setUint16(6, 0x0800, true) // bit 11: nome em UTF-8
    lh.setUint16(8, 0, true) // método 0 = armazenado
    lh.setUint16(10, time, true)
    lh.setUint16(12, date, true)
    lh.setUint32(14, crc, true)
    lh.setUint32(18, e.data.length, true)
    lh.setUint32(22, e.data.length, true)
    lh.setUint16(26, name.length, true)
    lh.setUint16(28, 0, true)
    locals.push(new Uint8Array(lh.buffer), name, e.data)

    const ch = new DataView(new ArrayBuffer(46))
    ch.setUint32(0, 0x02014b50, true)
    ch.setUint16(4, 20, true) // versão que criou
    ch.setUint16(6, 20, true)
    ch.setUint16(8, 0x0800, true)
    ch.setUint16(10, 0, true)
    ch.setUint16(12, time, true)
    ch.setUint16(14, date, true)
    ch.setUint32(16, crc, true)
    ch.setUint32(20, e.data.length, true)
    ch.setUint32(24, e.data.length, true)
    ch.setUint16(28, name.length, true)
    ch.setUint32(42, offset, true)
    centrals.push(new Uint8Array(ch.buffer), name)

    offset += 30 + name.length + e.data.length
  }
  const centralSize = centrals.reduce((n, p) => n + p.length, 0)
  if (offset + centralSize > LIMIT) throw new Error('ZIP grande demais para o formato clássico.')
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)

  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let pos = 0
  for (const p of parts) { out.set(p, pos); pos += p.length }
  return out
}
