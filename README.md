# Orbi.

**Tarefas, prioridades e prazos, num só lugar.**

Protótipo em português de Portugal, baseado nas 10 pranchetas do documento Illustrator `tarefa2_alexandrebouça.ai`. Mantém a paleta, Outfit/DM Sans, a homepage responsiva, os planos e a estrutura de navegação. A área de trabalho concretiza as funções descritas no briefing.

## Começar

Requer Node.js 22.13 ou superior e npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Abra `http://localhost:3000`. Sem configuração Supabase, o modo local já funciona. As três tarefas iniciais são exemplos editáveis; a primeira alteração grava a lista no navegador. Não são criadas tarefas de exemplo nas contas reais.

## O que está implementado

- Homepage e navegação responsivas; exemplo interativo; perguntas frequentes.
- Planos Básico, Pro e Ultra, com mudança imediata e histórico na conta, alternância mensal/anual e simulação **sem cartões nem cobranças**. O Básico edita dados locais, com arquivo sincronizado em consulta/exportação. Pro e Ultra incluem sincronização, agenda, Kanban pessoal, checklists e recorrências.
- Criar, editar, eliminar e concluir tarefas; notas, categorias, prioridades e prazos.
- Pesquisa, filtros, ordenação, vista do dia, calendário mensal e quadro por estado.
- Projetos pessoais, categorias personalizadas, checklists e recorrência diária/semanal ao concluir.
- Eliminar categorias personalizadas sem tarefas associadas; categorias usadas e categorias base ficam protegidas.
- Indicadores de progresso, exportação e importação JSON com validação e preservação dos dados existentes.
- Modo local sem conta; registo, login, confirmação por email, recuperação de palavra-passe e logout preparados para Supabase.
- Separação entre dados locais e dados da conta. Após entrar, pode importar explicitamente a cópia do navegador em «O seu espaço».
- Esquema PostgreSQL com RLS, índices, autorização por proprietário, quotas e operações transacionais.
- Dockerfile standalone para Coolify e `/api/health`.

## Ligar a Supabase self-hosted

Use a instância própria, não um projeto Supabase Cloud.

1. Execute **uma vez**, no SQL Editor da sua instância, o conteúdo de `supabase/migrations/20261023145020_initial_orbi.sql`. Este ficheiro cria apenas objetos `orbi_*` em `public`; não altera serviços nem configurações globais. Não volte a executar a migração inicial numa base já instalada. Depois, aplique uma vez `supabase/migrations/20261026092925_concurrency_and_import.sql`, tanto nas instalações novas como nas já existentes, **antes de publicar esta versão da aplicação**. A atualização acrescenta revisões às tarefas e remapeamento de IDs na importação; preserva os dados e as políticas RLS.
   Para a eliminação de categorias, aplique também `supabase/migrations/20261026122006_category_deletion_guard.sql`, depois das duas migrações anteriores e antes de publicar o frontend. Impede eliminar categorias com tarefas, incluindo concluídas. A migração não é aplicada automaticamente pela aplicação.

   Depois, aplique `supabase/migrations/20261106101016_orbi_account_plans.sql` antes de publicar a gestão de planos. Espaços com dados sincronizados recebem Pro de cortesia; uma conta sem espaço sincronizado começa em Básico. Ensaiar a migração com dados sintéticos antes de a aplicar à instância publicada. A migração não altera a configuração global do Auth.

2. Preencha `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://a-sua-api-supabase.exemplo.pt
NEXT_PUBLIC_SUPABASE_ANON_KEY=a-sua-chave-anon
```

