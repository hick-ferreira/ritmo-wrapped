# Data contract — importação e estatísticas

## 1. Regra de origem
O CSV do Garmin Connect é a fonte inicial. O formato real deve ser inspecionado com um arquivo de exemplo antes de fechar o mapeamento. Não assumir nomes fixos de cabeçalhos.

> **Status:** o formato foi inspecionado com um export real em pt-BR (mais de mil atividades em três anos). As descobertas estão na seção 11 e já orientam o importador. Outros idiomas, contas e versões do Garmin **não foram verificados**: a etapa de mapeamento e confirmação continua obrigatória.

## 2. Pipeline
1. Ler arquivo localmente.
2. Detectar encoding e separador com fallback explícito.
3. Normalizar nomes de cabeçalho.
4. Mapear colunas reconhecidas.
5. Mostrar preview.
6. Validar linhas e converter unidades.
7. Produzir relatório de erros/avisos.
8. Confirmar importação.
9. Normalizar para modelo interno.
10. Calcular estatísticas em funções puras.

## 3. Modelo interno sugerido
```ts
type Activity = {
  id: string;
  source: "garmin-csv";
  externalId?: string;
  name?: string;
  rawType?: string;
  normalizedType: "run" | "trail_run" | "walk" | "hike" | "ride" | "strength" | "swim" | "other" | "unknown";
  indoor?: boolean; // esteira/indoor: distância costuma ser estimada
  startDate: string; // ISO-8601 normalizado; definir política de fuso
  distanceMeters?: number;
  elapsedTimeSeconds?: number; // coluna "Tempo transcorrido": início ao fim, com pausas
  timerTimeSeconds?: number;   // coluna "Tempo": cronômetro rodando; base do ritmo do Garmin
  movingTimeSeconds?: number;  // coluna "Tempo em movimento": exclui paradas
  averagePaceSecondsPerKm?: number;
  averageSpeedMetersPerSecond?: number;
  averageHeartRateBpm?: number;
  maxHeartRateBpm?: number;
  averageCadenceSpm?: number;
  elevationGainMeters?: number;
  caloriesKcal?: number;
  availableMetrics: string[];
  warnings: string[];
  rawRowIndex: number;
};
```

O modelo foi ajustado após inspecionar o CSV real (acréscimo de `timerTimeSeconds` e `indoor`). Não criar campos que não possam ser sustentados pelo arquivo.

## 4. Unidades e conversões
- Distância interna: metros.
- Tempo: segundos.
- Ritmo: segundos por quilômetro.
- Velocidade: metros por segundo.
- Frequência cardíaca: bpm.
- Elevação: metros.
- Energia: kcal, quando a fonte fornecer esse dado.

Não converter km para metros se o arquivo já estiver em metros. Validar plausibilidade sem descartar valores automaticamente sem aviso.

## 5. Tempo e ritmo
- Distinguir duração total e tempo em movimento.
- Se o CSV fornecer ritmo diretamente, validar a unidade e a coerência, sem confiar cegamente no texto.
- Se for necessário derivar ritmo: `paceSecondsPerKm = timeSeconds / (distanceMeters / 1000)`, usando uma definição de tempo documentada.
- Ritmo de corrida deve ser apresentado como `m:ss/km`.
- Não usar velocidade em km/h como substituto do ritmo sem conversão.
- Não usar dados agregados para alegar recordes de distância que exigem amostras de percurso.

## 6. Cobertura e período
Calcular:
- data mínima e máxima;
- anos com atividades;
- meses com dados;
- dias cobertos, se possível;
- modalidades presentes.

Um ano é “completo” apenas se a cobertura puder ser estabelecida com confiança. Não assumir que a primeira e última atividade provam cobertura integral do ano.

