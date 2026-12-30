# Visual system — retrospectiva e cards

## 1. Direção criativa
Criar uma identidade esportiva própria: editorial, energética, contemporânea e legível. Usar a narrativa de uma retrospectiva anual e o caráter compartilhável de cards esportivos como inspiração conceitual. Não copiar telas, marcas, logotipos, layouts exclusivos ou assets do Strava/Spotify.

Conceito visual sugerido:
- base escura ou clara de alto contraste;
- cor de destaque vibrante (por exemplo, verde-lima), configurável;
- tipografia expressiva para números;
- grandes números e poucos elementos por card;
- gráficos simples e precisos;
- elementos gráficos derivados do movimento e dos próprios dados (linhas, grades, marcas de ritmo), sem reduzir legibilidade;
- **sem emojis, sem gradientes e sem efeitos decorativos usados no lugar de direção de arte**; cor sólida, tipografia e composição fazem o trabalho;
- marca Ritmo Wrapped discreta e removível;
- português brasileiro.

## 2. Formatos de exportação
- Instagram Stories: 1080 × 1920.
- Feed vertical: 1080 × 1350.
- Quadrado: 1080 × 1080.

Manter títulos, números e assinatura dentro de margens seguras. Não cortar conteúdo importante nas bordas.

## 3. Requisitos de renderização
- Exportar PNG real na dimensão final.
- Prévia deve corresponder ao arquivo exportado.
- Fontes e recursos necessários devem estar disponíveis localmente sempre que possível.
- Garantir contraste e legibilidade em tela pequena.
- Evitar textos excessivamente longos; permitir quebra controlada e ajustar tamanhos com limites.
- Não exportar a interface inteira como screenshot.
- Usar SVG/Canvas/HTML conforme a solução mais robusta.
- Validar imagens com diferentes comprimentos de texto e números grandes/pequenos.
- Não mostrar placeholders em cards exportados.

## 4. Templates iniciais
(Revisão: os templates abaixo são **cenas do motor de descobertas** — ver seções 10 a 15. A lista continua válida como inventário mínimo, mas cada cena é escolhida pelos dados, não exibida por padrão.)

1. Capa: “Meu ano em movimento”.
2. Quilômetros corridos.
3. Total de atividades.
4. Tempo acumulado.
5. Dias ativos.
6. Maior corrida.
7. Mês de maior volume.
8. Gráfico mensal.
9. Evolução de volume.
10. Ritmo médio, quando válido.
11. Melhor resultado observado, com ressalva.
12. Comparação anual, somente com dados comparáveis.
13. Curiosidade calculada.
14. Encerramento com frase editável.

Cada template deve declarar os dados necessários. Se faltar um dado obrigatório, desabilitar o template ou sugerir um alternativo. Nunca preencher com números fictícios.

## 5. Composição recomendada
Cada card deve ter:
- um foco visual principal;
- um indicador ou mensagem principal;
- unidade e período;
- contexto secundário curto;
- origem/assinatura discreta opcional.

Evitar colocar seis KPIs pequenos em um único card. Priorizar uma mensagem forte por arte.

## 6. Personalização
Permitir:
- formato de exportação;
- seleção de template;
- paleta predefinida;
- título e subtítulo editáveis;
- frase final editável;
- mostrar/ocultar assinatura;
- escolher ano;
- visualizar a sequência;
- reorganizar a sequência, se viável.

Valores calculados devem vir do motor de estatísticas. Não oferecer edição manual de métricas como se fossem valores verificados.

## 7. Narrativa de retrospectiva
A sequência deve ter ritmo:
- abertura;
- escala do ano;
- consistência;
- um destaque pessoal;
- evolução;
- descoberta;
- encerramento.

Adaptar a quantidade e a ordem de cards aos dados disponíveis. Não obrigar o usuário a compartilhar todos os cards.

## 8. Acessibilidade
- contraste suficiente;
- texto essencial com tamanho legível;
- não depender apenas da cor para comunicar;
- foco de teclado na interface de edição;
- respeito à preferência de movimento reduzido;
- textos alternativos ou rótulos acessíveis para previews.

