# Usabilidade, com prioridade no celular

Documento do harness. Complementa `PRODUCT_SPEC.md` (§14 e §15), `VISUAL_SYSTEM.md` (§8) e `IMPLEMENTATION_PLAN.md` (Fase 11). Regra 24 do `CLAUDE.md`.

## 1. Por que este documento existe

Pedido do usuário: "a usabilidade, ao todo, está muito ruim; no celular tem que rolar até embaixo para compartilhar o card; esse é só um exemplo".

A premissa do produto é que a pessoa chegue do arquivo ao PNG compartilhável em poucos passos. A maior parte do público vai abrir o site no celular (é onde se compartilha para Stories e WhatsApp). Hoje o app foi desenhado como uma ferramenta de duas colunas, e no celular ele só empilha tudo em uma coluna. O resultado é que a ação principal, compartilhar, fica no fim de uma página muito longa.

## 2. Diagnóstico medido

Medido em 2026-12-18, no navegador (Chromium com a emulação de um iPhone 13: tela útil de 390 × 664 px), com um CSV sintético de 9 cenas. Não foi medido em aparelho real; os números mostram a ordem de grandeza.

| O que | Posição ou valor | Em telas de 664 px |
|---|---|---|
| Altura total da retrospectiva | 5.019 px | 7,6 |
| Abas "Retrospectiva" e "Painel" | 459 px | 0,7 |
| Filtros (ano, esteira) | 750 px | 1,1 |
| **A cena (o card)** | **1.029 px**, com 269 × 478 px | **1,5** |
| Anterior e Próxima | 1.521 px | 2,3 |
| Aparência, Textos, Cenas (edição) | de 1.789 a 3.840 px | de 2,7 a 5,8 |
| **Exportar** | **3.840 px** | **5,8** |
| **Botão de baixar a cena** | **3.980 px** | **6,0** |
| Revisão da importação: botão Confirmar | 2.468 px, página de 2.578 px | 3,7 |
| Painel (Meu ano e Evolução) | 4.453 px | 6,7 |
| Elementos de toque menores que 44 × 44 px | 57 | |

Para compartilhar, a pessoa rola mais de 5 telas depois de ver o card, atravessando três painéis de edição que a maioria nem vai usar.

## 3. Problemas encontrados

1. **A ação principal está no fim.** Exportar fica depois de Aparência, Textos e Cenas. O caminho "ver o card, compartilhar" não existe: são dois lugares separados por 2.800 px.
2. **A cena não é a primeira coisa.** Antes dela há a marca, o aviso de dados, o convite de guardar, duas linhas de abas e os filtros. A cena só começa na 1,5ª tela. O convite de "Lembrar neste navegador" que adicionamos ocupa cerca de 330 px acima de tudo: foi uma correção para o problema de achar a opção, mas piorou a primeira tela.
3. **A cena é pequena.** Mede 269 px de largura em uma tela de 390 px, porque a altura é limitada a 72% da altura da tela. Sobra faixa vazia dos lados, e o texto do card fica pequeno para ler.
4. **Edição e exportação misturadas.** Quem só quer ver e compartilhar convive com formulários de edição de texto e reordenação. Ferramentas de quem personaliza ficam no mesmo nível da ação de quem só quer enviar.
5. **Navegação pensada para teclado e mouse.** A dica diz "use as setas do teclado" em um aparelho sem teclado. Não há deslizar para trocar de cena. As 9 bolinhas de cena têm 24 px, difíceis de tocar.
6. **Alvos de toque pequenos.** 57 elementos abaixo de 44 × 44 px (bolinhas de 24 px, caixas de seleção de 13 px, listas de seleção com 37 px de altura).
7. **Abas em duas linhas.** "Painel (Meu ano e Evolução)" é longo e quebra em outra linha, empurrando o conteúdo.
8. **Importação com o botão no fim.** A revisão tem 2.578 px, e o botão Confirmar fica a 3,7 telas. Para a maioria dos arquivos, o resumo essencial cabe em menos de uma tela.
9. **Altura em `vh`.** No Safari do iPhone, `100vh` ignora a barra de endereço que aparece e some, e cortes aparecem. Falta usar `dvh` e a área segura (`safe-area-inset`).
10. **Tela cheia como botão escondido.** A experiência mais natural no celular, a de histórias, é opcional e fica abaixo da cena.

## 4. Princípios

