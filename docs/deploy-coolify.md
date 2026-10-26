# Publicar a Orbi no Coolify

Domínio publicado e verificado em 2026-10-23: `https://orbi.phire.fyi`. O Coolify confirmou o deployment do commit `8110b6efdd96ed0eea51b62e31e7b9c728d75291`; a homepage e o modo local abriram por HTTPS. O envio e a receção de uma mensagem SMTP técnica foram verificados separadamente. A confirmação e recuperação PKCE, as sessões e o isolamento de duas contas passaram na API real; os fluxos SSR/Server Actions também passaram na compilação de produção local ligada à mesma instância. A revisão interativa completa do deployment continua pendente; consulte `docs/validation.md`.

## 1. DNS e aplicação

No Cloudflare, crie o registo DNS `orbi` a apontar para o servidor onde o Coolify publica as aplicações. Use o mesmo destino dos serviços existentes nesse servidor. O IP de origem deve ser o IP real do servidor, não um endereço da rede do Cloudflare.

No Coolify, crie uma aplicação a partir da repo privada `FunkyWhiteCat/orbi`, branch `main`, com acesso GitHub autorizado:

| Campo                | Valor                                |
| -------------------- | ------------------------------------ |
| Build pack           | Dockerfile                           |
| Dockerfile           | `/Dockerfile`                        |
| Base directory       | `/`                                  |
| Domain               | `https://orbi.phire.fyi`             |
| Port / Ports exposes | `3000`                               |
| Health check         | HTTP GET `/api/health`, porta `3000` |

Não é necessário publicar a porta 3000 diretamente na Internet. O proxy do Coolify encaminha o domínio para o container. Configure HTTPS com certificado válido no Coolify; se usar o proxy do Cloudflare, use SSL/TLS Full (strict) com um certificado válido na origem.

A imagem inclui `curl`, necessário para a verificação HTTP gerada pelo Coolify. O Dockerfile também define um healthcheck em Node.js para execução fora do Coolify. A verificação só é aprovada quando o endpoint responde com sucesso dentro do contentor.

## 2. Variáveis da aplicação Orbi

Defina no **recurso da aplicação Orbi** e disponibilize no build e no runtime:

```dotenv
APP_URL=https://orbi.phire.fyi
NEXT_PUBLIC_SUPABASE_URL=https://supa.phire.fyi
NEXT_PUBLIC_SUPABASE_ANON_KEY=<a chave anon já fornecida>
```

A chave não consta deste documento nem do repositório. O Dockerfile aceita os três build arguments; o domínio também tem um valor de produção predefinido. `APP_URL` é usado pelo servidor para construir os links de confirmação, recuperação e os redirects de Auth sem depender do hostname interno do proxy. Para outro domínio/staging, altere-o tanto no build como no runtime.

Em desenvolvimento, use `APP_URL=http://localhost:3000`, ou outro endereço de loopback e porta efetivamente usados. Apenas HTTPS e HTTP de loopback são aceites; valores com caminho, query, fragmento ou credenciais são rejeitados.

## 3. Variáveis do serviço Supabase

No **recurso Supabase**, em Environment Variables, configure:

```dotenv
API_EXTERNAL_URL=https://supa.phire.fyi
GOTRUE_SITE_URL=https://orbi.phire.fyi
ADDITIONAL_REDIRECT_URLS=https://orbi.phire.fyi/auth/callback,https://orbi.phire.fyi/auth/callback?next=/conta/password,https://orbi.phire.fyi/auth/confirm
```

`API_EXTERNAL_URL` deve chegar ao serviço Auth com a origem pública da API Supabase; não use `http://supabase-kong:8000`. Esta variável é diferente de `GOTRUE_SITE_URL`, que aponta para a Orbi. Links de confirmação gerados com um hostname interno não funcionam para os utilizadores. Depois de atualizar, envie um novo email de confirmação e verifique o destino; não reutilize um link antigo nem substitua o hostname manualmente.

Recrie/reinicie o serviço Auth para aplicar as variáveis. No template oficial atual do Coolify, `GOTRUE_SITE_URL` é lido diretamente e `ADDITIONAL_REDIRECT_URLS` é passado para `GOTRUE_URI_ALLOW_LIST` no container. Se o template instalado tiver sido personalizado ou for de outra versão, confira o mapeamento no Compose antes de alterar os nomes. Noutras instalações Docker oficiais de Supabase, o nome externo equivalente pode ser `SITE_URL`; o valor que deve chegar ao container Auth é `GOTRUE_SITE_URL`.

A instância exige confirmação por email. Configure o SMTP no mesmo recurso: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ADMIN_EMAIL` e `SMTP_SENDER_NAME`. Os dados do SMTP ficam no Coolify. Confirme que o remetente está autorizado no fornecedor do email.

Nesta instalação, o Resend foi validado com `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=2587`, `SMTP_USER=resend`, remetente `noreply@emails.phire.fyi` e nome `Orbi`. A password SMTP é a chave de envio do Resend, guardada apenas no Coolify. A porta 587 terminou por timeout no teste do servidor; a porta alternativa 2587 autenticou com STARTTLS e validação do certificado. Uma mensagem técnica foi aceite pelo SMTP e recebida numa caixa temporária [Mail.tm](https://mail.tm), com o remetente e identificador único esperados. A confirmação e a recuperação foram depois verificadas através de emails reais e troca PKCE com duas contas de teste, separadamente deste teste técnico.

As rotas da app suportam confirmação PKCE no mesmo navegador e confirmação por token hash. Para esta app, os templates de email com token hash podem usar:

Confirmação de conta:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup"
  >Confirmar conta</a
>
```

