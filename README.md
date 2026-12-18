# Ritmo Wrapped — Harness para Claude Code

Harness de produto e desenvolvimento para criar uma aplicação local-first que importa o CSV do Garmin Connect e gera uma retrospectiva esportiva anual com cards compartilháveis.

## Como usar

1. Baixe e extraia `ritmo-wrapped-harness.zip`.
2. Copie o conteúdo da pasta para a raiz do seu projeto existente. Se o projeto estiver vazio, copie tudo para a nova pasta do projeto.
3. Preserve arquivos e configurações existentes; não substitua nada sem revisar.
4. Abra o terminal na raiz do projeto e execute `claude`.
5. Envie ao Claude Code:

   > Leia integralmente o `CLAUDE.md` e os documentos em `docs/`. Inspecione o repositório e comece pela Fase 0 do plano. Antes de alterar arquivos, informe a stack detectada e o plano. Implemente por etapas, rode testes e não invente dados ou resultados.

## O que este harness define

- `CLAUDE.md`: regras permanentes do agente e critérios de qualidade.
- `docs/PRODUCT_SPEC.md`: funcionalidades, jornadas e critérios de aceite.
- `docs/DATA_CONTRACT.md`: importação CSV, modelo interno, cálculos e integridade.
- `docs/VISUAL_SYSTEM.md`: direção visual, templates e exportação de cards.
- `docs/IMPLEMENTATION_PLAN.md`: plano incremental e definição de pronto.
- Status por fase e decisões pendentes: `docs/IMPLEMENTATION_PLAN.md`.
- `.claude/commands/validate.md`: comando reutilizável `/validate` para validar o projeto.

## Importante

Este pacote é um harness de especificação e execução, não uma aplicação já implementada. O Claude Code deve construir a aplicação no seu repositório. Não é necessário fornecer credenciais do Garmin. O MVP deve importar o CSV localmente, sem transmitir o arquivo a serviços externos.

A inspiração é o formato narrativo e a qualidade de compartilhamento de retrospectivas esportivas e musicais, sem copiar marcas, telas ou elementos proprietários do Strava ou Spotify.

---

## Desenvolvimento (estado atual: Fase 9 — retrospectiva, exportação, painel e armazenamento local opcional; a próxima é o portão final de qualidade)

**Stack:** Nuxt 3 (SPA, `ssr: false`) · Vue 3 · TypeScript · Vitest · Papa Parse (usado a partir da Fase 2).

### Instalação e comandos
```bash
npm install          # também executa `nuxt prepare`
npm test             # testes unitários (Vitest)
npm run typecheck    # checagem de tipos
npm run dev          # servidor de desenvolvimento (http://localhost:3000)
npm run build        # build de produção
```