- **U1. A cena primeiro.** Ao entrar na retrospectiva, o card ocupa a maior parte da primeira tela. Nada de formulário antes dele.
- **U2. Uma ação principal sempre à mão.** "Compartilhar" (ou "Baixar", quando o navegador não compartilha arquivos) fica numa barra fixa na parte de baixo da tela, na zona do polegar, em qualquer cena. Ver o card e enviá-lo não exige rolar.
- **U3. Personalizar é opcional e fica recolhido.** Formato, paleta, textos, ordem das cenas, filtros e a sequência completa ficam em um painel que a pessoa abre ("Personalizar"), fora do caminho principal. Quem não abre nunca vê.
- **U4. Entrada nativa do celular.** Toque e deslize para trocar de cena, indicador de progresso segmentado como em histórias, sem dica de teclado em aparelhos de toque (a dica só aparece com mouse e teclado).
- **U5. Alvos de toque de pelo menos 44 × 44 px**, com espaço entre eles. Os controles pequenos ganham área de toque maior, mesmo quando o desenho continua pequeno.
- **U6. Um passo de cada vez na importação.** O botão de confirmar fica fixo na parte de baixo, o resumo é curto, e o que é opcional (guardar neste navegador, avisos longos) fica recolhido ou dispensável.
- **U7. Cabeçalho enxuto.** Marca e menu de dados em uma linha; abas de uma linha com nomes curtos ("Retrospectiva", "Painel"); avisos e convites compactos e dispensáveis, sem empurrar a cena para baixo.
- **U8. Medir, não opinar.** Cada orçamento da seção 5 vira um teste. Mudou o layout, os testes dizem se piorou.

Os princípios valem junto com as regras de sempre: texto em português, acessibilidade, privacidade (nada de envio a terceiros), sem emojis, sem gradientes e sem simular publicação automática. Ações que apagam dados continuam pedindo confirmação.

## 5. Orçamentos de usabilidade (mensuráveis)

Medidos em 360 × 640 e 390 × 664 (celular) e em 768 × 1024 (tablet). No computador, o layout de duas colunas continua.

| # | Orçamento | Hoje |
|---|---|---|
| B1 | Ao abrir a retrospectiva, a cena inteira aparece na primeira tela, sem rolar | falha (1,5 tela abaixo) |
| B2 | "Compartilhar" ou "Baixar" acionável sem rolar, em todas as cenas (barra fixa) | falha (6,0 telas) |
| B3 | A cena é o maior elemento da tela: pelo menos 60% da altura visível (o limite é a altura, porque o Stories é 9:16; a largura sobra) | falha (269 de 390 px) |
| B4 | Do card ao arquivo ou à folha de compartilhamento: no máximo 2 toques | falha (rolagem + 1 toque) |
| B5 | Página da retrospectiva com os painéis recolhidos: no máximo 3 telas de altura | falha (7,6) |
| B6 | Todo controle interativo com pelo menos 44 px de altura (exceto link dentro de texto corrido). Exceção documentada: os segmentos de progresso das cenas têm 44 px de altura e a largura é dividida entre as cenas (mínimo de 24 px, WCAG 2.5.8), porque a navegação principal é deslizar e tocar nas bordas | falha (57) |
| B7 | Revisão da importação: "Confirmar" visível sem rolar, resumo essencial em até 1,5 tela | falha (3,7) |
| B8 | Nenhuma rolagem horizontal, em nenhuma tela | passa (já testado) |
| B9 | A barra fixa não cobre a cena nem o conteúdo, e respeita a área segura (notch, barra inferior) | a verificar |
| B10 | Funciona com o teclado na tela aberto, ao editar um texto | a verificar |

## 5.1 Resultado do incremento 1 (2026-12-18)
Medido com o mesmo CSV sintético, em três tamanhos de tela. Todos os números são de navegador emulado, não de aparelho real.

| Orçamento | Antes (390 × 664) | Depois: 390 × 664 | 360 × 640 | 430 × 740 |
|---|---|---|---|---|
| B1 cena inteira na primeira tela | falha (cena a 1,5 tela) | **sim** (cena de 155 a 587 px) | **sim** | **sim** |
| B2 compartilhar sem rolar | falha (6,0 telas) | **sim** (barra fixa a 601 px) | **sim** | **sim** |
| B3 cena em % da altura | 72% (mas abaixo da dobra) | **65%** (243 × 432 px) | 64% | 69% |
| B5 altura da página | 7,6 telas | **2,4 telas** | 2,4 | 2,1 |
| B6 controles abaixo de 44 px de altura | 57 | **0** (só as caixas de seleção, cujo alvo é a linha inteira do rótulo de 44 px) | | |
| B8 rolagem horizontal | não | não | não | não |

O que mudou no layout: cabeçalho e abas de uma linha ("Painel" no lugar de "Painel (Meu ano e Evolução)", com o nome completo para leitores de tela); cena com a altura da tela menos o cabeçalho e a barra de ações (`dvh` e área segura); progresso em segmentos no topo da cena (alvo de 44 px); deslizar para os lados troca de cena; barra fixa com Compartilhar (quando o navegador compartilha arquivos), Baixar PNG e Personalizar; ferramentas (filtros, aparência, textos, cenas, sequência e ZIP, origem) recolhidas atrás de "Personalizar", com foco, Esc e botão Fechar; avisos de período e o convite de guardar dados passam para depois da cena; ao abrir a retrospectiva a página volta ao topo.