3. Use o URL base público da API/gateway (não o URL do Studio, nem um URL terminado em `/auth/v1` ou `/rest/v1`). A chave é a **anon** da sua instância. Não é necessária nenhuma `service_role`.
4. Configure o Site URL do Supabase Auth para o domínio da Orbi e autorize os redirects `/auth/callback`, `/auth/callback?next=/conta/password` e `/auth/confirm`. Em desenvolvimento use `http://localhost:3000`. Em Coolify use o domínio HTTPS real.
5. Configure SMTP para confirmação e recuperação por email. Os endpoints suportam o fluxo PKCE e links com `token_hash`. Para testar confirmação entre dispositivos pode usar no template de confirmação `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`; para recuperação use `type=recovery`.
6. Reinicie em desenvolvimento. Em produção, defina as variáveis **no build e no runtime** e volte a compilar. Confirme que o Data API expõe `public`. Os `GRANT` necessários já constam da migração.

O cliente verifica a identidade com `getUser()`, compatível também com instâncias com JWT simétrico. As Server Actions verificam a sessão e a propriedade; a RLS aplica a mesma separação no acesso direto ao Data API. Uma sessão inválida nunca é usada como identidade. A sincronização consulta o servidor ao abrir a página e após alterações; não utiliza Realtime nem atualização contínua entre separadores/dispositivos.

As duas variáveis públicas permitem ligar a app e testar o Data API, mas **não dão permissões para executar DDL/migrações**. A instalação do SQL requer o SQL Editor da instância ou uma ligação administrativa autorizada. Não envie credenciais administrativas para o frontend.

## Coolify

O domínio escolhido é `https://orbi.phire.fyi`. Siga o [guia de publicação no Coolify](docs/deploy-coolify.md) para a configuração exata da aplicação, DNS e Auth da Supabase.

