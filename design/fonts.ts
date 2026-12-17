// Fontes locais (OFL), embutidas como data URL. Importação por Vite (`?inline`); só navegador/empacotador.
import display500 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-500-normal.woff2?inline'
import display600 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2?inline'
import display700 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2?inline'
import textVar from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?inline'

const face = (family: string, weight: string, src: string) =>
  `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};src:url(${src}) format('woff2')}`

/** CSS pronto para dentro do SVG (autocontido): a mesma fonte na prévia e no PNG. */
export const FONT_FACE_CSS = [
  face('RW Display', '500', display500), face('RW Display', '600', display600), face('RW Display', '700', display700),
  face('RW Text', '100 900', textVar),
].join('')

/** Registra as fontes no documento (necessário para medir texto com canvas) e espera carregar. */
export async function loadFonts(): Promise<void> {
  const defs: [string, string, string][] = [
    ['RW Display', '500', display500], ['RW Display', '600', display600], ['RW Display', '700', display700], ['RW Text', '100 900', textVar],
  ]
  for (const [family, weight, src] of defs) {
    const f = new FontFace(family, `url(${src})`, { weight, style: 'normal' })
    await f.load()
    document.fonts.add(f)
  }
}