## 7. Regras para estatísticas
- Filtrar corrida antes de calcular distância de corrida.
- Outras modalidades aparecem em indicadores próprios ou em um total multiesportivo explicitamente rotulado.
- Não somar quilômetros de caminhada, ciclismo e corrida em um indicador chamado “quilômetros corridos”.
- Média de ritmo por período deve ser calculada a partir de tempo e distância agregados válidos, não como média simples de ritmos de atividades com durações diferentes.
- Dias ativos: contar datas locais distintas com atividades elegíveis.
- Mês de maior volume: agrupar por mês local, somar apenas distâncias elegíveis.
- Maior atividade: usar distância, desde que a distância esteja disponível e válida.
- Sem dado = indisponível, não zero.
- Se atividade tiver distância zero ou inválida, excluir de métricas dependentes de distância e explicar o motivo.
- Datas inválidas devem ser sinalizadas para revisão.
- Duplicação incerta deve ser mostrada como aviso, não apagada automaticamente.

## 8. Recordes e melhores esforços
Com resumo CSV:
- É possível identificar a maior distância registrada e a melhor média de ritmo entre atividades elegíveis, com ressalvas.
- Não é possível garantir recorde exato de 1 km/5 km/10 km sem amostras adequadas de percurso ou dados de voltas.
- Usar linguagem “melhor resultado encontrado no arquivo importado”.
- Não equiparar ritmo médio de uma atividade longa a um recorde de distância menor.

## 9. Comparações
- Preferir períodos de duração equivalente.
- Comparar ano contra ano somente se os dados necessários estiverem presentes.
- Identificar claramente períodos parciais.
- Se valor anterior = 0 ou ausente, não calcular percentual.
- Fórmula percentual: `(novo - anterior) / anterior * 100`, apenas quando a comparação for válida.

## 10. Testes mínimos
Criar fixtures sintéticas com:
- cabeçalhos reconhecidos e não reconhecidos;
- vírgula decimal;
- datas inválidas;
- colunas opcionais ausentes;
- atividades de várias modalidades;
- atividades duplicadas e semelhantes;
- anos parciais;
- ritmo e distância coerentes/incoerentes;
- importação repetida.

Testar valores conhecidos manualmente. Testes não devem depender de dados pessoais reais.

## 11. Formato real inspecionado (Garmin Connect, pt-BR)
Fatos verificados em um export real; cada um tem teste de regressão sintético.
- **Codificação e separador:** UTF-8, vírgula, campos entre aspas. Detectar sempre, com fallback explícito para Windows-1252.
- **Aspas não escapadas:** títulos de treinos intervalados contêm `"` literais (ex.: minutos e segundos como `4'34"`), o que quebra parsers padrão. Linhas com contagem de colunas errada são reparadas com separador tolerante (a aspa só fecha o campo se for seguida de vírgula ou fim de linha), marcadas com aviso; se não houver reparo, a linha é ignorada com motivo. Nunca descartar em silêncio.
- **Estilo numérico por coluna:** `"5.21"` é decimal com ponto e `"1,315"` é milhar com vírgula. Inferir por coluna, com evidência; ambiguidade em coluna crítica bloqueia até o usuário escolher.
- **Unidade da distância não está no cabeçalho:** inferir pela coerência com tempo e ritmo e **sempre pedir confirmação**. Limitação: se distância e ritmo estiverem ambos em milhas, a inferência confunde com km.
- **Natação:** distância em **metros** e ritmo por 100 m. Nunca converter esse ritmo para “por km” nem aplicar a unidade das demais modalidades.
- **“Velocidade média”** traz **ritmo** (`m:ss`) em corridas; aceitar apenas se coerente com tempo e distância (tolerância 15%).
- **Três tempos distintos:** `Tempo` = cronometrado (base do ritmo do Garmin), `Tempo transcorrido` = decorrido, `Tempo em movimento` = em movimento. Em treinos intervalados diferem muito; usar o tempo errado deslocou o ritmo em ~16%.
- **Ausente:** `--`. Nunca vira zero. Distância `0.00` em treino de força significa “não se aplica”.
- **Data:** `AAAA-MM-DD HH:mm:ss`, horário local do relógio, sem fuso. Ordem dia/mês inferida só com evidência.
- **Cadência:** a coluna chama-se “Cadência bicicleta média” mas traz passos/min em corridas; só é aceita para modalidades a pé.
- **Esteira:** tipo “Corrida em esteira”; entra em corrida com `indoor = true` e pode ser filtrada.
- **Sessões encadeadas:** aquecimento, parte principal e desaquecimento aparecem como atividades separadas, às vezes com títulos que sugerem o encadeamento. **Não** fundir nem descartar linhas: distância, tempo e ritmo somam todas. **Só a contagem** agrupa: corridas do mesmo dia local valem uma corrida (ver “Contagem de corridas”, §13). Ver também “maior dia” (§12).
- **Colunas ricas não usadas:** potência, oscilação vertical, tempo de contato, voltas etc. ficam fora até haver necessidade de produto.
- **Sem GPS:** o CSV de resumo não tem coordenadas, trajetos nem parciais.

