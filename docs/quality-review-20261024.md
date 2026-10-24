# Revisão de vistas, acessibilidade e desempenho — 24/10/2026

Base: `6ff6b55c24bc35899aa5767fa290f0cc13abf1f8`. A observação inicial foi feita em `https://orbi.phire.fyi`; as correções foram verificadas numa compilação local de produção standalone. Esta proposta ainda precisa de merge, publicação e confirmação no deployment. As métricas estruturadas estão em [quality-metrics-20261024.json](quality-metrics-20261024.json).

## Problemas reproduzidos e correções

| Ficheiros | Problema e comportamento corrigido |
| --- | --- |
| `src/app/globals.css` | Contraste insuficiente em texto secundário, tarefas concluídas, datas, navegação e filtros selecionados. Foram escurecidos os tons de texto, mantendo a cor de marca. Os links do rodapé passaram a ter altura mínima de 28 px; os limites dos campos ficaram mais visíveis. |
| `src/components/calendar.tsx`, `dashboard.tsx` | A pesquisa nas notas filtrava a lista, mas deixava o calendário a indicar zero tarefas. Ambos usam agora o mesmo critério. Os dias recebem o nome a partir do conteúdo visível e uma descrição com data completa/contagem; Hoje expõe `aria-current="date"` e a mudança de mês é anunciada. A agrupação de tarefas por data evita 42 filtragens completas em cada render. |
| `src/lib/tasks.ts`, `tests/tasks.test.ts` | Um backup com dois registos novos com o mesmo ID chegava à confirmação e podia criar duplicações na cópia local. A validação rejeita IDs repetidos dentro de tarefas, projetos e checklists, antes de escrever; foram adicionadas duas regressões unitárias. |
| `src/components/dashboard.tsx` | Quando a cópia local estava danificada, a exportação produzia exemplos em vez dos dados originais. O aviso passa a permitir exportar o conteúdo original byte a byte para um ficheiro de recuperação, sem substituir o armazenamento. O estado danificado deixa de ser apresentado como tarefas de exemplo. |
| `src/components/checkout.tsx` | A falha de armazenamento era apresentada como ativação bem-sucedida. A demonstração passa a apresentar um erro e mantém a possibilidade de tentar novamente. A confirmação só aparece depois de guardar. O fluxo continua sem cartões ou cobranças. |
| `src/components/mobile-menu.tsx`, `site-shell.tsx` | A navegação pública móvel ficava aberta depois de escolher uma âncora. Agora fecha após selecionar uma ligação e com Escape, repondo o foco no resumo. Apenas esta pequena parte do cabeçalho passou a componente cliente. |
| `dashboard.tsx`, `landing-preview.tsx`, `pricing.tsx` | Foram acrescentados nomes aos indicadores de progresso, grupos identificados aos filtros/período e o estado da vista ativa. O nome do projeto/categoria recebe o foco inicial depois de abrir o diálogo. |
| `src/app/globals.css` | Foram reproduzidos oito casos de overflow em 21 combinações de layout: decoração da homepage e nomes longos de projetos/categorias. Foram corrigidas as dimensões mínimas dos elementos flex/grid, quebra de texto e recorte apenas do excesso decorativo. As 21 combinações passaram depois. |
| `src/app/layout.tsx`, `icon.svg`, `globals.css` | As fontes locais passam a ser descobertas cedo por preload. Foi acrescentado o ícone da aplicação, evitando o pedido automático a um favicon inexistente observado na homepage. Listas longas usam `content-visibility: auto`, com reserva de espaço e renderização explícita do item que recebe foco. |

## Cobertura funcional e de acessibilidade

