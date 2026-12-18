# Product spec — Ritmo Wrapped

## 1. Visão do produto
Uma retrospectiva anual pessoal de atividade física, começando por corrida e pelo CSV do Garmin Connect. A pessoa importa seu arquivo, escolhe um ano e recebe uma narrativa visual com números, tendências e cards compartilháveis.

A experiência deve ser simples para quem não é técnico, mas confiável o bastante para quem acompanha os próprios treinos.

### Diferencial (revisão de direção)
Mostrar quantos quilômetros a pessoa correu não é diferencial: qualquer aplicativo faz isso. O diferencial é **descobrir quais dados realmente merecem ser lembrados e apresentá-los de um jeito de que a pessoa tenha orgulho de compartilhar**. Por isso o produto tem duas camadas com papéis distintos:
- **Retrospectiva narrativa (prioridade máxima):** experiência editorial digital, conduzida por um motor de descobertas que escolhe as histórias que o histórico daquela pessoa sustenta.
- **Transparência (apoio):** painel "Meu ano" e "Evolução", para quem quer conferir a origem de cada número. Não é a vitrine.

O resultado não deve parecer um painel de academia, um relatório esportivo convencional nem uma coleção de cartões com números. A meta emocional: a pessoa pensar “esse foi o meu ano correndo — quero mostrar isso”.

## 2. Público e necessidades
- Corredores que usam Garmin Connect e querem rever o ano.
- Pessoas que gostam de compartilhar conquistas sem montar artes manualmente.
- Usuários que querem descobrir padrões no próprio histórico, sem precisar usar planilhas.

## 3. Proposta central
“Transforme seu ano de treinos em uma história que dá vontade de compartilhar.”

## 4. Escopo do MVP
### Incluído
- Importação local de CSV.
- Preview e validação antes de confirmar.
- Detecção de colunas e mapeamento assistido.
- Filtragem por ano e tipo de atividade.
- Dashboard anual enxuto e transparente (apoio à retrospectiva).
- **Motor de descobertas:** regras determinísticas que avaliam, pontuam e selecionam histórias verificáveis (seção 13).
- **Retrospectiva narrativa** em sequência adaptativa, com remoção e reordenação de cenas (seção 8).
- Insights determinísticos e explicáveis, cada um com origem e limitações.
- Galeria de templates.
- Personalização de título, subtítulo, cor e formato.
- Exportação PNG individual, da sequência completa e, se estável, ZIP com todos os cards.
- Exclusão dos dados locais.
- Tratamento de dados ausentes e anos parciais.

### Não incluído inicialmente
- Login Garmin ou integração não oficial.
- Publicação automática no Instagram.
- Sincronização em nuvem.
- Rede social, ranking público ou comparação com outras pessoas.
- Coaching, prescrição de treino, diagnóstico ou avaliação clínica.
- IA externa que recebe dados pessoais.
- Suporte completo a FIT/TCX/GPX antes de validar CSV.
- Exportação de vídeo animado.
- Mapas, trajetos, locais visitados e percursos recorrentes: o CSV de resumo **não contém GPS**. Dependem de FIT/GPX/TCX, que continuam fora do escopo até o fluxo CSV estar estável.
- Clima, relevo detalhado, parciais por quilômetro e recordes de 1/5/10 km: não existem no CSV de resumo.
- Qualquer descoberta que dependa de dado que o arquivo não tem (clima, lesão, motivação, história pessoal).

## 5. Jornada principal
1. Tela inicial explica o produto e a privacidade.
2. Usuário escolhe CSV exportado do Garmin Connect.
3. Sistema detecta cabeçalhos, separador, encoding e colunas.
4. Sistema mostra preview, alertas e campos reconhecidos.
5. Usuário confirma importação.
6. Sistema mostra a cobertura temporal e modalidades identificadas.
7. Usuário seleciona ano e, se desejar, modalidade.
8. Dashboard mostra os principais indicadores.
9. O motor de descobertas seleciona as histórias que os dados sustentam; a retrospectiva as narra em sequência, omitindo o que não tem dados suficientes.
10. Usuário percorre a retrospectiva, remove ou reordena cenas, edita os textos permitidos e vê a prévia fiel ao arquivo final.
11. Usuário exporta PNG de uma cena, da sequência completa ou ZIP, e compartilha manualmente.

## 6. Navegação
- Início / Importar
- Meu ano
- Retrospectiva
- Evolução
- Criar cards
- Configurações / Privacidade

Não criar páginas vazias só para preencher navegação. Se necessário, usar navegação por abas na primeira versão.

## 7. Dashboard
Apresentar, quando disponíveis:
- distância total no ano;
- total de atividades elegíveis;
- tempo total;
- dias ativos;
- média de distância por corrida;
- maior distância em uma atividade;
- mês com maior volume;
- gráfico de distância por mês;
- distribuição por tipo de atividade;
- melhor resultado observado em uma atividade, com definição explícita.

Cada KPI deve ter rótulo, unidade, definição acessível e indicação de cobertura quando relevante.