## 12. Estatísticas derivadas para descobertas
Funções puras em `domain/statistics/`, todas sobre o recorte (ano, escopo, esteira) escolhido e com `counted/missing` explícitos.
| Estatística | Regra | Dados mínimos | Limitações |
|---|---|---|---|
| Maior dia | soma de distância por dia local; vence o maior | ≥ 1 dia com ≥ 2 atividades com distância | é soma de sessões; rotular como “no dia”, não “corrida” única |
| Maior semana | soma por semana (segunda a domingo) | ≥ 1 semana | semanas nas pontas do período podem ser parciais |
| Sequência de dias | maior série de dias locais consecutivos com atividade elegível | série ≥ 3 | só afirma o que está no arquivo |
| Sequência de semanas | maior série de semanas consecutivas com ≥ 1 corrida | série ≥ 4 | idem |
| Dia do longão | gravações de 10 km ou mais (cada atividade conta uma vez) por dia da semana local | ≥ 10 gravações longas, líder ≥ 40% e ≥ 1,15× o segundo | descreve o observado, não preferência; "longão" é só o limite de 10 km |
| Ritmo por período do dia | tempo cronometrado ÷ distância somada, por período do horário de início (madrugada < 6h, manhã 6–12h, tarde 12–18h, noite ≥ 18h) | ≥ 15 gravações em cada um dos dois períodos comparados | diferença observada; distâncias e treinos diferem entre períodos |
| Retomada | intervalo ≥ 21 dias sem atividade elegível **e ≥ 4× o intervalo típico (mediana) do próprio histórico**, entre duas atividades do arquivo | ≥ 10 atividades e ≥ 1 intervalo | “sem atividades registradas”: pode haver treinos não exportados; nunca atribuir causa (lesão, viagem) |
| Marco acumulado | data em que a distância acumulada do ano cruza 500/1.000/1.500/… km | cruzamento ocorre no ano | acumulado do recorte escolhido |
| Primeira corrida longa | primeira corrida do ano com distância ≥ 10 / 21,0975 / 42,195 km | ≥ 1 | “primeira do ano nos dados”, não primeira da vida |
| Ganho de elevação | soma de “Subida total” | ≥ 50% das corridas com o dado; esteira excluída | indisponível ≠ zero; mostrar a cobertura |
| Evolução de ritmo | ritmo agregado (tempo cronometrado ÷ distância) na mesma faixa de distância (4,5–5,5; 9,5–10,5; 20–22,5 km), 1ª vs. 2ª metade do período (ponto médio do período coberto); a **mediana dos ritmos individuais precisa apontar para o mesmo lado** | ≥ 8 corridas por metade, sem esteira, diferença ≥ 2% | diferença **observada** e sem causa; terreno, clima, esforço e tipo de treino não são controlados, por isso a pontuação tem teto baixo (68) e vale para queda e para ganho |
| Equivalências | distância total ÷ constante (maratona 42,195 km; circunferência da Terra no equador 40.075 km) | total ≥ 0,5 × constante | **ilustrativas**, com a constante visível; nada de rotas entre cidades (distância aproximada e arbitrária) |

