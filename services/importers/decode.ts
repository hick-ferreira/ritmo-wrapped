export type Decoded = { text: string; encoding: 'utf-8' | 'windows-1252'; hadBom: boolean }

/** UTF-8 estrito; se falhar, recai explicitamente para Windows-1252. Remove BOM. */
export function decodeCsvBytes(bytes: ArrayBuffer | Uint8Array): Decoded {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let encoding: Decoded['encoding'] = 'utf-8'
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(u8)
  } catch {
    encoding = 'windows-1252'
    text = new TextDecoder('windows-1252', { ignoreBOM: true }).decode(u8)
  }
  const hadBom = text.charCodeAt(0) === 0xfeff
  return { text: hadBom ? text.slice(1) : text, encoding, hadBom }
}

/** Conta separadores candidatos na primeira linha, fora de aspas. */
export function detectDelimiter(text: string): { delimiter: string; confident: boolean } {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let inQuotes = false
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break
    else if (!inQuotes && ch in counts) counts[ch]!++
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1])
  const [best, second] = [sorted[0]!, sorted[1]!]
  if (best[1] === 0) return { delimiter: ',', confident: false }
  return { delimiter: best[0], confident: best[1] > second[1] }
}