Recuperação de palavra-passe:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery"
  >Recuperar acesso</a
>
```

## 4. Deploy e verificação

Guarde a configuração e faça Deploy. Depois de o container estar saudável:

1. Abra `/` e `/planos`; confirme que as fontes e os estilos carregam.
2. Abra `/registar`, crie uma conta de teste e confirme o email. O link deve regressar a `https://orbi.phire.fyi`.
3. Crie uma tarefa na conta, atualize a página e verifique a persistência. A conta começa vazia; os exemplos pertencem ao modo local.
4. Teste logout, login e recuperação de palavra-passe.
5. Teste com duas contas e confirme que cada uma vê apenas as suas tarefas e projetos.

A migração SQL já foi aplicada pelo proprietário e as três tabelas recusam consultas anónimas, como previsto. O deployment, a entrega SMTP, as sessões e a escrita autenticada, os emails de Auth e o isolamento entre duas contas foram verificados na API real. SSR e Server Actions passaram na compilação de produção local contra essa instância. A validação interativa completa do deployment ainda está pendente. Não volte a executar a migração inicial numa base onde já foi instalada.

## Estado da publicação em 2026-10-23

- Aplicação `Orbi`, repo `FunkyWhiteCat/orbi`, branch `main`, Dockerfile e porta 3000, no projeto `My GitHub Projects` / `production`.
- DNS do domínio confirmado pelo Coolify; homepage e dashboard acessíveis por HTTPS.
- As três variáveis da aplicação foram guardadas para build e runtime, sem adicionar a chave à repo.
- `GOTRUE_SITE_URL` e `ADDITIONAL_REDIRECT_URLS` foram guardadas no recurso Supabase; foi confirmado o reinício da versão existente, preservando as versões das imagens. Depois de recuperar a ligação ao navegador, os valores efetivos foram verificados no terminal do contentor Auth: domínio `https://orbi.phire.fyi` e os três redirects indicados acima.
- O proprietário introduziu a configuração SMTP no Coolify. O remetente que ainda estava vazio foi preenchido com `noreply@emails.phire.fyi`. Os seis campos foram confirmados como presentes no ambiente Auth, sem imprimir credenciais. A ligação ao Resend autenticou com TLS validado na porta 2587. Após autorização para usar email temporário, uma mensagem técnica sem dados pessoais ou links de acesso foi enviada e recebida por Mail.tm. Posteriormente, duas contas temporárias verificaram confirmação/recuperação por email, troca PKCE, login/logout, persistência e isolamento no Data API.
- O primeiro teste de registo detetou links de confirmação com `supabase-kong`. O proprietário corrigiu `API_EXTERNAL_URL` e reiniciou o serviço; um novo email usou a origem pública e a confirmação PKCE passou. A [issue #1](https://github.com/FunkyWhiteCat/orbi/issues/1) foi encerrada.
- Criação e conclusão de uma tarefa local verificadas no navegador; a tarefa e o estado concluído persistiram após refresh.
- Foi necessário proteger uma referência a um ficheiro de completions OpenClaw inexistente no shell do servidor: o erro de arranque contaminava o Dockerfile lido pelo Coolify. O original foi preservado em `/root/.bashrc.orbi-backup-20261023`; só essa referência recebeu uma condição de existência/leitura. A sintaxe e o arranque do shell foram verificados antes de repetir o deployment.
- O healthcheck HTTP do Coolify exigia `curl` ou `wget`, ausentes na imagem inicial. Foi incluído `curl` na imagem de runtime. O deployment seguinte terminou com sucesso; não foi desativada a verificação de saúde.

## Fontes verificadas em 2026-10-23

- Coolify, template oficial Supabase: https://github.com/coollabsio/coolify/blob/main/templates/compose/supabase.yaml
- Supabase, redirect URLs: https://supabase.com/docs/guides/auth/redirect-urls
- Coolify, Supabase: https://coolify.io/docs/services/supabase
- Next.js 16.4.3, documentação instalada de self-hosting e redirects em `node_modules/next/dist/docs/`.

- Supabase Auth, configuração de `API_EXTERNAL_URL`: https://github.com/supabase/auth#api

## Atualização de concorrência e importação (issues #7 e #8)

Antes de publicar esta versão, execute uma vez `supabase/migrations/20261026092925_concurrency_and_import.sql` no SQL Editor da instância self-hosted, depois da migração inicial. Não reaplique a migração inicial. A atualização preserva tarefas, projetos e políticas RLS, acrescenta a revisão das tarefas e muda a resposta da importação para devolver contagens. O frontend atualizado requer essa revisão; sem a atualização SQL, a área autenticada indica erro ao carregar os dados.

A migração foi validada localmente em PGlite, com RLS ativa. O proprietário confirmou nesta conversa que aplicou esta nova migração na instância remota self-hosted. A execução foi feita pelo proprietário; o agente ainda não verificou o schema remoto nem os fluxos autenticados após a atualização. Após a instalação, testar com duas sessões da mesma conta: abrir uma tarefa, concluí-la na outra sessão e tentar guardar a edição antiga; o formulário deve manter o rascunho e indicar conflito. Importar a mesma cópia duas vezes, confirmar as contagens e as referências de projetos. Os controlos do modo visitante usam Web Locks, disponíveis em navegadores atuais em HTTPS/loopback; se não estiverem disponíveis, a aplicação recusa a gravação com uma mensagem em vez de arriscar perder dados.
