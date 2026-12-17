---
description: Validar a aplicação, testes e critérios principais sem alegar resultados não verificados
---

Faça uma revisão de qualidade do projeto Ritmo Wrapped.

1. Leia `CLAUDE.md` e os documentos em `docs/`.
2. Inspecione os scripts disponíveis no package manager e identifique os comandos adequados.
3. Execute os testes e verificações que existirem (unitários, lint, typecheck e build), sem inventar comandos caso não estejam configurados.
4. Revise especialmente:
   - importação e validação do CSV;
   - separação entre corrida e outras modalidades;
   - cálculos de distância, tempo e ritmo;
   - tratamento de dados ausentes e anos parciais;
   - ausência de dados fictícios no fluxo real;
   - privacidade e processamento local;
   - exportação PNG nos formatos especificados;
   - acessibilidade e responsividade.
5. Corrija problemas pequenos e seguros que estejam dentro do escopo atual.
6. Não altere grandes áreas nem introduza novas dependências sem explicar a necessidade.
7. Ao final, apresente:
   - comandos executados;
   - resultado real de cada comando;
   - problemas encontrados;
   - problemas corrigidos;
   - limitações que permanecem;
   - próximos passos priorizados.

Nunca afirme que um teste passou se ele não foi executado com sucesso.
