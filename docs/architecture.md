# Decisões de implementação

## Referência visual

Documento de 10 pranchetas fornecido pelo proprietário. Páginas 1–2: briefing e navegação. Páginas 4–5: identidade e componentes. Páginas 6–7: homepage desktop/mobile. Página 8: planos. Página 9: checkout. Página 10: comunicação de marketing. O checkout é adaptado a demonstração sem pagamento; as peças de marketing não são um serviço de newsletter.

Tokens: `#7045F6` marca/ações, `#C5F567` destaque, `#252037` texto, `#C42021` destrutivo, `#DED6FF` superfícies secundárias, `#F5F2FF` fundo. Grelha pública máxima de 1200 px; Outfit nos títulos e DM Sans no corpo, com ficheiros WOFF2 locais.

## Rotas e dados

| Rotas                                                   | Audiência                        | Rendering                                                | Fonte/cache                                                                     | Alterações                                                  |
| ------------------------------------------------------- | -------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `/`, `/planos`, páginas legais                          | Pública                          | HTML estático, ilhas cliente para exemplos/preços        | Conteúdo da repo, sem dados pessoais                                            | Rebuild                                                     |
| `/app`                                                  | Visitante ou utilizador validado | Dinâmico por pedido; dados iniciais da conta no servidor | Supabase com sessão do pedido, sem cache partilhada; visitante usa localStorage | Server Actions + refresh; estado local em evento de storage |
| `/entrar`, `/registar`, `/recuperar`, `/conta/password` | Pública/sessão                   | HTML por pedido; formulários com Server Actions          | Verificação da sessão no servidor, Proxy refresca cookies                       | POST → redirect → GET para resultados e mensagens                               |
| `/auth/callback`, `/auth/confirm`                       | Fluxo Auth                       | Route handlers                                           | Código PKCE/token hash verificado pela Supabase                                 | Destinos fixos `/app` ou `/conta/password`                  |
| `/planos/pagamento`                                     | Pública                          | Query params restritos a plano/período conhecidos        | Sem dados financeiros, estado de demonstração local                             | Sem backend de pagamento                                    |
| `/api/health`                                           | Pública                          | Resposta mínima                                          | Estado do processo, sem detalhes de infraestrutura                              | Sem efeitos                                                 |

Os formulários de Auth são Server Components. Cada resultado termina com um redirect para `/app` ou para a mesma página com um código de mensagem permitido (`estado`). Emails, palavras-passe e texto arbitrário não entram nesse parâmetro; os códigos não concedem sessão nem permissões. O botão usa `useFormStatus` para o estado de espera com JavaScript. Esta estratégia evita o percurso de resposta nativa com FormState que bloqueava os testes HTTP.

A área de tarefas é uma fronteira cliente justificada por interação e suporte local. As páginas públicas permanecem Server Components. Não há biblioteca de ícones, calendário, gráficos ou estado global; os ícones são SVG e as visualizações usam HTML/CSS.

O tema usa tokens CSS comuns às páginas públicas e à aplicação, com `data-theme` e `color-scheme` no elemento raiz. Um script fixo no `head` aplica a escolha de `orbi:theme` em localStorage antes de apresentar o conteúdo, seguindo a preferência do dispositivo quando não existe uma escolha válida. O seletor no cabeçalho sincroniza a preferência entre separadores; os dados de tarefas e as sessões não participam desta preferência. O script segue o guia `preventing-flash-before-hydration.md` incluído em Next.js 16.4.3. A aplicação mantém-se utilizável se o armazenamento da preferência estiver indisponível.

As fontes locais são carregadas por `next/font/local`, com fallback de métricas ajustadas, cache imutável e `display: optional` para evitar a troca tardia de texto em ligações lentas. O build usa `experimental.inlineCss` do Next.js 16.4.3: elimina o pedido de CSS que bloqueava a primeira apresentação, com aumento do HTML e duplicação de estilos no payload do framework. A opção continua experimental e requer nova verificação ao atualizar Next.js. A comparação local, incluindo o resultado menos favorável da simulação padrão e os limites de cache, está em [loading-review-20261024.md](loading-review-20261024.md).

O CSS comum permanece no layout raiz; cada área/página importa os seus estilos na entrada de servidor. Cabeçalho/rodapé usam `site.css`, o workspace usa `app/workspace.css` e as páginas públicas importam as suas próprias folhas. Esta divisão reduz a duplicação de CSS sem mudar seletores ou declarações. As auditorias rejeitam scripts bloqueantes inesperados e são comparadas também num runner Linux independente; o diagnóstico da interferência local e a validação estão em [published-bottleneck-20261024.md](published-bottleneck-20261024.md).

## Integridade e isolamento

