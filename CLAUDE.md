# CLAUDE.md — Ritmo Wrapped

## Missão
Construir uma aplicação web confiável e visualmente marcante que transforma um CSV exportado pelo usuário do Garmin Connect em uma retrospectiva anual de corrida/atividade, análises transparentes e cards PNG prontos para compartilhar em Instagram Stories e feed.

O diferencial não é mostrar quantos quilômetros a pessoa correu, e sim **descobrir quais dados merecem ser lembrados e apresentá-los de um jeito de que ela tenha orgulho de compartilhar**. A prioridade é a combinação entre narrativa inteligente (motor de descobertas) e design excepcional, com exportação fiel. O painel numérico é apoio, não vitrine.

O produto deve combinar:
- a narrativa sequencial de uma retrospectiva anual;
- o apelo visual de cards esportivos de compartilhamento;
- a transparência de uma ferramenta de análise de dados;
- uma experiência simples, rápida e local-first.

Leia `docs/PRODUCT_SPEC.md`, `docs/DATA_CONTRACT.md`, `docs/VISUAL_SYSTEM.md`, `docs/USABILIDADE.md` e `docs/IMPLEMENTATION_PLAN.md` antes de implementar.

## Regras inegociáveis
1. Dados reais primeiro. Nunca inventar atividade, estatística, recorde, tendência ou resultado.
2. Nunca misturar dados de demonstração com dados importados. Se houver demo, identifique-a persistentemente como DEMONSTRAÇÃO.
3. Não pedir nem armazenar credenciais do Garmin.
4. O CSV deve ser processado no navegador, sem upload para servidores externos no MVP.
5. Não chamar um recorde observado no CSV de recorde pessoal absoluto, a menos que a cobertura histórica seja conhecida e suficiente. Use “melhor resultado encontrado nos dados importados”.
6. Não confundir tempo decorrido, tempo em movimento e tempo de corrida. Explicitar a métrica usada.
7. Não calcular ritmos com unidades incompatíveis. Internamente, usar metros e segundos.
8. Não tratar dados ausentes como zero.
9. Não inferir saúde, diagnóstico, lesão, condicionamento ou causalidade a partir das métricas.
10. Não excluir automaticamente atividades parecidas; sinalizar possíveis duplicações.
11. Não copiar identidade visual, logotipos, telas ou assets proprietários do Strava ou Spotify. A inspiração deve ser apenas o conceito geral de retrospectiva e compartilhamento.
12. Não afirmar que testes passaram sem executá-los.
13. Não deixar controles sem ação funcional.
14. Não substituir nem apagar arquivos preexistentes sem inspeção e justificativa.
15. Evitar dependências pagas e APIs externas. Qualquer serviço externo futuro deve ser opcional, documentado e exigir consentimento.
16. Todo texto voltado ao usuário deve estar em português brasileiro, salvo nomes técnicos inevitáveis.
17. Priorizar acessibilidade, responsividade, privacidade e legibilidade.
18. O compartilhamento inicial é por exportação de arquivo; não simular publicação automática no Instagram.
19. Toda descoberta tem estatística verificável, explicação simples, origem dos dados e limitações. Sem dados mínimos, a descoberta não existe. Nunca preencher lacunas com números fictícios.
20. Não inventar emoções, motivações, recordes, clima, lesões, histórias pessoais ou causalidade. “Evolução” só com comparação metodologicamente válida e descrita como diferença observada.
21. Equivalências e curiosidades usam apenas constantes verificáveis e são rotuladas como ilustrativas. Nada de mapas, trajetos ou locais: o CSV não tem GPS.
22. Sem emojis, sem gradientes e sem efeitos decorativos no lugar de direção de arte. Tipografia, tokens e paletas vêm de `docs/VISUAL_SYSTEM.md`; fontes são locais.
23. A prévia e o PNG exportado usam a mesma fonte de verdade (o mesmo SVG). Verificar PNGs por inspeção visual real, não só por dimensão.
24. Usabilidade primeiro no celular (`docs/USABILIDADE.md`): a cena é a primeira coisa na tela, a ação de compartilhar fica sempre acessível sem rolar (barra fixa), personalização fica recolhida, alvos de toque têm pelo menos 44×44 px e toda mudança de layout é medida em 360×640 e 390×664 contra os orçamentos B1 a B10. Não declarar a interface pronta sem essa medição.

