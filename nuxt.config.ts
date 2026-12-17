// Ritmo Wrapped: app local-first, sem SSR (todo processamento ocorre no navegador).

/**
 * Política de Segurança de Conteúdo, só na versão publicada (o servidor de desenvolvimento precisa de WebSocket).
 * Faz o NAVEGADOR impor a promessa de privacidade: nenhuma requisição (fetch, XHR, imagem, formulário, WebSocket)
 * pode sair para outra origem. 'unsafe-inline' em script/estilo existe porque o Nuxt injeta o bootstrap inline;
 * a proteção contra envio de dados está em connect-src, img-src, form-action e default-src.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  ssr: false,
  devtools: { enabled: false },
  telemetry: false,
  typescript: { strict: true },
  css: ['~/assets/css/tokens.css', '~/assets/css/main.css'],
  app: {
    head: {
      meta: process.env.NODE_ENV === 'production' ? [{ 'http-equiv': 'Content-Security-Policy', content: CSP }] : [],
    },
  },
})