### Estrutura
- `domain/activities/`: modelo `Activity`, rótulos e validação.
- `services/importers/`: leitura do CSV do Garmin (encoding, separador, mapeamento de colunas, validação, relatório, duplicidades). Função principal: `analyzeCsvBytes` / `analyzeCsvText`.
- `domain/statistics/`: cálculos puros (`filter`, `summary`, `highlights`, `periods`, `calendar`). Ainda não ligados à interface.
- `domain/discoveries/`: motor de descobertas (`selectDiscoveries`): avalia 22 regras, descarta o que os dados não sustentam e monta a sequência da retrospectiva. Alguns cards levam uma linha de complemento (maratonas, dias de relógio, altura do Everest, diferença observada entre anos), sempre com selo ILUSTRATIVO, CONVERSÃO ou OBSERVADO, e o encerramento é um placar de 4 números. Para contar, as corridas de um mesmo dia valem uma corrida (o relógio grava o mesmo treino em partes); a distância continua somando todas as linhas.
- `design/`: tokens, medição/quebra de texto, fontes locais e `renderScene` (cada descoberta vira um SVG autocontido nos formatos Stories, feed e quadrado; a prévia e o PNG usam esse mesmo SVG).
- `domain/story/`, `composables/useStory.ts`, `components/story/`: a retrospectiva (ano, esteira, ordem, remoção e adição de cenas que o motor deixou de fora, edição de textos, formato e paleta). Após importar e confirmar o CSV, ela abre sozinha.
- `services/storage/`, `components/storage/`: armazenamento opcional no IndexedDB (desligado por padrão), com apagar e conferência.
- `domain/dashboard/`, `components/dashboard/`: painel “Meu ano” e “Evolução”, cada número com definição e cobertura.
- `services/export/`: SVG → PNG no tamanho exato, nomes de arquivo e ZIP próprio (sem dependência). Tudo gerado e baixado no navegador.
- Compartilhar: o botão “Compartilhar” usa a folha de compartilhamento do sistema (Web Share) com o PNG, em navegadores que aceitam arquivos (em geral, celulares). Você escolhe o aplicativo; nada é publicado automaticamente. Sem suporte, o botão não aparece e basta baixar o PNG.
- `dev/qaFixtures.ts`, `dev/SceneGallery.vue` (fora do pacote de produção), `scripts/qa/`: QA visual com dados **sintéticos** (nunca os seus). Em desenvolvimento, abra `http://localhost:3000/?qa=1` para ver a galeria, sempre marcada como DEMONSTRAÇÃO.
- `composables/useImport.ts` e `components/import/Panel.vue`: fluxo escolher arquivo → revisar → confirmar/cancelar (estado só em memória).
- `utils/formatters/`, `utils/dates/`: formatação pura (distância, duração, ritmo, datas).
- `tests/unit/`: testes. `tests/fixtures/`: dados **sintéticos**, só para testes.

### Convenções
- Unidades internas: metros e segundos. Dado ausente é `undefined`, nunca zero.
- Datas são horário local sem fuso (`YYYY-MM-DDTHH:mm:ss`), sem conversão para UTC.

### Importação do CSV (formato inspecionado: export pt-BR do Garmin Connect)
- UTF-8 (com fallback explícito para Windows-1252), separador detectado, cabeçalhos por sinônimos exatos; colunas não reconhecidas são listadas.
- Números: o estilo (`1,315` milhar vs. `5,21` decimal) é inferido **por coluna**; se for ambíguo, a importação é bloqueada até o usuário escolher. No export real, `"5.21"` é decimal e `"1,315"` é milhar.
- Unidade da distância não vem no cabeçalho: é inferida pela coerência com tempo e ritmo e **deve ser confirmada**. Limitação: se distância e ritmo estiverem ambos em milhas, a inferência não distingue de km; por isso a unidade aparece no relatório para confirmação.
- Três tempos distintos: `Tempo` → cronometrado (base do ritmo do Garmin), `Tempo transcorrido` → decorrido, `Tempo em movimento` → em movimento.
- `Velocidade média` traz ritmo (`m:ss`) em corridas; só é aceito se coerente com tempo e distância.
- Aspas não escapadas em títulos (ex.: `Fartlek 45" - 2' leve`) quebram o parser padrão; essas linhas são reparadas com um separador tolerante e marcadas com aviso. Se não for possível reparar, a linha é ignorada com o motivo.
- Natação: distância em **metros** e ritmo por 100 m (não é convertido para ritmo por km).
- Duplicidades são **sinalizadas**, nunca removidas. Linhas inválidas são listadas com o motivo.
- Dados ausentes (`--`) ficam `undefined`, nunca zero.
- Exports reais ficam fora do Git (`.gitignore`); os testes usam apenas CSV sintético em `tests/fixtures/`.

