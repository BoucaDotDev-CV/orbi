# Validação — 23 de outubro de 2026

## Verificado localmente

- `npm ci --no-audit --no-fund`: instalação a partir do lockfile.
- `npm run lint`: regras Next, React, TypeScript e acessibilidade, sem as desativar.
- `npm run typecheck`: TypeScript estrito.
- `npm test`: oito testes/suites aprovados, incluindo execução da migração SQL em PostgreSQL/PGlite com roles `anon` e `authenticated` e duas identidades de utilizador.
- `NEXT_TELEMETRY_DISABLED=1 npm run build`: compilação de produção Next.js 16.4.3 aprovada; homepage, planos e quatro páginas legais pré-renderizadas; `/app` dinâmico por pedido.

Os testes verificam datas inválidas e anos bissextos; limites do backup; recorrências entre meses/anos; repetição de uma conclusão; reabertura sem duplicar a próxima ocorrência; timestamps com offset vindos de PostgreSQL; leitura e escrita entre contas bloqueadas; tentativa de mudar a propriedade bloqueada; associação a projeto de outra conta bloqueada; importação inválida integralmente revertida; acesso anónimo a tabelas e RPCs negado.

Depois da escolha de `https://orbi.phire.fyi`, foram adicionados três testes da origem de Auth: domínio de produção independente dos headers do proxy, rejeição de URLs com credenciais/caminhos/parâmetros ou protocolo indevido, e preservação de endereços de loopback no desenvolvimento. O build também passou com `APP_URL=https://orbi.phire.fyi`. A publicação no Coolify e os fluxos de email continuam por verificar; a configuração preparada está em `docs/deploy-coolify.md`.

Foi usada ESLint 9.39.4 por compatibilidade com as peer dependencies dos plugins distribuídos em `eslint-config-next@16.4.3`. A versão emite um aviso de descontinuação. Uma tentativa com ESLint 10 passou o lint mas produziu uma árvore de peers incompatível, pelo que não foi retida. Não foram usados `--force` ou `--legacy-peer-deps` para ocultar o conflito.

## Ligação à instância self-hosted

- O proprietário aplicou a migração SQL. As variáveis da instância foram configuradas em `.env.local`, com permissões `0600`, fora do Git. Nenhum valor da chave foi adicionado ao código ou à documentação.
- O Cloudflare bloqueou inicialmente os pedidos com Error 1010. O proprietário ativou uma exceção de Browser Integrity Check limitada aos caminhos da API de Auth e REST; os pedidos seguintes chegaram à Supabase.
- `/auth/v1/health` respondeu HTTP 200 (GoTrue v2.186.0). `/auth/v1/settings` respondeu HTTP 200: registo ativo, email ativo e confirmação de email obrigatória.
- `orbi_tasks`, `orbi_projects` e `orbi_categories` responderam HTTP 401 / PostgreSQL `42501` a consultas anónimas com `limit=0`. O resultado confirma que as tabelas são encontradas pelo Data API e que o acesso anónimo é negado, conforme os GRANT da migração. Isto não prova o funcionamento das políticas RLS entre duas sessões autenticadas.
- O build local também passou com as variáveis da instância configuradas. O workflow remoto [Orbi checks](https://github.com/FunkyWhiteCat/orbi/actions/runs/39976439606), no commit inicial da implementação, terminou com sucesso.

## Limites da evidência

- A migração e as políticas foram testadas numa base local isolada; a disponibilidade e os GRANT anónimos foram agora verificados também na instância do proprietário. A confirmação por email, recuperação, sessão real, escrita autenticada e sincronização entre dispositivos ainda não foram verificadas na instância real. Não foram criadas contas de teste nem enviados emails durante esta validação.
- A revisão visual e a interação/hidratação no navegador ficaram pendentes: o navegador de QA falhou com timeout em `Emulation.setFocusEmulationEnabled`. O supervisor conseguiu iniciar a app, mas isso não é prova de correção visual. Os pedidos HTTP de smoke test também não conseguiram alcançar o serviço a partir da rede do executor; não são considerados aprovados.
- Não foi possível obter relatórios Lighthouse nos perfis mobile/slow/survival. Não são apresentados scores, LCP, CLS, TBT, INP ou uma aprovação de orçamento de transferência.
- Como inspeção de artefactos, o HTML estático da homepage tem 28.261 bytes (5.705 bytes comprimidos com gzip local); o CSS fonte tem 49.844 bytes (9.245 bytes em gzip local). As duas fontes WOFF2 totalizam 69.224 bytes. Estes valores **não representam uma transferência medida num navegador** e não incluem todos os chunks JS, RSC, headers, prefetch ou comportamento de compressão do alojamento.
- O `npm audit` foi rejeitado pela revisão automática por poder transmitir metadados de dependências à npm. Não foi contornado nem considerado aprovado. Foram consultados os avisos oficiais de Next.js e a versão publicada foi fixada. Isto não equivale a uma auditoria completa de todas as dependências.
- O Dockerfile e o workflow CI estão incluídos; o workflow remoto da implementação passou. O build Docker e o deploy no Coolify ainda não foram verificados neste ambiente. A compilação local é da aplicação Node, não uma certificação de deploy no Coolify.

## Próxima validação com a instância real

Definir o domínio da aplicação e os URLs de Auth, verificar a entrega por SMTP, criar duas contas de teste, confirmar o email, criar/editar/concluir tarefas, importar um backup e verificar os dados persistidos. Repetir as tentativas de acesso cruzado pelo Data API e os fluxos de recuperação/logout. Executar revisão desktop/mobile, teclado, falha de rede, refresh, navegação e testes de desempenho numa ligação de QA funcional antes da disponibilização pública.