Comparações anuais e melhor ritmo médio seguem as seções 8 e 9.
Comparação anual: só vale quando o arquivo começa **antes** de 1º de janeiro do ano anterior (ou nele); como o arquivo só prova que existem atividades a partir da primeira, não se presume cobertura anterior.
Empates: quando mais de uma atividade tem a mesma distância máxima, vence a mais antiga e a limitação cita as demais.

## 13. Contrato de uma descoberta
```ts
type NarrativeRole = "abertura" | "escala" | "ritmo" | "destaque" | "descoberta" | "consistencia" | "encerramento";
type Discovery = {
  id: string;                        // estável e único, ex.: "longest-run"
  role: NarrativeRole;
  family: string;                    // diversidade: "distance" | "time" | "calendar" | "streak" | "pace" | "compare" | "curiosity"
  title: string;                     // curto e memorável
  headline: { value: string; unit?: string }; // número principal já formatado
  rawValue: number | string;         // valor verificável, sem formatação
  explanation: string;               // significado, sem inferir saúde/emoção/causa
  visual: "big-number" | "monthly-bars" | "calendar-grid" | "streak-strip" | "week-profile" | "hour-profile" | "milestone-line" | "comparison-bars" | "progress-ring";
  evidence: {
    metric: string;                  // o que foi medido e com qual definição
    timeBasis?: "timer" | "moving" | "elapsed";
    period: { from: string; to: string };
    scope: string;                   // recorte de modalidades (ex.: "Corrida"); vai no rodapé do card
    indoor: "incluida" | "excluida" | "nenhuma"; // esteira no recorte; "incluida" só se houver atividade em esteira
    activitiesUsed: number;
    activitiesExcluded: number;
    sourceColumns: string[];         // colunas do CSV de onde veio
  };
  limitations: string[];             // sempre exibíveis ao usuário
  complement?: {                     // uma linha sob o número principal do card; opcional
    key: string;                     // evita a mesma curiosidade em dois cards da sequência
    text: string;                    // ex.: "≈ 44,8 maratonas" · "7 dias e 4 h seguidos de relógio"
    tag: "ILUSTRATIVO" | "CONVERSÃO" | "OBSERVADO"; // natureza, sempre visível no card
  };
  score: number;                     // 0–100: relevância para este corredor
  confidence: "alta" | "media";      // "baixa" não é exibida
};
type DiscardedDiscovery = { id: string; reason: string }; // por que não aparece
```
**Complementos (`complement`)** — só com constante verificável ou aritmética direta dos dados; nada de narrativa:
| Cartão | Frase | Regra | Selo |
|---|---|---|---|
| Total de distância | `≈ N maratonas` (distância ÷ 42,195 km) | total ≥ 1 maratona | ILUSTRATIVO |
| Tempo cronometrado | `D dias e H h seguidos de relógio` (segundos ÷ 86.400, horas arredondadas) | tempo ≥ 1 dia e ≥ 5 atividades com tempo | CONVERSÃO |
| Subida | `≈ P% da altura do Everest` ou `≈ N vezes…` (÷ 8.848,86 m, medição de 2020) | subida ≥ 25% do Everest e cobertura ≥ 50% | ILUSTRATIVO |
| Comparação anual | `N corridas de X km em média contra M de Y km` (mesma janela nos dois anos) | ≥ 5 atividades com distância em cada lado e mudança ≥ 10% em quantidade ou média | OBSERVADO |
A mesma curiosidade (`key`) **nunca aparece em dois cards**: a cena "equivalência" ocupa a de distância; depois vale o primeiro card da sequência. O encerramento escolhe a primeira curiosidade ainda não usada (relógio → maratonas → Everest) e fica sem nenhuma se todas já apareceram. O limite de cada constante vai em `limitations` (por exemplo, "a subida acumulada de várias corridas não é uma escalada contínua").

**Melhor ritmo por faixa (`best-pace`):** menor ritmo médio informado pelo Garmin em uma única atividade ao ar livre, em **duas faixas à parte**: 5 km ou mais, e de 2 a 5 km (início inclusivo, fim exclusivo; abaixo de 2 km nunca entra; esteira fora). O ritmo é o que está na coluna do arquivo, não é recalculado. Com as duas faixas, o card mostra as duas lado a lado (`chart.kind = "duo"`) e usa `cardText` curto (a explicação completa fica no painel e no texto alternativo); com uma só, é o card de número único. Partes do mesmo treino em linhas separadas valem individualmente. Não é recorde pessoal.