Interface no celular: o layout da aplicação (fora das cenas) segue `docs/USABILIDADE.md`: cabeçalho e abas de uma linha, barra de ações fixa na zona do polegar com `env(safe-area-inset-bottom)`, alturas em `dvh`, alvos de toque de pelo menos 44 × 44 px. Os tokens e a tipografia da interface continuam os mesmos do restante do sistema.

## 9. Verificação visual
Antes de concluir:
- gerar cards com valores extremos;
- testar título curto e longo;
- testar valores ausentes;
- testar Stories e feed;
- verificar margens, cortes, acentos e caracteres especiais;
- abrir os PNGs gerados e inspecionar visualmente;
- confirmar dimensões exatas.

## 10. Direção de arte (revisão)
Experiência **editorial**, não painel. Números são o elemento visual central, com escala dramática (um número dominante por cena), muito espaço negativo e alinhamentos precisos sobre uma grade modular. Variação real de composição entre cenas, com unidade garantida por tokens, tipografia e grade. O design deve continuar bom com dados muito diferentes: 12 km e 3.000 km, 4 corridas e 400, nomes longos, meses vazios.

Proibido: emojis; gradientes; sombras e brilhos decorativos; ícones genéricos de academia; cartões idênticos com número pequeno; qualquer cópia de layout, ilustração, marca ou identidade do Strava, Spotify ou outros.

## 11. Tokens de design
Fonte única de verdade em `assets/css/tokens.css` (variáveis CSS) espelhada em `design/tokens.ts` para as cenas SVG (para exportar PNG sem depender da folha de estilo do app).
- **Cor:** `bg`, `ink`, `muted`, `accent`, `line`, `ink-on-accent`. Sem opacidade para criar cinzas de texto: usar o token `muted` já validado.
- **Grade:** unidade base 8 px na escala de 1080 de largura; margens de segurança: 96 px laterais e, no Stories, 250 px no topo e 340 px na base (valores de referência comuns para a área coberta pela interface do Instagram; reavaliar se mudar); feed e quadrado: 96 px.
- **Escala tipográfica (em px na arte de 1080):** display 360/280/200, título 96/72, texto 44/36, legenda 30 (mínimo para texto essencial). Relação entre níveis ≥ 1,25.
- **Raio, traço, espaçamento:** poucos valores fixos, sem exceções por cena.

## 12. Tipografia
Duas famílias, ambas de licença aberta (OFL) e **servidas localmente** (sem CDN, sem rede em tempo de execução):
- **Barlow Condensed**: números, títulos e rótulos de impacto. Condensada, esportiva, legível em tamanho grande.
- **Inter (variável)**: texto corrido, legendas e interface.
Regras: números grandes em Barlow; caixa alta só em rótulos curtos; quebra controlada e redução de tamanho com **piso** (nunca abaixo da legenda); acentos e `ç ã õ é ê` testados em cada cena; sem hifenização automática de números e unidades.
As fontes entram como dependência de pacote (`@fontsource/barlow-condensed`, `@fontsource-variable/inter`) e precisam estar **embutidas** na exportação. Aprovar essa dependência antes de instalar.

## 13. Paletas
Quatro paletas predefinidas, escolhidas pelo usuário (não geradas). Contrastes calculados (WCAG, texto sobre fundo):
| Paleta | Fundo | Texto | Apoio | Destaque | Texto / Apoio / Destaque |
|---|---|---|---|---|---|
| Noite Lima | #0B0F0C | #F1F5EF | #A7B5A9 | #C6F432 | 17,5 / 9,0 / 15,1 |
| Papel e Tinta | #F4EFE6 | #14110F | #5E564D | #E4400F | 16,4 / 6,3 / **3,6** |
| Asfalto | #17191C | #F2F0EA | #A9ADB3 | #FF8A1F | 15,5 / 7,8 / 7,5 |
| Maré | #0A2540 | #F3F7FB | #A9BCD0 | #5BE0C3 | 14,4 / 8,0 / 9,5 |
Regra de uso: o destaque de **Papel e Tinta (3,6:1)** só vale para texto grande (≥ 24 px na arte exportada, 3:1) e para gráficos, nunca para texto pequeno. Informação nunca depende só da cor (rótulo, forma ou posição também).

