# Plano incremental de implementação (revisado)

Prioridade do produto: **narrativa inteligente + design excepcional + exportação fiel**. O painel numérico é apoio. Cada fase só termina com testes executados e resultado real informado.

## Status
| Fase | Tema | Status |
|---|---|---|
| 0 | Inspeção e plano | Concluída |
| 1 | Fundação e modelo | Concluída (Nuxt 3, TS, Vitest, formatadores, datas) |
| 2 | CSV real e importação | Concluída (importação do CSV real verificada em navegador, na Fase 6) |
| 3 | Cálculos básicos | Concluída (resumo, destaques, períodos, comparação anual) |
| 4 | **Motor de descobertas** | Concluída (22 regras; decisão de produto tomada: queda de ritmo é mostrada com o mesmo tratamento do ganho) |
| 5 | **Sistema de design e cenas** | Concluída (verificada em navegador real) — P0 |
| 6 | **Experiência da retrospectiva** | Concluída (fluxo verificado em navegador real) — P0 |
| 7 | **Exportação PNG / sequência / ZIP** | Concluída (arquivos baixados e inspecionados) — P0 |
| 8 | Transparência: “Meu ano” e “Evolução” | Concluída (números conferidos com Python independente) — P1 |
| 9 | Persistência e privacidade | Concluída (verificada em navegador real) — P1 |
| 10 | Qualidade final | Concluída, com ressalvas listadas na seção da Fase 10 |
| 13 | **Refactor visual e criatividade dos dados** | Etapas 1 a 3 concluídas (blocos de cor, 4 descobertas novas e controle no app); falta só a conferência em aparelho real e a decisão de publicar — P1 |
| 11 | **Usabilidade no celular** | Concluída em navegador emulado, com os 10 orçamentos verificados (`docs/USABILIDADE.md` §5.1 a §5.5). Falta só a conferência em iPhone e Android reais (lista no §5.5) — P0 |

Regra de escopo mantida: nada de FIT/GPX, login, backend, publicação automática ou IA antes de CSV → cálculos → descobertas → cenas → exportação estarem estáveis. Mapas dependem de GPS e ficam fora (ver `PRODUCT_SPEC.md` §4).

## Fases concluídas (resumo do que existe)
- **0–1:** projeto Nuxt 3 SPA sem SSR; modelo `Activity` (inclui `timerTimeSeconds` e `indoor`); formatadores de distância, duração, ritmo `m:ss/km`, percentual; datas locais sem fuso; fixtures sintéticas.
- **2:** `services/importers/` (decodificação, separador, mapeamento por sinônimos, estilo numérico por coluna, unidade inferida e confirmável, três tempos, natação em metros, reparo de aspas, duplicidades sinalizadas) e interface de importação com revisão, confirmação e cancelamento, só em memória. O formato real está documentado em `DATA_CONTRACT.md` §11.
- **3:** `domain/statistics/` com filtros (escopo, esteira, janela), resumos com `counted/missing`, ritmo agregado, maior atividade, melhor ritmo médio, maior semana, série mensal com “sem cobertura”, cobertura do ano e comparação anual em janela equivalente. Conferido contra cálculo independente nos dados reais.

## Fase 4 — Motor de descobertas (P0) — concluída
Dependência: Fase 3. Sem novas dependências.
Entregue em `domain/statistics/calendar.ts` e `domain/discoveries/`. Aprendizados da validação com dados reais, já incorporados: empate de dias da semana não é hábito; limiares relativos ao próprio histórico (retomada); uma atividade não é assunto de duas cenas; evidência fraca (evolução de ritmo) tem pontuação limitada; o roteiro cresce com o histórico.
- **4a. Estatísticas adicionais** (`DATA_CONTRACT.md` §12): maior dia, sequências de dias e semanas, dia da semana, horário de início, retomada, marco acumulado, primeira corrida longa, elevação, evolução de ritmo por faixa de distância, equivalências ilustrativas. Funções puras com testes de referência calculados à mão.
- **4b. Catálogo e seleção** (`domain/discoveries/`): tipo `Discovery`, uma regra por descoberta com dados mínimos, pontuação, diversidade por família, ordenação por papel narrativo, retrospectiva enxuta (mínimo 3), lista de descartes com motivo.
- **Testes:** os perfis de `DATA_CONTRACT.md` §14 (vazio, uma corrida, poucas semanas, ano parcial, meses vazios, muitas curtas, poucas longas, regular, com esteira, sem distância, ano anterior não comparável); determinismo; `headline` coerente com `rawValue`; nenhum texto com emoji; nenhuma causalidade.
**Pronto quando:** para cada perfil, a sequência gerada é válida, explicável e sem número inventado; descartes têm motivo.