**Descobertas e gráficos da direção de arte v2** (docs/VISUAL_SYSTEM.md §18). Todas calculadas com os mesmos filtros, recorte, esteira e período do restante; nenhuma desenha um número sem origem.
- **`year-in-numbers` ("O ano em fichas", `chart.kind = "mosaic"`, `cells: { label, value, unit? }[]`, 3 a 5 fichas, a primeira é a principal).** Fichas: distância total, dias ativos, tempo cronometrado (só com 5 ou mais atividades com tempo) e subida (só com cobertura de 50% ou mais; esteira fora). Precisa de distância e de pelo menos 3 fichas; senão cai a cena avulsa de distância. Papel `escala`, família `distance`, pontuação 86: quando entra, as cenas avulsas de distância, tempo e subida (mesma família) saem da sequência e ficam disponíveis como extras, com o motivo "os mesmos totais já aparecem em O ano em fichas". Mantém o complemento ilustrativo de maratonas.
- **`consistency` ("Dias ativos, mês a mês", `chart.kind = "month-dots"`).** Substitui o calendário anual da cena de consistência (mesmos números: dias locais distintos com atividade; mínimo de 5 dias e 14 dias de período). `months: { month, label, daysInMonth, activeDays: number[], status: "ok" | "outside-coverage", partial? }[]`. Mês fora do arquivo é `outside-coverage` ("sem dados", nunca zero); mês coberto sem treino tem `activeDays` vazio (zero verdadeiro); `partial` (mesma definição do ritmo mensal) marca cobertura parcial e exclui o mês do destaque. `highlight` lista os meses COMPLETOS com mais dias ativos: com 2 meses empatados os dois são destacados e a frase diz "com N cada"; com 3 ou mais empatados, ou menos de 2 meses completos, não há destaque. O tipo `calendar` continua existindo no desenho, mas o motor não o usa mais.
- **`main-sport` ("Seu esporte principal", `chart.kind = "daypart"` reaproveitado como barras com rótulo).** Dias locais distintos com atividade por modalidade. Só existe com 2 ou mais modalidades no recorte (hoje, só em "todas as modalidades") e pelo menos 3 dias em cada uma das duas primeiras; mostra até 4. Um dia com duas modalidades conta em cada uma (as barras não somam o total de dias ativos), e não compara distância nem tempo entre esportes. Papel `descoberta`, família `modality`.