## 8. Roteiro da retrospectiva
Experiência modular e sequencial. Cada cena é preenchida por **uma descoberta** (seção 13); a sequência é montada a partir do que os dados sustentam. Papéis narrativos de referência, não obrigação:
1. **Abertura:** apresenta o ano e a identidade visual (“Meu ano em movimento”, ano e período realmente coberto).
2. **O ano em números:** os poucos indicadores mais representativos (nunca seis KPIs pequenos).
3. **A dimensão da jornada:** uma estatística visualmente surpreendente (por exemplo, equivalência ilustrativa de distância, claramente rotulada).
4. **O ritmo do ano:** distribuição mensal e evolução observada.
5. **A conquista em destaque:** o feito mais relevante que os dados sustentam.
6. **A descoberta inesperada:** um padrão ou curiosidade individual (dia da semana, horário, sequência, retomada).
7. **O retrato da consistência:** frequência e regularidade, se mensuráveis.
8. **Encerramento:** síntese pessoal, com a cena preparada para compartilhamento e frase editável.

Regras:
- A sequência **não força** 8 cenas. Mostra só as válidas e, quando faltar dado, omite ou sugere alternativa.
- **Sem repetição disfarçada:** duas cenas não podem comunicar a mesma informação com outra aparência. O motor aplica diversidade por família de métrica.
- Deve ser interessante para quem corre distâncias curtas, começou recentemente ou teve poucos treinos: o limiar de cada descoberta é relativo ao histórico da própria pessoa, e há uma retrospectiva enxuta (mínimo de 3 cenas) para históricos pequenos.
- O usuário pode remover, reordenar e adaptar cenas, e não é obrigado a compartilhar todas.
- Anos parciais são anunciados na abertura e nas comparações.

## 9. Insights permitidos
(O catálogo completo, com requisitos de dados e limitações, está na seção 13 e no `DATA_CONTRACT.md`.)
Exemplos:
- “Seu mês de maior volume foi [mês].”
- “Você registrou atividades em [n] dias diferentes.”
- “Sua atividade mais longa registrada teve [distância].”
- “Você percorreu [distância] no ano selecionado.”
- “O volume do período foi [x]% maior/menor que o período comparável.”
- “A maior semana registrada teve [distância].”
- “Sua maior sequência de dias com corrida foi de [n] dias.”
- “Você correu mais às [dia da semana]: [n] de [total] corridas.”
- “Você passou de 1.000 km no ano em [data].”

Regras:
- Exibir base de comparação e período.
- Não comparar ano incompleto com ano completo sem aviso.
- Não gerar percentuais se o denominador for zero.
- Não apresentar “melhora” como causalidade.
- Evitar conclusões de saúde ou aptidão.
- Se faltarem dados, omitir ou indicar “dados insuficientes”.
- Não inventar emoções, motivações, recordes, clima, lesões, histórias pessoais ou causalidade. Texto de cena descreve o que os dados mostram, não o que a pessoa sentiu.
- “Evolução” só com comparação metodologicamente válida (mesma faixa de distância, amostra mínima, mesma base de tempo, sem esteira misturada) e descrita como diferença observada, nunca como melhora causada por algo.

## 10. Experiência de importação
Mensagens claras:
- CSV reconhecido.
- Quantidade de linhas lidas.
- Atividades válidas.
- Linhas ignoradas e motivo.
- Colunas não reconhecidas.
- Possíveis duplicações.
- Intervalo de datas encontrado.
- Modalidades identificadas.

Não falhar silenciosamente. Permitir cancelar antes de salvar.

## 11. Privacidade
- Processamento no navegador no MVP.
- Não transmitir CSV, localização ou métricas a terceiros.
- Não exigir cadastro.
- Explicar onde os dados ficam armazenados.
- Botão “Apagar meus dados” com confirmação.
- Se persistência for usada, documentar como remover os dados.
- **Decisão (Fase 9):** persistência opcional no IndexedDB do navegador, desligada por padrão ("Lembrar neste navegador"), oferecida na revisão da importação. Com ela ligada, os dados abrem sozinhos nas próximas visitas e só um arquivo novo é pedido. Guarda apenas data/hora, modalidade, distância, tempos, ritmo médio e elevação; nunca título, frequência cardíaca, cadência, calorias nem o CSV. "Apagar meus dados" (e desmarcar a opção) remove memória e banco e confere que não restou nada. Reimportar o mesmo arquivo não duplica atividades (mesmo id).
- Não incluir coordenadas GPS em cards, salvo pedido explícito e futuro.

## 12. Critérios de aceite do produto
- Cada descoberta exibida tem estatística verificável, explicação simples, origem dos dados e limitações; nenhuma é preenchida com número fictício.
- A retrospectiva conta uma história (abertura, escala, destaque, descoberta, encerramento) em vez de listar estatísticas.
- Funciona com históricos pequenos, grandes, incompletos e com meses sem atividade.
- A prévia corresponde ao PNG exportado (dimensões exatas, sem cortes).
- Um usuário consegue importar seu arquivo sem editar manualmente o CSV.
- Se o cabeçalho for desconhecido, o sistema pede mapeamento.
- O usuário entende a origem de cada número.
- As estatísticas não incluem modalidades indevidas.
- A retrospectiva se adapta aos dados disponíveis.
- O card exportado é legível, nítido e compartilhável.
- Nenhuma estatística fictícia aparece no fluxo real.
- O app funciona em desktop e mobile.