## Fase 5 — Sistema de design e cenas (P0)
Dependências: Fase 4 (tipos de cena vêm das descobertas) e **decisão D1** (fontes).
- Tokens (`VISUAL_SYSTEM.md` §11), fontes locais, quatro paletas validadas, grade e margens de segurança.
- Biblioteca de componentes SVG e as sete composições (§14), cada uma recebendo uma `Discovery`.
- **Galeria interna de QA visual** (rota de desenvolvimento) com dados extremos, textos longos, meses vazios e os três formatos, usada para inspeção.
**Pronto quando:** toda descoberta do catálogo renderiza em Stories, feed e quadrado, nas quatro paletas, sem placeholder e sem texto cortado, conferido por inspeção visual.

**Entregue e verificado (Fase 5):**
- `design/tokens.ts` (formatos, margens de segurança, 4 paletas, tipografia), `design/text.ts` (medição, quebra sem órfã, ajuste de tamanho), `design/fonts.ts` (fontes locais embutidas no SVG), `design/scenes/` (`renderScene`: um SVG autocontido por descoberta, mesma fonte de verdade para prévia e PNG).
- Gráficos como dados na própria `Discovery` (`chart`): meses, calendário (uma linha por mês), sequências, dia da semana, período do dia, marco acumulado, comparação e anel. O desenho nunca recalcula estatística.
- Galeria `?qa=1` (somente em desenvolvimento, com banner permanente de DEMONSTRAÇÃO) e `scripts/qa/`: empacota as cenas e o Playwright mede, no navegador com as fontes reais, margens de segurança e sobreposição de texto em 1020 variações (5 conjuntos × descobertas × 3 formatos × 4 paletas + variantes de texto longo). Resultado final: 0 problemas.
- Inspeção visual real de PNGs gerados revelou e corrigiu: número fora da margem, calendário ilegível, rótulos sobrepostos, órfãs na quebra de texto, perda do valor-síntese nas comparações.
- Pendente para a Fase 7: rasterização SVG→PNG no app (o QA já rasteriza via canvas), ZIP e nomes de arquivo.

## Fase 6 — Experiência da retrospectiva (P0)
Dependência: Fase 5.
- Visualizador sequencial em tela cheia: toque, clique, teclado, progresso acessível, animações sutis com `prefers-reduced-motion`.
- Remover, reordenar e restaurar cenas; editar título, subtítulo e frase final; trocar paleta e formato; assinatura removível.
- Estados de poucos dados e de dados insuficientes desenhados.
- Ligação do fluxo: importar → escolher ano e escopo (esteira sim/não) → retrospectiva.
**Pronto quando:** do CSV à retrospectiva completa em poucos passos, em desktop e celular, com prévia fiel.