**Histórias de relações** (Fase 13, etapa 4; `docs/VISUAL_SYSTEM.md` §18.4). Substituem "hábito semanal", "seu horário" e as faixas de distância. Só existem com uma modalidade no recorte (exceto o relógio e a régua, que valem para qualquer recorte); "corrida" no app conta um dia como uma só, e estas cenas dizem "gravação" quando contam cada atividade do arquivo.
- **`twin-runs` ("Duas corridas iguais" ou "quase iguais", `chart.kind = "twins"`).** Entre as gravações de 3 km ou mais, com ritmo médio informado, em dias diferentes, o par com distância (até 1% de diferença) e ritmo (até 3 s/km) mais próximos; empate fica com o par mais antigo. Mínimo 20 gravações. "Iguais" só quando distância e ritmo aparecem idênticos já formatados (2 casas e mm:ss). Não afirma o mesmo percurso nem o mesmo esforço. Papel `descoberta`, família `twins`, pontuação 84 (iguais) ou 68.
- **`count-ruler` ("De N em N corridas", `chart.kind = "ruler"`).** Marcos de contagem (ex.: 50ª, 100ª, 150ª corrida) posicionados por data numa régua do período; corridas do mesmo dia valem uma. O passo é o maior de `[10, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000]` que dá pelo menos 3 marcos; mínimo 30 corridas. Cita o intervalo em dias entre marcos, sem chamá-lo de ritmo de treino. Papel `consistencia`, família `cadence-year`, pontuação 64.
- **`long-run-weekday` ("O sábado é o dia do longão", `chart.kind = "week"`).** Gravações de 10 km ou mais por dia da semana local (cada uma conta sozinha: 6 km + 4 km no mesmo dia não formam um longão). Mínimo 10, líder com 40% ou mais e 1,15× o segundo. Soma a frase de ritmo só quando o dia líder também tem o ritmo médio mais rápido entre 3 ou mais dias com 15 gravações. Papel `descoberta`, família `habit-weekday`.
- **`day-period-pace` ("Manhã ou noite?", `chart.kind = "duo"`).** Ritmo médio (tempo cronometrado ÷ distância somada) nos dois períodos do dia com mais gravações, cada um com 15 ou mais. Diferença menor que 10 s/km é dita como "quase igual". Papel `ritmo`, família `habit-daytime`.
- **`clock-edges` ("Às 04:49 você já estava correndo" quando o horário mais cedo é antes das 6h e o recorte é corrida; senão "As pontas do relógio"; `chart.kind = "clock"`).** Horário de início mais cedo e mais tarde do período (empate: a atividade mais antiga), com data e distância. Mínimo 20 atividades, janela de pelo menos 2 horas, e a cena não existe quando mais de 30% das atividades têm horário 00:00:00 (horário ausente). Papel `descoberta`, família `clock-day`, pontuação 55.
- **`distance-pace-scatter` ("Corrida a corrida", `chart.kind = "scatter"`).** Um ponto por gravação de 1 km ou mais (distância × ritmo médio informado) e a correlação linear simples entre as duas medidas: |r| ≥ 0,3 vira "as mais longas tenderam a ser mais rápidas/lentas"; abaixo disso, "não mostraram relação clara". Realça a mais rápida (≥ 2 km) e a mais longa. Mínimo 30 gravações. Não explica o motivo e não declara atividade-sujeito (os realces são só legenda). Papel `ritmo`, família `pace-shape`, pontuação de 60 a 84.

**Histórias humanas** (Fase 13, etapa 5; `docs/VISUAL_SYSTEM.md` §20). Voz curta e específica, sempre com número verificável; pontuação alta para entrarem na sequência padrão. Onde o app diz "gravação", conta cada atividade do arquivo (o relógio pode gravar um mesmo treino em partes).
- **`busy-day` ("Um sábado em três partes", `chart.kind = "parts"`).** O dia local com mais gravações com distância, de 3 a 6 (empate: maior distância somada, depois a data mais antiga). Mostra horário e distância de cada parte e a soma do dia. Exige horário de início real. Limitação escrita: pode ser um treino só gravado em partes. Papel `descoberta`, família `busy-day`, pontuação 80 a 84.
- **`year-bookends` ("O ano começou com 20,0 km", `chart.kind = "bookends"`).** Primeira e última atividade com distância do período, em dias diferentes, com os dias entre elas. Só existe se o arquivo cobre desde 7 de janeiro do ano (senão a primeira do ano pode estar fora dos dados) e com 5 ou mais atividades; a última é "última registrada" quando o período não chega a 24 de dezembro. Papel `descoberta`, pontuação 79.
- **`holidays` ("Feriado também é dia de correr", `chart.kind = "holidays"`).** Distância somada no dia de cada feriado nacional de data fixa (1/1, 21/4, 1/5, 7/9, 12/10, 2/11, 15/11, 20/11 a partir de 2024 e 25/12). Mínimo de 2 feriados; mostra até 6 (os de maior distância) e diz que são 6 de N. Móveis (Carnaval, Sexta-feira Santa, Corpus Christi) e estaduais ou municipais não entram, e a cena não diz se o dia foi folga. Papel `consistencia`, pontuação 72 a 78.
- **`steps-estimate` ("Cada passo conta", número grande).** Soma, por atividade, de cadência média (passos por minuto) × tempo cronometrado (minutos). Mínimo de 20 atividades com os dois dados e mais da metade do recorte com cadência; rótulo "estimados" na unidade e "não é a contagem do relógio" no texto. Não trata passos como saúde ou desempenho. Papel `escala`, pontuação 76.
- **`split-days` ("Em 6 de cada 10 dias, mais de uma gravação", `chart.kind = "splitdays"`).** Dias locais com atividade por quantidade de gravações (1, 2, 3 ou mais). Mínimo 30 dias e pelo menos 20% com mais de uma. O "N de cada 10" é a fração arredondada. Papel `consistencia`, pontuação 64 a 76.
- **`km-grid` ("Cada quilômetro, uma casa", `chart.kind = "kmgrid"`).** Marco de 2.000 km ou mais (até 4.000): `rawValue` = marco em metros; `chart.cells` = km; `chart.months` = quilômetros completados por mês (soma = `cells`; o km pertence ao mês da gravação que o completou); `chart.last` = legenda da gravação que fechou o marco. Família `milestone` (substitui a linha de acumulado quando aplicável). Limitação: a data é a da gravação que passou do marco. Só considera o recorte escolhido (modalidades e esteira).

