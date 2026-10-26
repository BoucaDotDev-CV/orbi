# Emails de confirmação e recuperação

Os templates de autenticação da Orbi estão em `public/emails/confirmation.html.txt` e `public/emails/recovery.html.txt`. O logótipo PNG é derivado do componente de marca existente e da fonte local Outfit, a 2×, para manter a identidade mesmo nos clientes de email que usam fontes de sistema.

A composição usa fundo `#F5F2FF`, superfície lavanda `#DED6FF`, acento lima `#C5F567`, texto `#252037`/`#4D435E` e botão `#452095`, como a aplicação. O layout usa tabelas de apresentação e estilos inline; media queries reduzem os espaçamentos em ecrãs estreitos. Não depende de JavaScript, SVG ou fontes remotas para apresentar a mensagem ou a ação.

Os ficheiros terminam em `.html.txt` para serem servidos como `text/plain`. O corpo continua a ser um template HTML Go válido: Auth lê e renderiza o corpo, sem depender do MIME. Isto evita que o proxy acrescente scripts de desafio a uma resposta HTML. As imagens mantêm o MIME `image/png`.

## Supabase self-hosted / Coolify

Na configuração do serviço Supabase no Coolify, definir:

| Variável do serviço | Valor |
|---|---|
| `MAILER_TEMPLATES_CONFIRMATION` | `https://orbi.phire.fyi/emails/confirmation.html.txt` |
| `MAILER_TEMPLATES_RECOVERY` | `https://orbi.phire.fyi/emails/recovery.html.txt` |
| `MAILER_SUBJECTS_CONFIRMATION` | `Confirme o seu email · Orbi` |
| `MAILER_SUBJECTS_RECOVERY` | `Recupere o acesso à sua Orbi` |

O Compose existente mapeia estas variáveis para `GOTRUE_MAILER_TEMPLATES_*` e `GOTRUE_MAILER_SUBJECTS_*` no contentor Auth. Publicar primeiro os ficheiros e confirmar que Auth consegue obter os dois URLs. Aplicar as variáveis persistentes e recriar apenas `supabase-auth`, sem atualizar a imagem nem reiniciar a base de dados/stack inteira. Reiniciar um contentor existente sem o recriar não atualiza o seu ambiente.

Os templates preservam as variáveis Go `{{ .SiteURL }}` e `{{ .TokenHash }}`. Confirmação usa `/auth/confirm?...&type=signup`; recuperação usa `type=recovery`, que a aplicação encaminha para `/conta/password`. Não incluir chaves da Supabase nos templates. O URL de fallback usa o mesmo token da ação principal; não existem credenciais nos ficheiros versionados.

A configuração foi preparada para Supabase Auth `v2.186.0`, a versão instalada. A Supabase self-hosted lê os templates por HTTP, não pelo editor de templates da Supabase Cloud. Se o URL falhar ou o template Go for inválido, Auth pode voltar ao template padrão; a validação deve incluir o conteúdo efetivamente recebido.

## Verificação

Renderizar em desktop e a 390/320px; confirmar ausência de scroll horizontal, legibilidade com imagens bloqueadas e destino das ligações. Receber uma confirmação e uma recuperação numa caixa temporária autorizada, verificar os assuntos e o conteúdo de marca, e completar os dois percursos. Guardar apenas versões das mensagens sem tokens de acesso nas evidências partilhadas.

A pré-visualização Chromium não comprova renderização idêntica em todos os clientes, em particular Outlook/Word. Estilos inline, tabelas, PNG, fallback Arial e atributos HTML mantêm a estrutura essencial quando algumas propriedades decorativas são ignoradas.

Referências verificadas em 26/10/2026: [templates self-hosted](https://supabase.com/docs/guides/self-hosting/custom-email-templates), [variáveis dos templates](https://supabase.com/docs/guides/auth/auth-email-templates), [Auth v2.186.0](https://github.com/supabase/auth/blob/v2.186.0/README.md), [CSS suportado pelo Gmail](https://developers.google.com/workspace/gmail/design/css).