## 14. Biblioteca de cenas e composições
Componentes SVG reutilizáveis (`components/scenes/`): `SceneFrame` (formato, margens de segurança, assinatura), `BigNumber`, `UnitLabel`, `Eyebrow`, `Headline`, `Footnote` (período e base de dados), `MonthlyBars`, `CalendarGrid`, `StreakStrip`, `WeekProfile`, `HourProfile`, `MilestoneLine`, `ComparisonBars`.
Modelos de composição (variar de verdade, mesma grade):
1. **Número monumental:** um número que ocupa ~60% da altura, rótulo pequeno e contexto curto.
2. **Barras do ano:** 12 colunas com mês de destaque anotado; meses sem cobertura desenhados como “sem dados”, não como zero.
3. **Grade de calendário:** cada dia um quadrado; dias ativos preenchidos; legenda do que é o quê.
4. **Linha de marcos:** progresso acumulado com marcos (500/1.000 km) e a data do cruzamento.
5. **Perfil semanal/horário:** sete ou quatro colunas, líder destacado.
6. **Dupla comparação:** dois períodos lado a lado só quando comparáveis, com janela explícita.
7. **Encerramento:** frase editável, assinatura discreta removível.
Cada cena declara o que exige e o que mostra em `evidence.limitations`.

**Clareza dos dados nos cards (regras):**
- **Rodapé do card:** só o que situa o número, no formato `Corrida · 1 jan a 16 dez 2026 · com esteira` (recorte, período curto e esteira só quando há atividade em esteira; "sem esteira" quando o usuário filtrou). A definição técnica da métrica (`evidence.metric`) não vai no card; fica no painel "Origem e limitações".
- **Mês parcial:** mês que o arquivo cobre só em parte aparece com contorno tracejado, asterisco no rótulo e nota "* dez: dados só até 16/12", e fica fora da média. Um mês parcial nunca é desenhado como mês completo.
- **Grades têm legenda** (o que é cada cor) e **gráficos de barras rotulam valores**: contagem em todas as barras dos dias da semana (inclusive "0", que é dado verdadeiro) e, nos meses, o maior, o menor (quando não colide com outro texto) e a linha de média.
- **Comparação de períodos:** os dois lados usam a mesma janela e dizem qual é (`2026 até 16/12`). Quando a janela é só parte do ano anterior, o ano anterior inteiro aparece como terceira barra tracejada (de referência) e na frase; se não couber no formato (quadrado), a barra cai e a frase mantém o valor. A diferença escrita sai dos valores já arredondados que aparecem no card, para quem subtrai na tela chegar no mesmo número.
- **Complemento do número:** uma linha em tipografia de exibição logo abaixo do número principal, com o selo da natureza em caixa alta (`ILUSTRATIVO`, `CONVERSÃO` ou `OBSERVADO`). Se não couber no formato, a linha sai (o quadrado é o primeiro a dispensá-la) antes de qualquer outro elemento; a informação nunca é cortada.
- **Duas faixas lado a lado (`duo`):** linhas empilhadas, cada uma com rótulo da faixa, número grande com unidade e um detalhe (distância e data); mesmo tamanho de número nas duas. A primeira tem filete de destaque. Texto curto no card (`cardText`) quando a explicação completa repetiria os números.
- **Rodapé e esteira:** métricas que nunca usam esteira (ritmo mais rápido, subida) dizem "sem esteira" no rodapé quando há esteira no recorte.
- **Placar de encerramento:** o ano em destaque e, abaixo, 2 a 4 números em duas colunas (km, corridas, maior dia somado ou média por corrida, maior numa só gravação), todos no mesmo tamanho (o maior em que o mais largo cabe na coluna), com unidade ao lado e rótulo embaixo. A primeira célula tem filete de destaque. A frase de explicação não é desenhada (repetiria os números; segue no texto alternativo) e volta a aparecer se o usuário editar o subtítulo.
- **Tipografia:** o sinal de menos é o tipográfico (U+2212), nunca o hífen; número e artigo de uma letra ficam presos à palavra seguinte para nenhuma linha terminar com eles.