**Entregue e verificado (Fase 6):**
- `domain/story/plan.ts` (puro, testado): ordem, remover/restaurar na posição de origem (nunca a última cena), mover entre as visíveis, edição só de textos (normalizados e limitados; números nunca editáveis).
- `composables/useStory.ts` liga importação → motor (ano, esteira) → plano; trocar ano ou esteira reinicia o plano.
- `components/story/Experience.vue`: visualizador com teclado (setas, Home, End), botões, toque (borda esquerda volta), pontos de progresso com `aria-current`, contador `aria-live`, tela cheia, transição sutil desligada com `prefers-reduced-motion`; painéis de aparência, textos, cenas e “origem e limitações”; “por que algumas descobertas não aparecem” lista os descartes com motivo; estado vazio desenhado; aviso quando o texto não cabe.
- Verificado no Chromium com o CSV real: ano padrão, navegação por teclado e botões, remover/restaurar/mover, edição escapada (sem injeção de HTML), formato quadrado e assinatura, troca de ano e de esteira, “Apagar meus dados” voltando à importação, celular de 390 px sem rolagem horizontal, 0 requisições externas, 0 erros de console.
- Pendente: o botão de baixar PNG é da Fase 7 (não há controle sem ação na tela).
- **Cenas extras (pós-Fase 7):** o motor devolve `extras` (descobertas válidas cortadas por pontuação baixa ou limite de cenas; as redundantes não entram). A interface as lista em “Fora da retrospectiva”, com o motivo, e o botão “Adicionar” as insere já no ponto narrativo certo (`buildPlan`). Motivo: a queda de ritmo de 2026 era válida, mas perdia a vaga do papel “ritmo”; a seleção automática segue enxuta e a escolha final é do usuário.

## Fase 7 — Exportação (P0)
Dependências: Fase 6 e **decisão D2** (navegador automatizado para verificar).
- SVG autocontido com fontes embutidas → PNG no tamanho exato; mesma fonte de verdade da prévia.
- PNG individual; “preparar sequência”; ZIP com escritor próprio, método armazenado, sem dependência.
- Testes: dimensões, nomes de arquivo, estrutura do ZIP (assinaturas e CRC), consistência prévia × arquivo, acentos, valores extremos; **inspeção visual real** dos PNGs.
**Pronto quando:** os arquivos abrem corretamente, têm dimensão exata e podem ser compartilhados sem edição.

**Entregue e verificado (Fase 7):**
- `services/export/zip.ts` (ZIP armazenado, CRC-32, UTF-8, recusa nomes repetidos/com caminho), `files.ts` (nomes ASCII com posição e formato; leitura do IHDR do PNG), `png.ts` (SVG → canvas → PNG com checagem de dimensão em tempo de execução; download local).
- Interface: “Baixar esta cena (PNG)”, “Preparar sequência completa” (lista com download individual) e “Baixar tudo em ZIP”. Alterar formato, paleta, assinatura, textos, ordem, ano ou esteira invalida a sequência preparada. Texto que não cabe bloqueia a exportação com mensagem.
- Testes (214 no total): vetor padrão de CRC-32, leitor de ZIP independente (assinaturas, offsets, CRC, método 0, cabeçalho local = central), nomes, ordenação, IHDR.
- Verificação no Chromium com o CSV real: 3 formatos com 1080×1920, 1080×1350 e 1080×1080 conferidos no cabeçalho; ZIP de 9 imagens aprovado por `unzip -t` e `zipfile.testzip()`; PNGs abertos e inspecionados; 0 requisições externas.
- **Não verificado:** Safari e Firefox (fontes embutidas em SVG-imagem se comportam diferente entre motores; o código desenha duas vezes como mitigação, sem teste).
- Coerência: o número grande do “longão” (valor de uma única atividade) usa 2 casas, igual à explicação (22,01). Decisão do usuário, aplicada na Fase 10.

## Fase 8 — Transparência: “Meu ano” e “Evolução” (P1)
Dependência: Fase 3 e componentes da Fase 5.
- Seleção de ano e modalidade, KPIs com definição acessível e cobertura, gráfico mensal, distribuição por modalidade, melhor resultado com ressalva, limitações. Requisito do MVP do `CLAUDE.md`, mas apoio, não vitrine.
**Pronto quando:** o painel reage aos filtros e todo número tem origem e definição visíveis.