- A origem pública de Auth é resolvida por `APP_URL`, com `https://orbi.phire.fyi` como padrão de produção e loopback em desenvolvimento. Emails e callbacks não derivam o destino dos headers Origin/Host ou do endereço interno do proxy. `next` continua restrito aos dois destinos internos previstos.
- Nunca usar a `service_role`. Cada operação de dados usa a sessão do próprio utilizador.
- Server Actions validam entradas com Zod e verificam `getUser()`. Identificadores enviados pelo cliente não determinam a identidade.
- RLS de SELECT/INSERT/UPDATE/DELETE com `auth.uid() = user_id`, `USING` e `WITH CHECK` nos updates.
- FK composta impede ligar uma tarefa ao projeto de outra conta. A enumeração de projetos também é protegida por RLS.
- RPCs com `SECURITY INVOKER`, `search_path` vazio e EXECUTE revogado a PUBLIC/anon. Não existem funções privilegiadas `SECURITY DEFINER`.
- Importação numa transação e quotas protegidas por advisory lock por conta. Recorrência usa lock, flag persistente e transação; repetir conclusão ou reabrir não duplica a próxima ocorrência.
- Sem cache de dados privados partilhada, nem armazenamento offline da conta. A exportação é uma ação explícita.
- Headers básicos de frame, MIME, referrer e permissions; a proteção de origem das Server Actions permanece ativa. Não foi criada uma CSP não testada nem uma alegação de segurança completa.

## Documentação consultada em 2026-10-23

| Tema               | Fonte oficial                                                  | Decisão                                                                                             |
| ------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Release            | https://registry.npmjs.org/next/latest                         | Next 16.4.3 exato; lockfile commitado                                                               |
| Aviso de segurança | https://nextjs.org/blog/nextjs-security-update-october-14-2026 | Escolher release posterior ao patch 16.4.1; não ativar flags experimentais de cache                 |
| Instalação         | https://nextjs.org/docs/app/getting-started/installation       | App Router, TypeScript, lint separado do build                                                      |
| SSR/Auth           | https://supabase.com/docs/guides/auth/server-side/nextjs       | `@supabase/ssr`, cookies, Proxy, identidade validada                                                |
| Changelog          | https://supabase.com/changelog.md                              | Rever alterações de self-hosting e exposição do Data API; não migrar a infraestrutura do utilizador |
| SDK                | https://registry.npmjs.org/@supabase/supabase-js/latest        | SDK 2.118.0 exato; Node >=22                                                                        |

O acesso a uma instância self-hosted pode diferir da versão do serviço gerido. Nenhuma atualização de Postgres, gateway, Auth ou infraestrutura é feita pela app. As duas variáveis solicitadas não permitem inspecionar as versões dos containers nem instalar o SQL automaticamente.

## Concorrência e importação

Cada tarefa tem uma revisão inteira. No PostgreSQL, um trigger incrementa a revisão em todos os updates, incluindo conclusão por RPC. A gravação do editor inclui `id`, `user_id` e a revisão original no predicado; zero linhas afetadas indica conflito ou eliminação, mantendo o formulário. Apenas os campos de detalhe alterados são enviados, sem estado, `completed_at` ou `recurrence_spawned`.

No modo visitante, todos os escritores, incluindo a inicialização dos exemplos, leem e validam a cópia mais recente dentro do mesmo Web Lock por origem. As revisões são comparadas dentro desse lock. Os backups v1 anteriores recebem revisão zero ao serem lidos. Os exemplos recebem UUIDs aleatórios, persistidos uma vez; tarefas existentes conservam os seus identificadores.

A RPC de importação serializa por conta, mantém `SECURITY INVOKER`, ownership e RLS e executa numa transação. Reconhece IDs pertencentes à conta ou `import_source_id` já importados. Para novos itens, gera IDs aleatórios e guarda a relação com a origem por conta, remapeando as referências a projetos. Reimportar a mesma cópia, ou uma exportação dos IDs de destino, não duplica os itens. Os resultados incluem contagens de tarefas, projetos e categorias importados/ignorados. Uma falha de validação ou quota reverte a operação.

A nova migração deve preceder o deployment do frontend. A validação local está em `docs/issue-fixes-20261026.md`.

## Eliminação de categorias

As categorias base (Trabalho, Estudos e Pessoal) são fixas. Uma categoria personalizada só pode ser eliminada quando nenhuma tarefa da mesma conta a usa, incluindo tarefas concluídas. O modo visitante verifica a cópia mais recente dentro do Web Lock; uma falha preserva os dados. A interface mostra a contagem, desativa a eliminação em categorias usadas e pede confirmação para as restantes.

Nas contas, a Server Action valida o nome e a sessão e chama `orbi_delete_category`, com `SECURITY INVOKER`, ownership e RLS. Um trigger também protege o DELETE direto à tabela. Triggers por statement nas atribuições de categoria e na eliminação adquirem o mesmo advisory lock por conta usado nas quotas, importação e recorrência, antes dos locks de linhas. A verificação inclui todas as tarefas, independentemente dos filtros da interface. A cascata existente de eliminação de utilizadores mantém-se funcional.

Aplique `supabase/migrations/20261026122006_category_deletion_guard.sql` depois das duas migrações anteriores e antes de publicar o frontend. Sem a nova RPC, a eliminação na conta falha sem apagar dados. Os testes de SQL usam PGlite; não confirmam a instalação na instância self-hosted nem exercitam sessões simultâneas num servidor remoto.

Referências consultadas: [RLS em Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [triggers PostgreSQL](https://www.postgresql.org/docs/current/trigger-definition.html) e [changelog Supabase](https://supabase.com/changelog.md). A alteração não atualiza serviços, versões ou configuração da instância.