Correções que a medição forçou: (1) a página continuava rolada até o botão Confirmar da revisão, e a pessoa caía no meio da retrospectiva (acontecia antes também); (2) o aviso "Período parcial" empurrava a cena 90 px para baixo e passou para depois dela, porque o rodapé do card já informa o período; (3) o orçamento B3 que eu havia escrito (90% da largura) era incompatível com B1 em Stories 9:16 e foi reescrito acima.

Fica para os próximos incrementos: o painel "Personalizar" ainda é uma seção que se abre na página, não um painel que sobe de baixo (incremento 2); a importação continua com o botão Confirmar no fim (incremento 3); o painel de números (Meu ano e Evolução) não foi tocado.

## 6. Padrão de layout no celular (proposta)

```
+------------------------------+
| Ritmo Wrapped        [Dados] |  cabeçalho de 1 linha
| Retrospectiva | Painel       |  abas de 1 linha
| [2026 · com esteira]      v  |  chip dos filtros (abre painel)
| ============================ |  progresso segmentado (toque/deslize)
| |                          | |
| |        A CENA            | |  ocupa a largura útil
| |                          | |
| |                          | |
| [Compartilhar] [Baixar] [Personalizar]  <- barra fixa embaixo
+------------------------------+
```

- **Barra fixa inferior:** "Compartilhar" como ação principal (quando o navegador compartilha arquivos), "Baixar" ao lado, e "Personalizar" abrindo o painel. Usa `env(safe-area-inset-bottom)`.
- **Painel "Personalizar":** painel que sobe de baixo, com Aparência (formato, paleta, assinatura), Textos desta cena, Cenas (ordem, remover, adicionar), Sequência completa e ZIP, e Origem e limitações. É acessível como diálogo: foco preso, fecha com a tecla Esc e devolve o foco ao botão que o abriu.
- **Filtros:** viram um chip no topo ("2026 · com esteira") que abre os mesmos controles no painel. O texto "Escopo: corrida" continua visível.
- **Convite de guardar dados:** uma linha com um botão e um "Agora não" que dispensa, no lugar do cartão grande. Continua sem gravar nada antes do toque.
- **Altura:** a cena usa `dvh` (altura que acompanha a barra do navegador) e limita-se ao espaço entre o topo e a barra fixa, mantendo a proporção do formato.
- **Tela cheia:** continua disponível; a barra de progresso e a barra fixa seguem acessíveis.
- **Computador:** duas colunas como hoje, mas com a mesma barra de ações junto à cena, para o mesmo caminho curto.

### Importação no celular
Etapas curtas: escolher o arquivo, ver o resumo (linhas lidas, atividades válidas, período, avisos relevantes), confirmar. Botão "Confirmar importação" fixo embaixo. Detalhes e avisos longos ficam em seções recolhidas, abertas quando há erro ou aviso bloqueante. A escolha de guardar neste navegador fica visível perto do topo, desmarcada por padrão.

## 7. Decisões que dependem do usuário

- **UX1 — Onde ficam as ferramentas de personalização:** painel que sobe de baixo (*recomendado*, cabe no polegar e mantém o card à vista) ou seções recolhidas na própria página.
- **UX2 — Ação principal fixa:** "Compartilhar" como botão de destaque da barra, com "Baixar" ao lado (*recomendado*), ou só um botão.
- **UX3 — Modo de histórias como padrão no celular:** abrir direto em tela cheia, com a barra de ações sobreposta. *Não recomendado como padrão*: esconde as abas e os dados; manter como opção.

## 8. Como verificar

- Testes de ponta a ponta com `getBoundingClientRect` nas medidas B1 a B9, em 360 × 640, 390 × 664 e 768 × 1024, nos três motores (Chromium, WebKit, Firefox).
- Um teste que mede a distância de rolagem até "Compartilhar" e falha se ela for maior que 0.
- Conferência visual de capturas de tela da primeira tela, com a barra fixa e com o painel aberto.
- Revisão do mesmo fluxo no teclado e com leitor de tela (rótulos, foco, ordem).
- Teste em aparelho real (iPhone e Android) antes de considerar a fase concluída: a emulação não reproduz a barra do Safari, o teclado na tela nem o gesto de voltar.

## 9. O que continua valendo (não regredir)

Privacidade e processamento local; preview e PNG vindos do mesmo SVG; formatos 1080 × 1920, 1080 × 1350 e 1080 × 1080; texto que não cabe bloqueia a exportação; acessibilidade básica já testada (idioma, atalho de pulo, nomes e foco); movimento reduzido respeitado.
