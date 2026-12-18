import { defineConfig } from '@playwright/test'

/**
 * Testes de ponta a ponta contra o site ESTÁTICO gerado (`npm run generate`), servido localmente.
 * Só dados sintéticos (tests/fixtures). Não usa o CSV pessoal nem a rede.
 * E2E_ROOT muda a pasta servida (padrão: .output/public). E2E_BROWSER escolhe o motor: chromium (padrão), webkit (Safari) ou firefox. Pare o `npm run dev` antes de gerar.
 */
const PORT = Number(process.env.E2E_PORT ?? 4173)
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { browserName: (process.env.E2E_BROWSER ?? 'chromium') as 'chromium' | 'webkit' | 'firefox', baseURL: `http://127.0.0.1:${PORT}`, acceptDownloads: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1280, height: 900 } },
  webServer: {
    command: `node tests/e2e/serve.mjs ${process.env.E2E_ROOT ?? '.output/public'} ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