## 18. Direção de arte v2: blocos de cor, fichas e composições novas (Fase 13)
Pedido do usuário: mais energia e variedade entre os cards, com inspiração **conceitual** em retrospectivas esportivas. Vale a regra da seção 10: nada de copiar layout, ilustração, marca ou identidade de terceiros. O que se aproveita é só o princípio geral (cada card com identidade de cor própria, números dominantes, módulos com rótulo). Fora de escopo, por regra: lugares, cidades e países (o CSV não tem GPS), selos de julgamento sem estatística, brilhos e sombras decorativas, foto da pessoa (fica para uma etapa à parte, só local).

**Blocos de cor por cena.** O fundo de cada cena pode mudar de tom dentro da paleta escolhida (nunca cor gerada):
**Controle do usuário (no app):** Personalizar > Aparência > "Blocos de cor": *Automático: uma cor por cena* (padrão) ou *Sempre o fundo da paleta*. A escolha vale para a prévia e para o PNG, que usam o mesmo SVG.

| Tom | Fundo | Texto | Uso típico (automático) |
|---|---|---|---|
| `base` | fundo da paleta | texto da paleta | cenas de leitura (ritmo mensal, equivalência, subida) |
| `destaque` | cor de destaque da paleta | cor escura da paleta | abertura, encerramento, maior corrida |
| `claro` | cor do texto da paleta | cor do fundo da paleta | números do ano, tempo, consistência, melhor ritmo |
- Cores fixas em `design/tokens.ts` (`TONES`), sem opacidade; `tests/unit/tones.test.ts` calcula o contraste de cada par (texto, apoio e destaque com pelo menos 4,5:1 sobre o fundo, e texto principal com pelo menos 4,5:1 sobre as fichas).
- **Papel e Tinta não tem o tom `destaque`**: o laranja-avermelhado dá só 4,5:1 com o texto escuro, sem margem para um texto de apoio distinguível. O tom pedido cai para `base`, nunca para uma cor inventada.
- O tom automático depende só da cena (`autoTone(id)`), não da ordem nem do que o usuário ativou, e o resultado é o mesmo SVG na prévia e no PNG. O usuário poderá fixar "sempre fundo da paleta" (etapa 3).
- Nas fichas e blocos internos só se usa o texto principal; o texto de apoio (`muted`) não tem contraste garantido sobre `line`.

**Fichas e raio.** Um único raio (`RADIUS`, 28 px) para blocos e fichas; sem sombras. A ficha principal usa o destaque como fundo e as demais usam o tom de linha.

**Composições novas** (já são descobertas do motor desde a etapa 2; ver `docs/DATA_CONTRACT.md` §13 para as regras, os mínimos e as limitações; todas desenhadas só com dados já calculados):
1. **Mosaico de fichas** (`mosaic`): a ficha principal (distância) ocupa a coluna da esquerda e as outras empilham à direita; em área larga e baixa (quadrado), a principal fica em cima. O rótulo vai no topo da ficha e o número encostado na base. Ficha sem dado não existe (nunca vira zero).
2. **Dias ativos por mês** (`month-dots`): um ponto por dia do mês, em blocos de 7 colunas, com a contagem do mês no canto. Dia com atividade = ponto grande e na cor de destaque; dia sem atividade = ponto pequeno (a informação não depende só da cor). Mês fora do arquivo vira "sem dados" (nunca zero); mês parcial leva asterisco e uma nota por mês ("* dez: dados só até 16/12") e nunca é o destaque. Empate no topo: os dois meses são destacados e a frase diz "com N cada". O número de colunas de meses (1, 2, 3, 4 ou 6) é escolhido para maximizar o ponto.
3. *(Pilhas por faixa, `unit-stacks`, foram removidas: a cena de faixas de distância deu lugar às histórias de relações abaixo.)*