## 13. Motor de descobertas
Camada de domínio (`domain/discoveries/`, funções puras) que decide **quais histórias contar**. Não renderiza nada.

### 13.1 Contrato de uma descoberta
Cada descoberta tem obrigatoriamente:
1. **Título** curto e memorável (pt-BR, sem emoji).
2. **Estatística** calculada e verificável (valor bruto e valor formatado).
3. **Explicação** simples do significado, sem inferir saúde, emoção ou causa.
4. **Sugestão de apresentação visual** (tipo de composição).
5. **Origem e limitações:** métrica, base de tempo, período, atividades usadas e excluídas, colunas de origem e ressalvas.
Mais: papel narrativo, família de métrica (para diversidade), pontuação de relevância e nível de confiança. Tipo exato em `DATA_CONTRACT.md` §13.

### 13.2 Seleção e ordenação
1. Cada regra declara os **dados mínimos**. Sem eles, a descoberta não existe (nunca “zero”).
2. As elegíveis recebem **pontuação** (relevância para aquele corredor, rareza do padrão, força do contraste) e confiança.
3. Aplica-se **diversidade**: no máximo uma descoberta por família de métrica no núcleo da sequência; redundâncias são descartadas.
4. A sequência é ordenada pelos papéis narrativos (seção 8). Alvo: 6 a 9 cenas; mínimo 3; abaixo disso, retrospectiva enxuta com aviso.
5. O resultado é determinístico: mesmos dados, mesma sequência. Empates se resolvem por regra documentada (ex.: atividade mais antiga).
6. Cada descarte tem motivo registrável (útil para testes e para “por que não vejo X?”).
7. O número de cenas **cresce com o histórico** (1 cena de núcleo a cada 3 atividades, de 1 a 7) e uma mesma atividade nunca é o assunto de duas cenas.
8. Limiares são relativos ao histórico da própria pessoa quando possível (ex.: um intervalo só é “retomada” se for bem maior que o intervalo habitual dela).

### 13.3 Catálogo inicial (suportado pelo CSV de resumo)
Distância total · tempo cronometrado · atividades e dias com corrida · ganho de elevação (quando presente) · mês de maior volume e ritmo mensal · maior corrida · maior dia (soma de sessões do mesmo dia) · maior semana · maior sequência de dias e de semanas com corrida · dia da semana mais frequente · horário preferido de início · retomada após intervalo longo · marco de distância acumulada (500/1.000/… km) · primeira corrida do ano acima de 10 km / 21,1 km / 42,195 km · melhor ritmo médio encontrado (distância mínima) · comparação anual em janela equivalente · evolução de ritmo em faixa de distância equivalente · equivalências ilustrativas (maratonas, voltas ao mundo) · modalidades além da corrida como indicador próprio.
Cada item, seus requisitos e limitações estão em `DATA_CONTRACT.md` §12–§14.

### 13.4 Indisponível por enquanto
Mapas, trajetos, locais e percursos recorrentes (sem GPS no CSV), clima, parciais, recordes de distâncias específicas e qualquer coisa que exija FIT/GPX/TCX.

## 14. Experiência da retrospectiva
- Cenas em tela cheia, uma mensagem forte por cena, avanço por toque, clique e teclado; indicador de progresso acessível.
- Remover, reordenar e restaurar cenas; editar título, subtítulo e frase final; trocar paleta e formato.
- Animações sutis, funcionais e desligadas com `prefers-reduced-motion`.
- Funciona em telas pequenas; estados vazios e de poucos dados são desenhados, não improvisados.
- O usuário chega do arquivo ao PNG compartilhável em poucos passos, sem editar a imagem em outro aplicativo.
- **No celular, a cena vem primeiro e compartilhar não exige rolar a página** (barra de ações fixa; personalização recolhida; alvos de toque de pelo menos 44 px). Diagnóstico medido, princípios e orçamentos mensuráveis em `docs/USABILIDADE.md`.

## 15. Compartilhamento
- PNG por cena, na dimensão final (Stories 1080×1920, feed 1080×1350, quadrado 1080×1080).
- Preparar a **sequência completa** e, se estável, baixar tudo em **ZIP**.
- Nenhuma publicação automática em redes sociais; só exportação de arquivo (regra 18).
- **Botão “Compartilhar”:** usa a API Web Share (folha de compartilhamento do sistema) com o PNG da cena, quando o navegador aceita compartilhar arquivos (em geral, celulares). O usuário escolhe o aplicativo (WhatsApp, Instagram etc.); nada é publicado automaticamente e nenhum serviço externo é chamado pelo Ritmo Wrapped. Sem suporte, o botão não aparece e a tela orienta baixar o PNG.
- **Limite técnico:** botões dedicados “WhatsApp” e “Stories do Instagram” com imagem anexada não são possíveis a partir de uma página web (o link `wa.me` leva só texto; o atalho de Stories do Instagram é restrito a aplicativos nativos).