**Placar de encerramento** (`chart.kind = "scoreboard"`, 2 a 4 células): quilômetros percorridos · corridas · um terceiro número · maior numa só gravação (este só com 2 ou mais corridas). O terceiro número é, por prioridade: o **maior dia somado** (quando o melhor dia foi feito em partes e a soma supera qualquer gravação); senão a **média por corrida** (só corrida, 2 ou mais corridas); senão os **dias com atividade**. Cada célula vem de números que outras cenas já calculam; nenhuma é criada sem dado (sem distância, o placar tem só corridas e dias).

**Contagem de corridas (`domain/statistics/sessions.ts`):** as corridas (rua e trilha) de um mesmo **dia local** valem **uma** corrida; qualquer outra modalidade conta uma a uma. O relógio costuma gravar aquecimento, parte principal e desaquecimento em linhas separadas, e para **contar** elas são um treino só. Vale para: número de corridas, média de distância por corrida, contagem por mês, por semana e por ano. **Não vale para:** distância, tempo, subida e ritmo (somam todas as linhas, nada é descartado) nem para "maior atividade" (uma linha do arquivo, "numa só gravação"). A tabela "Registros por modalidade" do painel continua contando linhas, e o painel mostra quantos registros há no arquivo.

Campo interno `subjectActivityIds` (opcional): atividades que a cena destaca. Duas cenas do núcleo **não podem destacar a mesma atividade** (a de maior pontuação fica; a outra é descartada com motivo).
Regras: sem dados mínimos a descoberta **não existe**; valores formatados vêm só dos formatadores; texto sem emoji; `headline` e `rawValue` precisam concordar (testado); duas descobertas da mesma `family` não ocupam o núcleo da sequência.

## 14. Limiares e perfis de teste
Limiares são relativos ao histórico quando possível (ex.: “líder ≥ 1,3× a média”) e absolutos só para evitar ruído (ex.: mínimo de corridas). Perfis obrigatórios nos testes do motor, todos sintéticos: histórico vazio; uma única corrida; poucas semanas; ano parcial; meses sem atividade; muitas corridas curtas; poucas corridas longas; histórico grande e regular; histórico com esteira misturada; atividades sem distância; ano anterior não comparável.
Validação com o arquivo real acontece localmente, fora da suíte de testes, e nunca é versionada.

### Seleção (implementada em `domain/discoveries/select.ts`)
- Pontuação mínima 40; no máximo uma descoberta por `family`; no máximo 2 por papel narrativo; uma atividade não é o assunto de duas cenas.
- **Roteiro adaptativo:** o núcleo tem `⌈n/3⌉` cenas (n = atividades elegíveis), entre 1 e 7; mais abertura e encerramento. Uma única corrida gera 3 cenas; um ano regular, 9.
- Ordem final pelos papéis (`ROLE_ORDER`), depois por pontuação, depois por id (determinístico, independe da ordem de entrada).
- Cada descarte devolve `{ id, reason }`.