**Entregue e verificado (Fase 8):**
- `domain/dashboard/build.ts` (puro): `buildMyYear` (8 indicadores com definição e cobertura; mês a mês com meses fora do arquivo como “sem dado”; distribuição por modalidade sem somar caminhada em “corrida”; melhor resultado rotulado como “encontrado nos dados importados”) e `buildEvolution` (totais por ano com cobertura, comparação anual só quando a janela está coberta, ritmo por faixa de distância com mínimo de 8 corridas por metade, sem esteira).
- `periodInYear` (em `domain/statistics`): definição ÚNICA do período de análise, usada pelo motor e pelo painel. Corrige uma divergência real encontrada na verificação: o painel mostrava 5:01 → 5:34 e a retrospectiva 5:03 → 5:28 para a mesma análise. Há teste de consistência com corrida perto do ponto médio, e um teste de sensibilidade que prova que a definição antiga daria outro resultado.
- Interface: abas “Retrospectiva” e “Painel” (a retrospectiva preserva ordem, remoções e textos ao alternar), sub-abas “Meu ano” e “Evolução” com setas do teclado, filtros de ano, modalidade e esteira, gráfico mensal em SVG com tabela alternativa, tabelas roláveis e focáveis no celular.
- Conferido no Chromium com o CSV real contra um Python independente (2026, corrida): 314 atividades, 1.890,91 km, 162 dias, 171,7 h, média 6,0, maior 22,01, janeiro 206,3 km, ritmo 5:27; sem esteira: 309, 1.869,65 km, 161 dias. 0 requisições externas, 0 erros, sem rolagem horizontal da página no celular.
- Achado: a linha de 04/02/2025 (“6x 840m …P. 1'15"”) tem aspas soltas no título; o leitor de CSV padrão do Python desloca as colunas e lê 192 km; o importador a repara e lê 3,41 km (17:24, 5:06), igual ao arquivo bruto.

## Fase 9 — Persistência e privacidade (P1)
- Decidir IndexedDB; “Apagar meus dados” com confirmação que de fato remove; documentar armazenamento; reimportação do mesmo arquivo detecta ids repetidos.
**Pronto quando:** apagar remove tudo e a interface confirma o estado.

**Entregue e verificado (Fase 9):**
- **Decisão:** IndexedDB, **opcional e desligado por padrão** ("Lembrar neste navegador"). Sem a escolha, nada é gravado e nem o banco existe.
- **Melhoria (pós-Fase 10):** a opção aparece na revisão, antes de confirmar; com dados guardados, o site os abre sozinho (sem pedir o arquivo, inclusive depois de atualizações do site); "Adicionar arquivo novo" soma só o que ainda não está guardado. O formato guardado é versionado (`STORAGE_VERSION`) e há um teste com o formato v1 congelado: mudar o formato exige migração, senão o teste falha. Versão desconhecida avisa o usuário em vez de sumir com os dados. Limite: só se guarda o mínimo (sem título, FC, cadência, calorias); uma funcionalidade futura que precise de outro campo exigirá importar o CSV de novo.
- **Minimização:** só data/hora, modalidade, esteira, distância, tempos (decorrido, cronometrado, em movimento), ritmo médio e ganho de elevação. Não guarda título, frequência cardíaca, cadência, calorias, velocidade, avisos nem o CSV.
- `services/storage/stored.ts` (puro, testado): conversão, validação de cada registro lido (corrompido é descartado e contado), versão do formato, união por id sem repetir, contrato de armazenamento com versão em memória. `idb.ts`: IndexedDB com gravação em uma única transação; a leitura nunca cria o banco.
- Reimportação: o id vem do conteúdo (início, modalidade, distância, tempo), então o mesmo arquivo gera os mesmos ids. A revisão informa quantas atividades já estão salvas e deixa escolher entre somar sem repetir ou substituir.
- "Apagar meus dados": confirmação, remove memória e banco, e **confere lendo de volta**. Desmarcar "Lembrar" também apaga.
- `coverageOf` (importador) virou definição única, usada também para os dados salvos.
- Verificado no Chromium com o CSV real, lendo o IndexedDB por fora: padrão sem banco; ao marcar, 1.142 registros sem nenhum campo sensível; recarregar e abrir dá os mesmos números do painel; reimportar o mesmo arquivo dá "1.142 de 1.142 já salvas", 0 novas, 0 duplicados; cancelar o apagar mantém tudo; confirmar remove o banco; 2 registros corrompidos são ignorados com aviso; 0 requisições externas, 0 erros.
- Não coberto por teste automatizado no repositório: a camada `idb.ts` (precisa de navegador). Vai para `tests/e2e/` na Fase 10.

## Fase 10 — Qualidade final (portão de saída)
- Testes unitários e fluxo e2e essencial; revisão mobile e acessibilidade; revisão de segurança e privacidade (nenhum envio externo); `npm audit` avaliado; documentação e README atualizados; critérios do `CLAUDE.md` e do `PRODUCT_SPEC.md` §12 atendidos.

**Resultado da Fase 10 (verificado):**
- **e2e no repositório** (`tests/e2e/`, 15 testes, Playwright + servidor estático sem dependência, só dados sintéticos): importação e validação, arquivo estranho e vazio, mapeamento de coluna pelo usuário, navegação por teclado, formatos, PNG nas 3 dimensões (lidas do cabeçalho do arquivo), sequência e ZIP, bloqueio de texto que não cabe, números do painel contra valores calculados à mão, persistência e apagar, reimportação sem duplicar, ausência de requisições externas, acessibilidade básica e celular de 390 px. Provados sensíveis: um valor esperado errado reprova; uma requisição externa provocada é detectada.
- **Privacidade imposta pelo navegador:** a versão publicada tem Política de Segurança de Conteúdo (`connect-src 'self'`, `img-src 'self' data: blob:`, `form-action 'none'`, `object-src 'none'`). Há teste que dispara `fetch` e imagem externos e confere a violação. `'unsafe-inline'` em script e estilo existe só porque o Nuxt injeta o bootstrap inline.
- **Pacote de produção limpo:** a galeria de QA e os dados sintéticos (`dev/`) não entram mais no pacote (verificado por busca no código gerado).
- **Contraste (fórmula WCAG):** interface com pior caso 6,4:1 (mínimo 4,5). Paletas dos cards: só o laranja do Papel e Tinta (3,64:1) fica abaixo de 4,5:1, e as cenas já o evitam em texto pequeno (`accentTextSafe: false`); não exige mudança.
- **Mapeamento de colunas:** a tela deixa corrigir modalidade, data, distância, os três tempos e a subida (antes só a data).
- **`npm audit` (18 achados: 15 moderados, 1 alto, 2 críticos):** todos em ferramentas de build e de teste (`vitest`/`tinypool`, `tar`, `svgo`/`cssnano`, servidor de desenvolvimento do Nuxt), nenhum no código que roda no navegador. Mitigação: usar apenas o site estático (`npm run generate`, pasta `.output/public`), nunca expor o servidor de desenvolvimento nem o `vitest` à rede. A correção exige saltos de versão maiores (Nuxt 4, Vitest 5) e fica como decisão separada; `npm audit fix --force` não foi executado.
- **Build:** `nuxt build` e `nuxt generate` concluem sem erro (verificados numa cópia, porque o servidor de desenvolvimento do usuário bloqueia o build na pasta do projeto). Rode `npm run test:e2e` com o `npm run dev` parado.

**Critérios de MVP do `CLAUDE.md`:** todos atendidos nos testes e no navegador, com estas ressalvas: acessibilidade verificada só por checagens automáticas e contraste (sem leitor de tela nem auditoria completa); celular só em janela de 390 px (sem aparelho real); PNG verificado só no Chromium (Safari e Firefox não testados); inspeção visual manual de uma amostra dos PNGs, o restante por dimensão e checagem geométrica.

## Melhorias nos cards de compartilhamento (pós-Fase 10)
**Incremento 1 (clareza) — concluído e verificado:** rodapé curto com o recorte (“Corrida”), mês parcial marcado e fora da média, legendas nas grades, valores nas barras, comparação anual com o mesmo período e o ano anterior inteiro (barra de referência com queda para o formato quadrado), diferença coerente com os números exibidos, sinal de menos tipográfico, artigo de uma letra sem ficar sozinho no fim da linha. Verificado: 279 testes (3 fusos), 1.020 variações de cena sem problema geométrico no navegador, testes de ponta a ponta 15/15, e PNGs reais do CSV do usuário abertos nos três formatos. Decisão do usuário: **os cards contam só corrida**; o rótulo agora diz isso.
**Incremento 2 (números criativos) — concluído e verificado:** linha de complemento nos cards de distância (`≈ 44,8 maratonas`), tempo (`7 dias e 4 h seguidos de relógio`), subida (`≈ 42% da altura do Everest`) e comparação anual (`314 corridas de 6,0 km em média contra 393 de 5,0 km`), cada uma com selo (ILUSTRATIVO, CONVERSÃO ou OBSERVADO) e a constante declarada nas limitações. A mesma curiosidade não se repete na sequência. O encerramento virou placar de 4 números (km, atividades, dias com atividade, maior atividade) mais uma curiosidade ainda não usada. Verificado: 298 testes (3 fusos), 1.020 variações de cena sem problema geométrico, testes de ponta a ponta 15/15 e PNGs reais do CSV do usuário abertos nos 3 formatos. O quadrado dispensa o complemento (e a barra do ano todo) na comparação anual por falta de espaço.
**Testes em Safari (WebKit) e Firefox:** o fluxo de ponta a ponta (18 testes: importação, retrospectiva, exportação PNG/ZIP, privacidade e armazenamento, celular em 390 px, CSP) passou nos dois motores, além do Chromium. Com o CSV real, 8 cards (Stories e quadrado) foram exportados nos três motores com as dimensões exatas; comparados ao Chromium, o Firefox difere em menos de 0,2% dos pixels e o WebKit em cerca de 0,7% a 1,7%, e a inspeção visual de perto mostra só suavização de borda do texto, sem letras deslocadas. Continuam sem teste: Safari de iPhone/iPad reais (o WebKit do Playwright é o motor, não o aparelho), modo privado, leitor de tela. Para rodar: `E2E_BROWSER=webkit` ou `firefox` com `npx playwright test` (após `npx playwright install webkit firefox`).
**Melhor ritmo em duas faixas (pedido do usuário):** o card "Seu ritmo mais rápido" mostra o melhor ritmo de 5 km ou mais (4:23/km em 8,11 km) e o de 2 a 5 km (3:57/km em 2,02 km), no mesmo card; o painel também. O conjunto de QA não tinha corridas curtas, então o card nunca era medido; passou a ter, e a medição achou um estouro no formato quadrado, corrigido com texto curto no card. O rodapé de ritmo e subida agora diz "sem esteira".
**Contagem por corrida (decisão do usuário):** as corridas do mesmo dia local contam como uma (no CSV real: 314 linhas = 162 corridas; 101 dias tinham 2 ou 3 partes). Só a contagem agrupa; distância, tempo e ritmo somam todas as linhas. O placar mostra a maior distância numa só gravação (22,01 km) e, quando o melhor dia foi feito em partes, o maior dia somado (28,56 km). Verificado: 310 testes (3 fusos), 1.020 variações de cena sem problema geométrico, testes de ponta a ponta 15/15, painel e PNGs reais conferidos contra recontagem em Python (162 corridas, 11,7 km por corrida, 180 corridas em 2025 no mesmo período).

## Fase 11 — Usabilidade no celular (P0, pedido do usuário)
Diagnóstico medido em 390 × 664 px: a cena começa a 1,5 tela do topo e o botão de baixar a 6,0 telas; a página tem 7,6 telas; 57 controles abaixo de 44 px; a revisão da importação tem o botão a 3,7 telas. Detalhes, princípios U1 a U8 e orçamentos B1 a B10 em `docs/USABILIDADE.md`.

Incrementos, em ordem de ganho, cada um com teste de medição antes e depois:
1. **[concluído] Cena primeiro e barra fixa de ações.** Cabeçalho e abas de uma linha, cena com a largura útil (`dvh`, área segura), barra inferior fixa com Compartilhar, Baixar e Personalizar; convite de guardar dados compacto e dispensável. Meta: B1, B2, B3, B4.
2. **[concluído] Painel "Personalizar".** Aparência, textos, cenas, filtros e sequência/ZIP saem da página e vão para um painel que sobe de baixo (diálogo acessível). Meta: B5.
3. **[concluído] Importação em fluxo curto.** Resumo essencial em até 1,5 tela, "Confirmar" fixo embaixo, detalhes recolhidos. Meta: B7.
4. **[concluído] Toque como entrada principal.** Deslizar para trocar de cena, progresso segmentado, alvos de 44 px, dica de teclado só com mouse e teclado. Meta: B6.
5. **[concluído no emulador; falta aparelho real] Verificação.** Testes de ponta a ponta com as medidas B1 a B10 em 360 × 640, 390 × 664 e 768 × 1024, nos três motores; conferência visual; teste em iPhone e Android reais.

Não faz parte desta fase: mudar cálculos, descobertas, cenas ou a exportação. Regras de privacidade e de não simular publicação continuam valendo.

## Fase 13 — Refactor visual e criatividade dos dados (P1, pedido do usuário)
Origem: o usuário trouxe exemplos de retrospectivas esportivas de mercado e pediu mais variedade de layout e dados mais criativos. Decisão: inspiração só conceitual (regra 11); nada de lugares (regra 21); nada de selos sem estatística (regras 19 e 20). Detalhes e limites em `docs/VISUAL_SYSTEM.md` §18.
1. **[concluída] Direção de arte v2 e protótipos.** Tons de fundo por paleta (`design/tokens.ts`), três composições novas (mosaico de fichas, dias ativos por mês, pilhas por faixa), seletor "Bloco de cor" na galeria de QA (`?qa=1`), `scripts/qa/run.mjs` (conferência de geometria no navegador, versionada) e testes de contraste (`tones.test.ts`). O tom é opcional e fica desligado por padrão, então não muda o app publicado.
2. **[concluída] Descobertas novas e verificáveis** (contrato em `docs/DATA_CONTRACT.md` §13): **"O ano em fichas"** (`year-in-numbers`, mosaico que substitui as cenas avulsas de distância, tempo e subida, que viram extras), **"Dias ativos, mês a mês"** (`consistency` passa a usar a matriz de pontos no lugar do calendário anual; empate no topo é mostrado), **"Suas corridas por distância"** (`distance-bands`, só com uma modalidade) e **"Seu esporte principal"** (`main-sport`, só com 2 ou mais modalidades). Conjunto de QA multiesporte (`dev/qaFixtures.ts`, id `multi`) e testes novos em `discoveries.test.ts` e `scenes.test.ts`.
3. **[concluída] Bloco de cor no app.** Controle "Blocos de cor" em Personalizar > Aparência: *Automático: uma cor por cena* (padrão; tabela `autoTone` em `design/tokens.ts`) ou *Sempre o fundo da paleta*. Vale para a prévia e para o PNG (mesmo SVG) e invalida a sequência já preparada. Correção achada na verificação: no Safari o Tab pula botões, então Shift+Tab escapava do painel Personalizar no celular; o foco agora volta sozinho para dentro (`keepFocusInside`). Teste e2e novo para o controle.
4. **[concluída] Histórias de relações** (pedido do usuário depois da etapa 3): seis cenas novas que mostram relações entre os dados, em vez de totais: **"Duas corridas iguais"** (`twin-runs`), **"De N em N corridas"** (`count-ruler`), **"O sábado é o dia do longão"** (`long-run-weekday`), **"Manhã ou noite?"** (`day-period-pace`), **"As pontas do relógio"** (`clock-edges`) e **"Corrida a corrida"** (`distance-pace-scatter`), com quatro composições novas (`twins`, `ruler`, `clock`, `scatter`). Substituem "hábito semanal", "seu horário" e as faixas de distância (a composição `unit-stacks` foi removida). Contrato em `docs/DATA_CONTRACT.md` §13. Achado com os dados reais: "corridas" do app contam um dia como uma só, então as cenas que contam atividades dizem "gravações".
6. **[concluída] Histórias humanas com animação** (pedido do usuário): cinco cenas novas (`busy-day`, `year-bookends`, `holidays`, `steps-estimate`, `split-days`) e a humanização de `clock-edges`, com a pontuação das cenas técnicas da etapa 4 reduzida para as humanas entrarem na sequência; prévia animada, contagem dos números e botão Reproduzir (`docs/VISUAL_SYSTEM.md` §20). A foto passou a valer em todas as cenas (§19). A exportação PNG nunca anima.
7. **[concluída] Marco de 2.000 km** (pedido do usuário): cena `km-grid` com uma casa por quilômetro, agrupada por mês, com a última casa ligada à gravação que fechou o marco (`docs/VISUAL_SYSTEM.md` §21). Só existe com 2.000 km ou mais no recorte. Verificada com o CSV real de 2026 (2.011,2 km de corrida; marco em 29/12, na 330ª gravação) nos três formatos; conjunto sintético `marco` nos testes e na QA de geometria.
5. **[concluída] Foto do usuário nos cards** (pedido do usuário): campo "Foto desta cena" em Personalizar para as cenas de número grande, com recorte, aproximação e posição, no mesmo SVG da prévia e do PNG; a foto é regravada no navegador (sem metadados) e fica só na memória (`docs/VISUAL_SYSTEM.md` §19). Os testes de ponta a ponta passaram a localizar o campo de importação por `#arquivo-csv`, porque agora há dois campos de arquivo na página.
5. **Verificação:** geometria no navegador, e2e nos três motores, inspeção visual dos PNGs e as medições de `docs/USABILIDADE.md` (orçamentos B1 a B10) sem regressão.

## Decisões pendentes (recomendação entre parênteses)
- **UX1 — Personalização:** painel que sobe de baixo. *Decidido pelo usuário (recomendação aprovada).* Implementado no incremento 2 (diálogo acessível, foco preso, fundo inerte).
- **UX2 — Ação principal fixa:** "Compartilhar" em destaque com "Baixar" ao lado. *Decidido.* Onde o navegador não compartilha arquivos, "Baixar PNG" é o destaque.
- **UX3 — Modo de histórias como padrão no celular:** manter como opção, não como padrão. *Decidido.*
- **D1 — Fontes locais:** adicionar `@fontsource/barlow-condensed` e `@fontsource-variable/inter` (OFL, sem rede em execução). *Recomendado.* Alternativa: fontes do sistema, com resultado visual e de exportação menos previsível.
- **D2 — Verificação visual e e2e:** adicionar Playwright como dependência de desenvolvimento (baixa um navegador). *Recomendado*: é a única forma confiável de verificar PNGs e a interface com navegador de verdade, e hoje essa verificação não foi feita.
- **D3 — ZIP:** escritor próprio sem dependência. *Decidido.*
- **D4 — Sessões encadeadas:** manter atividades separadas e oferecer “maior dia” como descoberta própria, sem fundir por heurística. *Decidido, revisável.*
- **D5 — Esteira:** incluída por padrão, marcada e filtrável; rótulo visível quando inclusa. *Decidido, revisável.*
- **D6 — Equivalências:** só constantes verificáveis (maratona, circunferência da Terra), sempre rotuladas como ilustrativas. *Decidido.*

## Riscos
- Formato do CSV em outros idiomas/contas não verificado: manter mapeamento e confirmação.
- Rasterização de SVG com fontes embutidas varia entre navegadores: verificar em navegador real.
- Risco criativo: descobertas “interessantes” que o dado não sustenta. Mitigação: dados mínimos por regra, evidência e limitações obrigatórias, testes de não-causalidade.
- Históricos pequenos podem gerar retrospectiva fraca: mitigação com limiares relativos e retrospectiva enxuta.
- `npm audit` com vulnerabilidades transitivas das ferramentas de desenvolvimento: avaliar na Fase 10.