**18.4 Histórias de relações** (todas com os números já calculados no motor; o desenho nunca recalcula):
- **Par de corridas** (`twins`): dois painéis (empilhados em área alta, lado a lado no quadrado) com data, distância e ritmo; o primeiro na cor de destaque e o segundo no tom de linha. O intervalo em dias fica numa linha própria.
- **Régua de marcos** (`ruler`): eixo do período com círculos nos marcos; rótulos alternam acima e abaixo do eixo para nunca se encostarem, e o conjunto fica centrado na área. As pontas do período não levam data (o rodapé já diz).
- **Relógio de 24 h** (`clock`): faixa de 24 h com a janela entre o horário mais cedo (bloco acima) e o mais tarde (bloco abaixo); as marcas de 6, 12 e 18 h somem do rótulo quando o conector de um marcador passa por cima.
- **Nuvem de pontos** (`scatter`): distância na horizontal e ritmo na vertical com o mais rápido em cima; a legenda explica os realces e que cada ponto é uma gravação.

**Verificação (obrigatória a cada mudança de composição):** `node scripts/qa/build.mjs <pasta>/qa.js && node scripts/qa/run.mjs <pasta>/qa.js` confere, no navegador com as fontes reais, texto dentro das margens de segurança, textos sem sobreposição e formas dentro da arte em todas as cenas × formatos × paletas × tons (resultado atual: 2.556 variações, 0 problemas). Além disso, inspeção visual dos PNGs.

## 15. Movimento
Animação só quando ajuda a entender: entrada de número (contagem curta), crescimento de barras, avanço entre cenas. Duração ≤ 600 ms, easing suave, nada em loop. `prefers-reduced-motion` desliga tudo e mostra o estado final. A exportação PNG é sempre o estado final estático.

## 16. Exportação e fidelidade
- Cada cena é um **SVG autocontido** com fontes embutidas (base64 no próprio SVG) e tokens inline, rasterizado em `canvas` no tamanho exato (1080×1920, 1080×1350, 1080×1080), sem escala de dispositivo implícita.
- A **prévia usa o mesmo SVG** que a exportação (uma só fonte de verdade), apenas reduzido por CSS.
- Individual: um PNG por cena. Sequência: todas as cenas ativas, em ordem, com nomes `ritmo-wrapped-AAAA-NN-slug.png`. ZIP: escritor próprio, **método “armazenado”** (PNG já é comprimido), sem dependência.
- Verificação obrigatória: dimensões exatas, texto dentro das margens, acentos, valores extremos (`0`, `12`, `3.456,78 km`), título curto e longo, meses sem dados e dados ausentes. Inspeção **visual real** dos PNGs, não só teste de dimensão. Isso exige um navegador automatizado (ver plano, decisão D2).
- Nada de captura de tela da interface.

## 17. Acessibilidade das cenas
Cada prévia tem texto alternativo gerado da mesma descoberta (“Sua maior sequência foi de 9 dias, de 3 a 11 de março”); foco de teclado visível em toda a edição; contraste conforme a seção 13; texto essencial ≥ 30 px na arte; sem informação só por cor.

## 19. Foto do usuário nos cards
A foto é opcional e vem do próprio usuário; o app nunca sugere, busca nem gera imagem.
- **Onde cabe:** em qualquer cena. O layout reserva uma faixa de pelo menos 240 px para a foto (reduzindo título e explicação até o mínimo legível) e só omite a foto quando, mesmo assim, não cabe; nesse caso o painel avisa. Em geral cabe no Stories e na maioria das cenas do feed e do quadrado.
- **Composição:** em cenas com gráfico ou em área alta, a foto ocupa o topo do herói (até 60% da altura) e o conteúdo fica embaixo; em cena só de número em área larga e baixa (quadrado), a foto fica à esquerda (46% da largura) com o número ao lado. Cantos com o raio dos blocos (`RADIUS`), recorte em "cobrir", sem filtro, sem moldura decorativa, sem gradiente. A foto respeita as margens de segurança como qualquer elemento.
- **Controles:** escolher/trocar, aproximar (1× a 3×), posição horizontal e vertical, remover. Alvos de toque de 44 px.
- **Mesma fonte de verdade:** a foto entra no mesmo SVG da prévia e do PNG como `<image>` com data URL; a imagem sempre cobre a caixa (testado) e o texto continua legível porque a foto nunca fica sob o texto.
- **Privacidade:** o arquivo é lido no navegador, reduzido a no máximo 1600 px e regravado como JPEG num canvas, o que descarta metadados (localização e data da foto original). Fica só na memória da aba (não vai para IndexedDB nem para fora): recarregar a página apaga. Só se aceita data URL de imagem em base64; qualquer outra coisa é ignorada.
- **Acessibilidade:** a descrição da cena acrescenta "Com foto escolhida por você"; o campo de foto tem rótulo e foco visível.