- **42 passagens axe-core 4.14.0**, em 1440 × 1000 e 390 × 844, sem violações detetadas no conjunto `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`. Incluem homepage, planos, demonstração, quatro páginas de Auth, quatro páginas legais, seis vistas da dashboard, diálogos de categoria/tarefa e os estados de erro de armazenamento da dashboard e demonstração. A auditoria mantém também os itens incompletos para revisão nos dados estruturados.
- **14 cenários funcionais**: pesquisa em notas e filtros combinados, ordenação, correspondência do calendário, mudança de mês/data vazia, Kanban/contagens de progresso, recorrência/checklist idempotente, exportação e importação com merge, JSON inválido sem perda de dados, IDs repetidos recusados, exportação original de armazenamento danificado, plano mensal/demonstração, erro de armazenamento, menu público por âncora/Escape e movimento reduzido.
- **21 cenários de reflow**, em 320, 390 e 768 px: homepage, planos, demonstração, login e conteúdo de tarefas/projetos/categorias no máximo permitido, sem overflow horizontal do documento na versão corrigida.
- **14 cenários anteriores de regressão** passaram na compilação corrigida: teclado e foco nos diálogos/menu da dashboard, páginas mobile, gravação visitante offline, persistência após reconexão e campos preservados quando o armazenamento falha. A última tarefa de uma lista de 500 itens continuou a abrir por teclado nos três ensaios de desempenho.
- Lint, TypeScript, **10 testes de regras/SQL**, build de produção e **15 cenários HTTP de Auth** aprovados. As dependências e o lockfile da aplicação não mudaram; as ferramentas de auditoria foram instaladas apenas na pasta temporária ignorada por Git.

Foram inspecionadas capturas da homepage móvel, calendário desktop, progresso móvel e editor de tarefa. A verificação dos dias inclui a árvore de acessibilidade do Chrome: o nome contém o número e os títulos visíveis, e a descrição contém a data completa e a contagem.

## Desempenho medido

Lighthouse **13.5.0**, Chrome headless com perfil descartável, perfil mobile simulado, CPU ×4, RTT 150 ms e throughput configurado de 1638,4 Kbps. Não há dados de campo nem medição de INP real. Os relatórios completos HTML/JSON ficaram na pasta local de QA; o resumo versionado contém valores, avisos e configuração.

### Referência publicada, antes das correções

| Rota | Desempenho | Acessibilidade Lighthouse | FCP | LCP |
| --- | ---: | ---: | ---: | ---: |
| `/` | 93 | 91 | 2,0 s | 3,0 s |
| `/app` visitante | 97 | 96 | 1,4 s | 2,6 s |
| `/planos` | 99 | 92 | 1,5 s | 1,8 s |

### Comparação local controlada

O servidor local, o navegador e os parâmetros foram mantidos na comparação. Os números locais não são apresentados como previsão do alojamento publicado.

| Rota | Desempenho antes → depois | Acessibilidade antes → depois | FCP antes → depois | LCP antes → depois | CLS antes → depois |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/` | 97 → 98 | 91 → 100 | 1,37 → 0,76 s | 2,49 → 2,47 s | 0,0015 → 0 |
| `/app` visitante | 96 → 97 | 96 → 100 | 1,36 → 0,75 s | 2,79 → 2,63 s | 0,00036 → 0 |

O LCP da homepage manteve-se perto de 2,5 segundos. Os scores variam entre execuções; não se conclui uma melhoria estável a partir de um ponto de diferença. A transferência total local passou aproximadamente de 237 para 237 KiB na homepage e de 290 para 293 KiB em `/app`; não se declara redução do bundle JavaScript.

Numa lista de **500 tarefas sintéticas**, com CPU ×4 e três execuções por versão, a mediana entre a atualização do armazenamento e dois frames foi de **903,1 ms para 335,1 ms**, cerca de **63% menos**. A mediana da pesquisa exata foi de **221 para 161 ms**. Esta medição verifica o cenário de lista grande no modo local; não mede uma ligação real à base de dados ou uma interação INP de campo.

## Limites e publicação

A passagem desta proposta usou dados sintéticos no modo visitante. O build local não estava configurado com as credenciais Supabase; o teste HTTP local exercita o fallback correspondente. A verificação autenticada do deployment anterior permanece documentada em `validation.md` e não prova a integração de código ainda não publicado. Não foram alteradas a infraestrutura, as políticas RLS ou as contas do proprietário.

As verificações automáticas e de teclado não equivalem a uma auditoria WCAG completa. Faltam testes com leitores de ecrã reais, dispositivos físicos/Safari, dados de campo e a confirmação destas correções depois de publicar. A indexação de datas e a validação de IDs foram verificadas nos cenários acima; outros casos de erro e concorrência continuam fora desta evidência.

Referências de revisão: [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md), documentação de fontes incluída em Next.js 16.4.3 e [Lighthouse programático](https://github.com/GoogleChrome/lighthouse/blob/main/docs/readme.md).
