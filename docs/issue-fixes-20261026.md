# Correções dos issues #7 e #8 — 26/10/2026

Base: `ac8b0c646efe9c82a4c25d7b07fd8c9bc3689887`. Validação local em Node 24.18.0, Next.js 16.4.3, Playwright 1.58.0/Chromium e axe-core 4.14.0. As dependências continuam fixadas no lockfile.

## Integridade dos dados (#7)

O editor escreve apenas os detalhes alterados e usa a revisão original como condição. Os updates PostgreSQL incrementam a revisão por trigger. Todos os escritores locais leem dentro do mesmo Web Lock antes de gravar. Uma tarefa alterada ou eliminada devolve erro sem fechar o editor nem apagar o rascunho. Conclusão, timestamps e flags de recorrência não entram no patch do editor. Os exemplos têm UUIDs únicos por navegador.

A importação gera IDs de destino por conta e conserva `import_source_id`, protegido pelas políticas RLS existentes. Remapeia projetos e reconhece reimportações tanto dos IDs de origem como dos de destino. A RPC devolve contagens e mantém atomicidade, quotas e `SECURITY INVOKER`.

## Acessibilidade (#8)

| Grupo | Correção e verificação local |
|---|---|
| WCAG-001 | Texto/ações usam roxo escuro; o roxo de marca permanece nas decorações. Cabeçalho normal: 8,01:1; hover secundário: 8,81:1; branco sobre ação: 11,09:1. Axe inclui contraste AAA e a medição do cabeçalho inclui o pseudo-elemento. |
| WCAG-002 | Grelha com `minmax(0,1fr)`, itens/fieldset com mínimo zero, uma coluna a 480px e quebra da checklist/ações. Testado a 1440/390/320px com categorias de 40 caracteres, projetos de 60 e os quatro overrides de espaçamento simultâneos; sem overflow horizontal do diálogo ou controlos fora dele. |
| WCAG-003 | Região de resultados estável, atómica e polite, com debounce de 350ms e contexto de vista/projeto, pesquisa, estado, categoria, prioridade e data. Verificados zero/resultados, limpeza e conservação do foco no input. |
| WCAG-004 | Outline de 3px desenhado dentro da célula, com offset -3px. Estado selecionado e foco por teclado verificados nas três larguras. Não se repetiu a análise de diferença de píxeis da auditoria original. |
| WCAG-005 | Controlos compactos com mínimos de 44px; Eliminar e menu medidos a 44×44. Checkbox com label clicável de 44px, incluindo adaptação da grelha Kanban. O calendário conserva sete colunas e oferece um seletor de data equivalente na mesma página, com pelo menos 44px em cada dimensão. |
| WCAG-006 | Q&A substituído por «Perguntas e respostas». JSON explicado por texto acessível junto às ações e na política de dados. |

## Resultados

- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npm test`: 16 testes passaram, incluindo migrações com RLS, update condicional, recorrência, importação entre contas, remapeamento de projetos, reimportação e rollback.
- `npm run test:browser`: 10 testes passaram. Incluem três conflitos entre separadores, criações simultâneas, falha de armazenamento com rascunho preservado, reflow/foco/alvos nas três larguras, contraste normal/hover e scans das páginas públicas e vistas de visitante.
- Auth HTTP: 15 verificações passaram, sem contas, emails ou mutações externas. Neste workspace a aplicação foi descarregada para uma subpasta; o Next inferiu a raiz pelo lockfile da pasta superior e colocou o servidor em `.next/standalone/project/server.js`. O script original espera `.next/standalone/server.js` e falha nesse arranjo. Para executar as verificações, só o caminho do artefacto foi substituído em memória, mantendo as restantes asserções do script. A configuração de produção não foi alterada.
- CI passa a instalar Chromium e executar as regressões de browser após o build.

## Publicação e limites

Aplicar uma vez `supabase/migrations/20261026092925_concurrency_and_import.sql` antes do frontend. A atualização pede também a recarga do schema PostgREST (`NOTIFY pgrst, 'reload schema'`), conforme a [documentação oficial](https://docs.postgrest.org/en/stable/references/schema_cache.html#schema-cache-reloading-with-notify). Não reaplicar a migração inicial. O proprietário confirmou nesta conversa que aplicou a nova migração na instância self-hosted. Esta confirmação não substitui a verificação independente do schema nem os testes autenticados na instalação real.

PGlite não comprova concorrência entre sessões PostgreSQL independentes. Não foram testadas sessões autenticadas reais, NVDA/VoiceOver/TalkBack, Safari/Firefox, zoom nativo a 400%, forced-colors ou dispositivos táteis físicos. Scans limpos não demonstram conformidade WCAG completa; os critérios e processos por resolver na auditoria original continuam pendentes. O issue #8 deve manter esse acompanhamento mesmo após a integração das correções de código.