## 20. Histórias humanas e movimento
**Voz.** Títulos curtos e específicos, que falam do que aconteceu naquele dia ("Um sábado em três partes", "O ano começou com 20,0 km", "Feriado também é dia de correr", "Às 04:49 você já estava correndo"). Nada de motivo, emoção ou clima inventados: cada frase sai de um número do arquivo (contrato em `docs/DATA_CONTRACT.md` §13).

**Composições novas** (`design/scenes/charts.ts`): `parts` (total no topo e uma linha por gravação: horário, barra proporcional à distância e quilômetros), `bookends` (a linha do ano com a primeira e a última corrida; reaproveita a mesma composição do relógio de 24 h, `edges`, com recuo de 36 px nas pontas para os círculos respeitarem a margem), `holidays` (uma linha por feriado: data, nome e quilômetros do dia, até 6) e `splitdays` (barras de dias com 1, 2 e 3 ou mais gravações, as de "mais de uma" em destaque). "Cada passo conta" usa o número grande e a palavra "estimados" na unidade.

**Movimento (só na prévia).** `SceneOptions.motion` liga animações CSS dentro do próprio SVG (`MOTION_CSS`): textos e gráfico sobem e aparecem em sequência, barras crescem da esquerda, marcadores surgem de pequenos, no máximo 0,8 s por elemento e sem loop. Os números grandes contam de zero até o valor em cerca de 1 s (JavaScript da prévia, marcador `data-count`; só números com separador ou vírgula, nunca anos). **O PNG exportado nunca anima**: `renderScene` sem `motion` não escreve nenhuma animação, então o arquivo é sempre o quadro final, igual à prévia parada (testado: retirando as envolturas, o SVG animado é idêntico ao do PNG). `prefers-reduced-motion` desliga as animações e a contagem; a prévia mostra o quadro final.

**Reproduzir.** Botão redondo de 44 px na linha dos indicadores de cena (visível também no celular), com rótulo acessível "Reproduzir/Pausar". Avança uma cena a cada 6,5 s, o indicador da cena atual vai enchendo, para na última cena e pausa sozinho com a aba oculta, com o painel Personalizar aberto ou durante uma exportação. Tocar numa cena ou usar as setas continua funcionando durante a reprodução.

## 21. Marco de 2.000 km: uma casa por quilômetro
Cena `km-grid` (família `milestone`, pontuação 92, tom Destaque). Existe só quando a soma do recorte passa de **2.000 km** (e até 4.000 km); abaixo disso vale a regra `milestone` (linha de acumulado). O marco é o maior múltiplo de 500 km cruzado, hoje sempre 2.000 ou mais.
- **Desenho:** uma casa quadrada por quilômetro completado, em ordem cronológica; cada mês começa numa linha nova, com o nome na margem esquerda, o que torna a grade um histograma de casas por mês. Meses sem atividade não aparecem. A última casa é maior e ligada por um traço à frase "2.000º km: DD de mês, gravação de X km".
- **Dados:** cada quilômetro completo pertence ao mês da gravação que o completou; os meses somam exatamente o marco (testado à mão). A data é a da gravação que ultrapassou o marco, e a cena registra essa limitação.
- **Arranjo:** o número grande fica em cima (Stories) ou ao lado (quadrado), o que der casas maiores; a casa mede 78% do passo da grade. Altura mínima do herói: 440 px.
- **Movimento (só na prévia):** os meses aparecem em sequência e a última casa surge por último; o PNG sai sempre no quadro final.
- **Limitação de leitura:** em 2.000 casas, cada uma mede cerca de 7 a 10 px no formato 1080; no celular a grade se lê como textura e blocos por mês, e a precisão está no número e na legenda, não em contar casas.