Crie uma aplicação a partir desta repo com build pack **Dockerfile**, porta `3000` e health check `/api/health`. Defina as duas variáveis Supabase como build arguments e variáveis de runtime. Associe um domínio HTTPS e configure os redirects de Auth para esse domínio. O container final executa como utilizador `node`, sem privilégios de root.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:auth-http
npx playwright install --with-deps chromium
npm run test:browser
npm start
```

`test:browser` requer um build e testa conflitos entre separadores, falhas de armazenamento, reflow, pesquisa, foco, alvos e contraste com Chromium/axe. As verificações automatizadas não demonstram conformidade WCAG completa nem substituem leitores de ecrã reais.

`test:auth-http` requer um build e verifica os quatro formulários de Auth por HTTP nativo e pelo transporte JavaScript, usando apenas entradas inválidas. Não cria contas, envia emails ou altera dados externos.

O script de desenvolvimento aceita os argumentos habituais de Next e os argumentos de um supervisor de preview. `ORBI_PREVIEW_PRODUCTION=1 npm run dev -- --port 4173` serve a compilação de produção para QA; não é necessário configurar esta variável no Coolify.

## Limites deliberados

- A escolha de plano controla as funcionalidades da conta e é demonstrativa. Os preços são de referência. Os documentos, as renovações e os movimentos do painel são simulados.
- O espaço pessoal e os projetos partilhados têm quadros separados. As dependências e as automatizações pertencem aos projetos partilhados Ultra.
- Até 500 tarefas, 50 projetos e 40 categorias personalizadas por conta/cópia local. Exporte/remova tarefas antigas antes de atingir o limite. Recorrências precisam de espaço para a próxima ocorrência.
- Os pedidos de privacidade são tratados na área de conta e no painel de administração. Os textos legais assinalam o estado de protótipo e precisam da identificação/contacto do operador e revisão antes de uma disponibilização pública.
- Sem JavaScript, a informação pública, os links e os formulários de Auth continuam acessíveis; a área interativa e o modo local requerem JavaScript. Não há service worker, fila offline de alterações nem envio de newsletters.
- A verificação da instância real e os testes de email dependem da configuração fornecida pelo proprietário. Os testes SQL locais não substituem essa validação.

## Estrutura

```text
src/app/                  Páginas App Router e Server Actions
src/components/           Componentes visuais e área de trabalho
src/lib/                  Validação, modo local, dados e clientes Supabase
supabase/migrations/      Instalação SQL versionada
tests/                    Regras de tarefas e autorização PostgreSQL em PGlite
docs/                     Decisões, fontes e evidência de validação
public/fonts/             Fontes locais e licenças SIL OFL
```

Não é incluído o ficheiro Illustrator original no repositório. As fontes são distribuídas sob SIL Open Font License; consulte as licenças em `public/fonts/`.

## Painel administrativo e faturação simulada

Aplique `supabase/migrations/20261106105026_orbi_operations_billing.sql` no Supabase self-hosted depois da migração de planos e antes de publicar a app. A migração cria o painel privado, preserva os planos e não inventa documentos para as mudanças anteriores.

1. No SQL Editor, atribua a função `owner` ao UUID da conta Orbi que irá administrar o painel. Use o UUID verificado na lista de utilizadores do Auth.

   ```sql
   insert into orbi_private.admin_roles (account_id, role)
   values ('<UUID da conta Orbi>'::uuid, 'owner')
   on conflict do nothing;
   ```

2. Entre com essa conta e abra `/admin`. Pode atribuir `support`, `operations`, `billing` e `auditor` separadamente. A base de dados verifica as funções em cada consulta e ação administrativa. O diretório inclui contas que já tinham um plano ou que entram na Orbi, mesmo quando o Auth serve outras aplicações.
3. Em **Subscrições → Contas de teste**, crie uma conta sintética para avançar o relógio, simular uma falha, repetir o pagamento ou registar um reembolso. O cenário é auditado e fica separado das contas Orbi. Os montantes e os documentos `DEMO-` são demonstrativos.
4. **Processar renovações vencidas** avança um ciclo por conta elegível, em lotes de até 100. Se a instância já tiver `pg_cron` configurado, pode agendar a mesma função, através de uma sessão proprietária da base de dados.

   ```sql
   select cron.schedule(
     'orbi-renewal-simulator',
     '*/15 * * * *',
     $job$select orbi_private.renew_due()$job$
   );
   ```

Defina opcionalmente `ORBI_RELEASE_SHA` e `ORBI_COOLIFY_URL` no ambiente do servidor para identificar a versão e disponibilizar o acesso ao Coolify em **Operações**. A saúde da aplicação, a validação da sessão e a resposta da Data API são sinais separados. A entrega SMTP aparece como «Sem dados» enquanto não houver uma fonte de telemetria.


## Colaboração Ultra

Aplique `supabase/migrations/20261106120953_orbi_ultra_collaboration.sql` depois da migração do painel administrativo e antes de publicar a app. O espaço de equipa abre em **A minha Orbi → Projetos partilhados**.

- Uma conta Ultra pode criar projetos e convidar editores ou leitores pelo email da conta Orbi. O destinatário encontra o convite em **Convites recebidos** depois de confirmar esse email. Os convites são internos à app e expiram em sete dias.
- O dono e os editores podem colaborar enquanto as respetivas contas e a do dono estiverem no Ultra. Leitores e participantes que desçam de plano mantêm consulta enquanto tiverem acesso. Um dono fora do Ultra pode revogar acessos ou propor a transferência para um participante Ultra que aceite.
- O Kanban apresenta 15 cartões por coluna e página. O progresso do grupo inclui o total do projeto, incluindo tarefas fora da página do Kanban. As tarefas partilhadas têm responsáveis, comentários e menções na caixa interna.
- Cada anexo tem até 512 KiB, com máximo de cinco por tarefa e 8 MiB por projeto. Os ficheiros ficam na base de dados privada e são descarregados através de uma rota que verifica a participação em cada pedido. Os anexos são servidos como download.
- Cada conta pode participar em até 50 projetos. Um projeto admite até 20 participantes, incluindo o dono, 20 convites pendentes e 500 tarefas. Cada tarefa admite 100 comentários.

### Dependências e automatizações Ultra

Aplique `supabase/migrations/20261106143612_orbi_ultra_advanced.sql` depois da migração de colaboração e antes de publicar esta versão.

- Na ficha de uma tarefa partilhada, editores e donos Ultra podem adicionar ou remover até 20 pré-requisitos do mesmo projeto. Para concluir a tarefa, todos os pré-requisitos têm de estar concluídos. Para reabrir um pré-requisito, reabra primeiro as suas dependentes concluídas. A base de dados rejeita ciclos e atualizações sobre versões antigas.
- Em **Automatizações**, o dono Ultra pode criar, pausar, retomar ou remover até 30 regras por projeto. Quando a tarefa de origem é concluída, a regra passa a tarefa de destino de **Por fazer** para **Em curso** se todos os pré-requisitos estiverem concluídos.
- Cada transição é tratada na mesma transação que a conclusão. O histórico mostra as 30 execuções mais recentes e distingue tarefas iniciadas, bloqueadas ou já em curso/concluídas. O projeto conserva as últimas 100 execuções. Repetir um pedido não repete a execução.
- Se o dono descer de plano, as regras ficam em pausa. Um regresso ao Ultra ou uma transferência aceite por um dono Ultra reativa as regras que estavam ativas para novas conclusões.

## Privacidade e campanhas

Aplique `supabase/migrations/20261106152005_orbi_privacy_campaigns.sql` antes de publicar a fase 5. **Privacidade** exige a função `privacy` e **Campanhas** exige `campaigns`. O `owner` mantém acesso às duas áreas. Atribua as funções na base de dados pelo procedimento já usado para os operadores.

- **Pedidos:** a própria conta pode pedir acesso, exportação ou eliminação em **O meu plano → Privacidade da conta**. Um operador assume o pedido, regista a verificação de identidade e prepara a execução. A verificação associa o pedido ao email confirmado atual. Se o email mudar, é preciso verificar novamente.
- **Exportação:** apenas o titular pode descarregar durante 48 horas, com sessão autenticada e o mesmo email confirmado. Os ficheiros são gerados no momento do pedido, com cache privada desativada. Incluem perfil Orbi, dados sincronizados, plano, faturação simulada, pedidos e participações. Tarefas partilhadas próprias ou atribuídas, comentários próprios e anexos próprios ainda acessíveis têm ficheiros separados, com ligações para as páginas seguintes ou para o anexo. Dados só do navegador continuam na exportação local.
- **Eliminação:** a migração cria a opção `orbi_private.privacy_settings.deletion_enabled` a `false`. A ativação depende de aprovação da política de retenção pelo operador. O ensaio deve usar uma base descartável. Antes da execução, a conta deve transferir todos os projetos partilhados de que é dona e deixar de ter funções administrativas. A execução elimina dados pessoais sincronizados, subscrição e faturação simulada, retira participações e convites associados, remove comentários e anexos do titular e desvincula o titular das tarefas partilhadas. Preserva o trabalho da equipa, os estados dos pedidos e eventos de auditoria desvinculados, e um identificador mínimo de encerramento para impedir nova adesão com a mesma conta. A identidade Supabase Auth pode ser partilhada com outras aplicações e fica fora da eliminação Orbi. Uma falha durante a execução reverte a transação e permite retomar.
- **Campanhas:** crie um rascunho, veja a versão guardada em larguras desktop e mobile e publique ou pause banners e pop-ups. O calendário é introduzido em UTC e a listagem mostra a hora de Lisboa. Em cada abertura ou atualização da app, a conta autenticada recebe o banner e o pop-up elegíveis mais recentes, segundo o plano e o intervalo. Cada pop-up aparece uma vez por sessão do separador e fecha com Escape ou com o botão. Se o navegador impedir o controlo de frequência, o pop-up fica oculto.
- **Newsletters:** os testes internos registam a versão e o destinatário sintético do segmento escolhido. O histórico mostra as 20 tentativas de teste mais recentes. O teste é uma simulação dentro do painel.