### Cálculos (`domain/statistics/`)
- **Escopo:** `running` (corrida + trilha, padrão), `all` (total multiesportivo, deve ser rotulado) ou lista de modalidades. Km de caminhada/ciclismo nunca entram em "km corridos".
- **Esteira:** entra em corrida por padrão (`includeIndoor: true`); a atividade fica marcada `indoor` e o filtro permite excluí-la. Sessões encadeadas (aquecimento + principal) são atividades separadas: o total é de "atividades registradas".
- **Dado ausente ≠ zero:** totais trazem `counted` e `missing`; sem nenhum dado o valor é `undefined`.
- **Tempos:** cronometrado (`Tempo`), em movimento e decorrido são totais separados. O ritmo agregado é tempo ÷ distância das atividades que têm os dois dados na mesma base (padrão: cronometrado, a base do ritmo do Garmin), não a média dos ritmos.
- **Melhor resultado:** maior ritmo médio entre atividades com distância mínima (padrão 5 km), é "melhor resultado encontrado nos dados importados", não recorde de 1/5/10 km. Empates: vence a atividade mais antiga.
- **Meses:** meses fora do intervalo do arquivo são `outside-coverage` (sem dado), nunca zero.
- **Comparação anual:** mesma janela mês/dia nos dois anos, e só se o arquivo cobre as duas janelas inteiras. Sem anterior > 0 não há percentual. "range-spans-year" significa que o arquivo abrange o ano, não que ele esteja comprovadamente completo.

### Limitações atuais
- A interface de importação ainda não foi verificada visualmente em um navegador (só build, servidor e testes de estado).
- Ainda não há dashboard, insights nem cards (Fases 4 em diante); os cálculos existem mas não aparecem na interface.
- Os dados confirmados ficam só na memória da aba (somem ao recarregar); persistência local e apagar dados persistidos são da Fase 8. "Apagar meus dados" hoje descarta a memória.
- Só o CSV de resumo por atividade é suportado (sem voltas nem GPS).


## Privacidade e armazenamento
- O CSV é lido no navegador; nada é enviado a servidores, e não há login nem cadastro.
- Por padrão os dados ficam só na memória da aba e somem ao recarregar.
- Opcional: “Lembrar neste navegador”, oferecido na revisão, antes de confirmar (desmarcado por padrão). Depois, ao reabrir o site (inclusive depois de uma atualização dele), os dados abrem sozinhos e só se importa um arquivo quando houver um novo, somado sem repetir. Guarda no IndexedDB (neste aparelho) apenas data/hora, modalidade, distância, tempos, ritmo médio e elevação. Título, frequência cardíaca, cadência, calorias e o CSV não são guardados.
- “Apagar meus dados” (ou desmarcar a opção) remove tudo e confere. Para apagar manualmente: ferramentas do navegador → Aplicativo/Armazenamento → IndexedDB → `ritmo-wrapped`.
- Importar de novo o mesmo arquivo não duplica atividades: o app informa quantas já estavam salvas.


## Testes e publicação
- `npm test`: testes unitários (Vitest, dados sintéticos).
- `npm run test:e2e`: gera o site estático e roda os testes de ponta a ponta (Playwright, dados sintéticos). Pare o `npm run dev` antes, porque os dois usam a pasta `.nuxt`. Para testar uma pasta já gerada: `E2E_ROOT=<pasta> npx playwright test`. Para outro motor, use `E2E_BROWSER=webkit` (Safari) ou `E2E_BROWSER=firefox` (instale antes com `npx playwright install webkit firefox`); o padrão é Chromium.
- Publicação: `npm run generate` e publicar `.output/public` em qualquer hospedagem estática. Não rode o servidor de desenvolvimento em produção. A versão publicada inclui uma Política de Segurança de Conteúdo que impede qualquer requisição para outra origem.
- `npm audit` aponta vulnerabilidades em ferramentas de build e de teste (não no código que roda no navegador); veja `docs/IMPLEMENTATION_PLAN.md`, Fase 10.

## Versão publicada
- Endereço: https://hick-ferreira.github.io/ritmo-wrapped/ (GitHub Pages, site estático; o CSV continua sendo lido só no seu navegador).
- Para atualizar: `scripts/deploy-pages.sh`. Ele constrói numa cópia temporária, recusa publicar se houver CSV ou código de demonstração no pacote e envia somente a branch `gh-pages`.
- O repositório é público: o `.gitignore` impede o envio de qualquer `.csv` (exceto as fixtures sintéticas de teste). Confira com `git status` antes de cada commit.