## Processo de trabalho
- Primeiro, inspecione o repositório, `package.json`, estrutura, comandos, dependências e estado Git.
- Resuma a stack encontrada, os riscos e um plano de etapas antes de editar.
- Se estiver vazio, proponha uma stack Nuxt 3 + Vue 3 + TypeScript, mas confirme a ausência de projeto antes de criar estrutura.
- Implemente em incrementos pequenos, executáveis e revisáveis.
- Depois de cada incremento, rode os testes relevantes e informe os resultados reais.
- Se houver ambiguidade no formato do CSV, crie uma etapa de mapeamento/preview; não adivinhe silenciosamente.
- Não tente implementar toda a especificação em um único bloco.
- Mantenha `README.md` atualizado com instalação, execução, importação e limitações.
- Use dados sintéticos apenas em fixtures de testes, claramente identificados.

## Arquitetura recomendada
Adaptar ao repositório existente. Se não houver convenção prévia:
- `domain/activities/`: modelo e validação.
- `domain/statistics/`: cálculos puros.
- `domain/insights/`: regras de insights.
- `services/importers/`: parser e normalizador CSV.
- `services/storage/`: persistência local e exclusão.
- `domain/discoveries/`: motor de descobertas (regras, pontuação, seleção, roteiro).
- `components/import/`, `components/dashboard/`, `components/scenes/` (cenas SVG), `components/story/` (visualizador).
- `design/`: tokens espelhados em TypeScript para as cenas exportáveis.
- `services/export/`: SVG → PNG, sequência e ZIP.
- `composables/`: estado e orquestração Vue.
- `utils/formatters/`, `utils/dates/`.
- `tests/unit/`, `tests/e2e/`.

Não introduzir arquitetura excessiva para um MVP.

## Stack sugerida
Preferir a stack já existente. Se o projeto estiver vazio, considerar:
- Nuxt 3 / Vue 3 / TypeScript;
- Papa Parse para CSV;
- Vitest para testes unitários;
- Playwright para fluxos end-to-end, se viável;
- SVG ou Canvas para cards; preferir SVG/HTML bem controlados se facilitar tipografia e renderização;
- biblioteca pequena de gráficos ou SVG próprio;
- ZIP apenas quando a exportação em lote estiver estável.

Verificar compatibilidade de versões antes de instalar dependências.

## Critérios mínimos para considerar o MVP pronto
- A retrospectiva conta uma história sustentada por descobertas verificáveis, com variedade visual e unidade de identidade.
- Importa um CSV real do Garmin com preview e validação.
- Permite revisar/confirmar o mapeamento de colunas quando necessário.
- Filtra modalidades corretamente.
- Calcula métricas com testes de referência.
- Permite escolher o ano.
- Apresenta dashboard e retrospectiva com base apenas nos dados importados.
- Gera cards em Story 1080×1920 e feed vertical 1080×1350.
- Exporta PNG com resolução correta e sem cortes.
- Permite baixar cards individualmente; ZIP em lote pode ser fase posterior.
- Tem estados vazios, erros compreensíveis e acessibilidade básica.
- No celular, do card ao compartilhamento sem rolar a página e em até 2 toques (orçamentos de `docs/USABILIDADE.md`).
- Permite apagar os dados locais.
- Não envia os dados para terceiros.
- Testes principais executados e documentação atualizada.

## Tarefa atual
O status por fase e as decisões pendentes estão em `docs/IMPLEMENTATION_PLAN.md`. Antes de agir: ler o status, confirmar o estado do repositório, apresentar um plano curto da próxima fase e só então implementar. As Fases 0 a 10 estão concluídas (ver o resultado da Fase 10 e suas ressalvas no plano). A **Fase 11 (usabilidade no celular)**: incrementos 1 a 5 concluídos e verificados em navegador emulado (`docs/USABILIDADE.md` §5.1 a §5.5); falta só a conferência em iPhone e Android reais. O usuário pediu para **commitar, enviar e publicar só no final** da fase. A **Fase 13 (refactor visual e criatividade dos dados)**: etapas 1 a 4 concluídas (`docs/VISUAL_SYSTEM.md` §18 e `docs/DATA_CONTRACT.md` §13), com o controle "Blocos de cor" no app, seis histórias de relações no motor e foto opcional do usuário em qualquer cena (§19), cinco histórias humanas e prévia animada com botão Reproduzir (§20); cena do marco de 2.000 km, uma casa por quilômetro (§21); o PNG nunca anima; falta só a conferência em aparelho real e o commit/publicação, que aguardam aprovação do usuário. Próximos passos dependem de decisões do usuário: correções pendentes de precisão visual, atualização de dependências (`npm audit`) e testes em Safari e Firefox.
