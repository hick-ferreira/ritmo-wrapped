/**
 * Separador tolerante para linhas com aspas não escapadas (o Garmin exporta títulos como
 * `Fartlek 45" - 2' leve` sem escapar a aspa). Regra: dentro de um campo entre aspas,
 * uma aspa só FECHA o campo se for seguida pelo separador ou pelo fim da linha;
 * caso contrário é texto literal. Só é usado em linhas que o parser padrão não conseguiu
 * encaixar no número de colunas do cabeçalho.
 */
export function lenientSplit(line: string, delimiter: string): string[] {
  const out: string[] = []
  let i = 0
  const n = line.length
  while (i <= n) {
    if (line[i] === '"') {
      let j = i + 1
      let value = ''
      for (; j < n; j++) {
        if (line[j] === '"') {
          const next = line[j + 1]
          if (next === undefined || next === delimiter) break // fecha
          if (next === '"' && line[j + 2] !== undefined && line[j + 2] !== delimiter) { value += '"'; j++; continue } // "" escapado
          value += '"' // literal
        } else value += line[j]
      }
      out.push(value)
      i = j + 2 // pula aspa de fechamento e separador
      if (j >= n) break
    } else {
      const end = line.indexOf(delimiter, i)
      if (end === -1) { out.push(line.slice(i)); break }
      out.push(line.slice(i, end))
      i = end + 1
      if (i === n) { out.push(''); break }
    }
  }
  return out
}
