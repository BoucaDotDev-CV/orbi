# Validação — 23 de outubro de 2026

## Verificado localmente

- `npm ci --no-audit --no-fund`: instalação a partir do lockfile.
- `npm run lint`: regras Next, React, TypeScript e acessibilidade, sem as desativar.
- `npm run typecheck`: TypeScript estrito.
- `npm test`: oito testes/suites aprovados, incluindo execução da migração SQL em PostgreSQL/PGlite com roles `anon` e `authenticated` e duas identidades de utilizador.
- `NEXT_TELEMETRY_DISABLED=1 npm run build`: compilação de produção Next.js 16.4.3 aprovada; homepage, planos e quatro páginas legais pré-renderizadas; `/app` dinâmico por pedido.

Os testes verificam datas inválidas e anos bissextos; limites do backup; recorrências entre meses/anos; repetição de uma conclusão; reabertura sem duplicar a próxima ocorrência; timestamps com offset vindos de PostgreSQL; leitura e escrita entre contas bloqueadas; tentativa de mudar a propriedade bloqueada; associação a projeto de outra conta bloqueada; importação inválida integralmente revertida; acesso anónimo a tabelas e RPCs negado.

Depois da escolha de `https://orbi.phire.fyi`, foram adicionados três testes da origem de Auth: domínio de produção independente dos headers do proxy, rejeição de URLs com credenciais/caminhos/parâmetros ou protocolo indevido, e preservação de endereços de loopback no desenvolvimento. O build também passou com `APP_URL=https://orbi.phire.fyi`. A publicação no Coolify, a entrega SMTP, a confirmação PKCE, a recuperação e o isolamento de duas contas na API real foram entretanto verificados. As Server Actions e o SSR também passaram nos testes HTTP da compilação de produção local ligada à instância real; a revisão interativa completa do deployment continua pendente. A configuração e o estado de operação constam de `docs/deploy-coolify.md`.

Foi usada ESLint 9.39.4 por compatibilidade com as peer dependencies dos plugins distribuídos em `eslint-config-next@16.4.3`. A versão emite um aviso de descontinuação. Uma tentativa com ESLint 10 passou o lint mas produziu uma árvore de peers incompatível, pelo que não foi retida. Não foram usados `--force` ou `--legacy-peer-deps` para ocultar o conflito.

## Ligação à instância self-hosted

- O proprietário aplicou a migração SQL. As variáveis da instância foram configuradas em `.env.local`, com permissões `0600`, fora do Git. Nenhum valor da chave foi adicionado ao código ou à documentação.
- O Cloudflare bloqueou inicialmente os pedidos com Error 1010. O proprietário ativou uma exceção de Browser Integrity Check limitada aos caminhos da API de Auth e REST; os pedidos seguintes chegaram à Supabase.
- `/auth/v1/health` respondeu HTTP 200 (GoTrue v2.186.0). `/auth/v1/settings` respondeu HTTP 200: registo ativo, email ativo e confirmação de email obrigatória.
- `orbi_tasks`, `orbi_projects` e `orbi_categories` responderam HTTP 401 / PostgreSQL `42501` a consultas anónimas com `limit=0`. O resultado confirma que as tabelas são encontradas pelo Data API e que o acesso anónimo é negado, conforme os GRANT da migração. Esta foi a verificação inicial anónima; os testes posteriores com duas contas reais também verificaram o isolamento descrito abaixo.
- O build local também passou com as variáveis da instância configuradas. O workflow remoto [Orbi checks](https://github.com/FunkyWhiteCat/orbi/actions/runs/39976439606), no commit inicial da implementação, terminou com sucesso.

## Limites da evidência

- A migração e as políticas passaram inicialmente numa base local isolada. A instância real foi depois testada com duas contas temporárias: confirmação PKCE, login, recuperação, atualização de palavra-passe, logout, escrita autenticada, persistência noutro cliente e isolamento pelo Data API. A compilação de produção local também passou os testes HTTP de formulários, sessões SSR e Server Actions contra essa instância. Isto não substitui a validação interativa de autenticação e sincronização entre dispositivos no deployment publicado. As contas de teste foram mantidas; as tarefas, projetos e categorias sintéticos criados pelos testes da API foram removidos.
- O ambiente inicial de QA falhou com timeout em `Emulation.setFocusEmulationEnabled`; os respetivos testes HTTP locais não conseguiram alcançar o serviço. Após a publicação, outro acesso de navegador abriu a homepage e a dashboard por HTTPS. Criação, conclusão e persistência após refresh foram verificadas no modo local, com inspeção visual desktop. Numa passagem posterior foram verificados navegação mensal, Hoje, seleção de data vazia, Kanban, contagens de progresso e abertura do editor com Enter. Ainda faltam a revisão interativa completa das restantes vistas, mobile, ciclo de foco e falhas de rede no cliente. A falha de ligação ao backend foi entretanto simulada apenas no servidor de teste, com escrita recusada e dados remotos preservados. Não é uma auditoria WCAG ou de acessibilidade completa.
- Não foi possível obter relatórios Lighthouse nos perfis mobile/slow/survival. Não são apresentados scores, LCP, CLS, TBT, INP ou uma aprovação de orçamento de transferência.
- Como inspeção de artefactos, o HTML estático da homepage tem 28.261 bytes (5.705 bytes comprimidos com gzip local); o CSS fonte tem 49.844 bytes (9.245 bytes em gzip local). As duas fontes WOFF2 totalizam 69.224 bytes. Estes valores **não representam uma transferência medida num navegador** e não incluem todos os chunks JS, RSC, headers, prefetch ou comportamento de compressão do alojamento.
- O `npm audit` foi rejeitado pela revisão automática por poder transmitir metadados de dependências à npm. Não foi contornado nem considerado aprovado. Foram consultados os avisos oficiais de Next.js e a versão publicada foi fixada. Isto não equivale a uma auditoria completa de todas as dependências.
- O build Docker e o deployment do commit `8110b6efdd96ed0eea51b62e31e7b9c728d75291` passaram no Coolify. Foi necessário corrigir uma referência de completions inexistente no shell do servidor e incluir `curl` na imagem para o healthcheck HTTP gerado pelo Coolify. O estado Success e a aplicação pública foram observados. Isto não certifica os fluxos autenticados ou a entrega de emails.

## Publicação e Auth

`https://orbi.phire.fyi/` e `/app` foram abertos no navegador. O domínio, o acesso GitHub existente, as variáveis de build/runtime e o healthcheck foram configurados no Coolify. O Supabase manteve as versões das imagens existentes; foram guardados o domínio de Auth e os três redirects da aplicação, e o reinício da versão existente foi confirmado. Depois de recuperar a ligação ao navegador, o terminal do contentor Auth confirmou `GOTRUE_SITE_URL=https://orbi.phire.fyi` e os três valores esperados em `GOTRUE_URI_ALLOW_LIST`.

O proprietário introduziu os dados SMTP no Coolify. A verificação inicial detetou o email de remetente ainda vazio; foi preenchido com `noreply@emails.phire.fyi`. Os seis campos SMTP passaram a estar presentes no ambiente do contentor Auth. Um teste do servidor ao Resend terminou por timeout na porta 587; a porta alternativa 2587 autenticou com STARTTLS e certificado validado. A configuração foi aplicada usando a versão existente do serviço. Os valores das credenciais SMTP não foram impressos ou adicionados ao projeto.

Após autorização para usar email temporário, foi criada uma caixa [Mail.tm](https://mail.tm) exclusiva para o teste. O servidor enviou uma mensagem com assunto `Orbi - teste de entrega SMTP`, remetente `noreply@emails.phire.fyi` e um identificador aleatório no corpo. O SMTP aceitou a mensagem sem destinatários recusados. A API da caixa temporária devolveu uma mensagem recebida com assunto, remetente e identificador correspondentes. O envio e a receção SMTP foram assim verificados, sem dados pessoais ou links de autenticação. Este teste inicial enviou diretamente pelo SMTP. Os fluxos reais de confirmação e recuperação foram depois testados separadamente, conforme a secção seguinte.

## Verificação posterior da instância real

O primeiro email real de registo revelou links com o hostname interno `supabase-kong`. O proprietário atualizou `API_EXTERNAL_URL` para a origem pública e reiniciou o serviço. Os novos emails passaram a usar `https://supa.phire.fyi/auth/v1/verify`. A conta A confirmou e entrou; a conta B confirmou o email pelo link HTML original, recebeu o redirect esperado com código e trocou esse código por uma sessão PKCE válida. A [issue #1](https://github.com/FunkyWhiteCat/orbi/issues/1) foi encerrada com esta evidência.

Na API real passaram criação e edição de tarefas, projetos e categorias; leitura persistida noutro cliente; ausência de dados da conta A nas três tabelas consultadas pela conta B; alteração/eliminação cruzadas sem linhas afetadas; inserção com proprietário forjado, transferência de propriedade e associação a projeto alheio recusadas; RPC de conclusão alheia recusada; conclusão recorrente idempotente com a próxima data e checklist reposta; importação válida; reversão integral da importação inválida; acesso anónimo negado. A recuperação por email, destino `/conta/password`, troca PKCE, atualização da palavra-passe, rejeição da anterior, login com a nova e logout também passaram.

Quarenta verificações HTTP adicionais passaram na compilação de produção local, com `APP_URL=https://orbi.phire.fyi` e a Supabase real: rotas públicas e legais, 404, destinos de Auth inválidos sem open redirect, submissão dos formulários de login de A/B, sessão SSR, Server Actions de tarefas, propriedade definida pelo servidor mesmo com `user_id` forjado no payload, isolamento de SSR e de mutações, rejeição de anónimos e entradas inválidas, persistência de conclusão e eliminação, logout e ausência de dados privados após sair. Uma falha de transporte para a Supabase foi injetada apenas no processo de teste: a mutação falhou e a leitura posterior confirmou os dados remotos intactos. O deployment e a infraestrutura não foram alterados por esta simulação. Não prova a preservação dos campos num navegador offline.

Doze verificações adicionais passaram usando diretamente o servidor standalone produzido pelo build. O transporte React Server Actions, codificado com a versão instalada de React/Next (o mesmo formato usado com JavaScript), submeteu a recuperação da conta B. O email público redirecionou para o callback esperado; a rota `/auth/callback` desta compilação trocou o código usando o cookie PKCE e definiu uma sessão reconhecida pelo SSR. A atualização de palavra-passe passou pela Server Action da Orbi; a palavra-passe anterior foi recusada, a nova entrou e o logout voltou a remover os dados privados do SSR. O callback foi exercitado no servidor local com o código/query original e a sessão de teste, sem seguir o browser para o deployment público. Estes testes não demonstram uma interação visual publicada.

Duas tentativas adicionais de submissão HTTP nativa, sem o transporte de JavaScript, enviaram o email de recuperação mas não terminaram a resposta dentro dos 55 segundos do teste. O transporte React Server Actions passou depois. A causa do timeout do fallback nativo não ficou isolada e está registada na [issue #2](https://github.com/FunkyWhiteCat/orbi/issues/2); não se declara esse percurso aprovado, nem é confundido com o percurso com JavaScript.

Não foram usadas chaves administrativas, nem foram incluídos no Git emails das contas, passwords, tokens, cookies ou links de autenticação completos. Os scripts de QA com estado privado permanecem fora do repositório. O código funcional não mudou nesta ronda.

## Validação interativa ainda pendente

As parcelas de teclado/mobile e os fluxos autenticados descritos nas secções finais foram entretanto verificados no deployment: recuperação por email, sessões, sincronização por reload e falhas de rede na interface. Mantêm-se por concluir a revisão completa das restantes vistas/fluxos, cenários adicionais de falha e testes em dispositivos físicos. O bloqueio anterior do navegador e as passagens parciais abaixo são histórico. Não há aprovação Lighthouse ou auditoria WCAG completa.

## Passagem publicada com TinyFish — 24 de outubro de 2026

Depois da ligação autorizada pelo proprietário, a [execução desktop](https://agent.tinyfish.ai/runs/6b5a4447-4e88-46b2-b162-34f19a221a8e) terminou sem erro (35 passos, 131 segundos). O relógio do navegador estava em 23/10 UTC; a data desta secção é Europe/Lisbon. O relatório do agente indicou criação de um projeto de QA, criação de tarefa com notas/prioridade/checklist/recorrência diária, edição do título, conclusão com exatamente uma ocorrência seguinte, consulta do calendário e do Kanban, e abertura da homepage e dos planos. Os dados tinham prefixo `QA-TF-20261024` e pertenciam apenas ao modo visitante dessa sessão; não foram usadas contas reais.

O relatório não confirmou explicitamente a persistência depois de reload nesta passagem. A vista de progresso foi aberta, sem uma nova verificação quantitativa. No checkout foram reconhecidos links; não se considera uma inspeção visual completa da página de pagamento. O agente referiu capturas internas, mas a API não devolveu URLs de imagens exportáveis; a evidência disponível é o registo da execução, e não imagens inspecionadas separadamente.

| Parcela | Resultado desta passagem |
| --- | --- |
| Fluxo de tarefas/projeto no modo visitante desktop | Reportado como aprovado pelo TinyFish |
| Calendário e ocorrência seguinte | Reportados como coerentes |
| Homepage e planos desktop | Abertos |
| Teclado | Parcial; Shift+Tab, Escape e reposição/contenção de foco não ficaram comprovados |
| Viewport mobile 390 × 844 | Não testado; controlo indisponível |
| Falha de rede/offline no cliente | Não testada; emulação indisponível |
| Fluxo sem JavaScript da issue #2 | Não testado; controlo indisponível |

A [execução focada na recuperação sem JavaScript](https://agent.tinyfish.ai/runs/83b1782e-6bf6-4521-b3e8-b577173dedba) abriu `/recuperar` e terminou como `NOT TESTED`: não havia um controlo documentado para desativar JavaScript. Não submeteu o formulário, não enviou email e não alterou credenciais. A issue #2 mantém-se aberta. A ausência desses controlos não foi tratada como um resultado aprovado.

O código funcional não mudou nesta passagem. Para completar estas parcelas é necessário um ambiente de navegador com controlo de viewport, teclado, rede e JavaScript.


## Correção do fallback nativo de Auth — 24 de outubro de 2026

Com autorização para usar a ferramenta local, foi encontrado Playwright 1.62.1, mas sem o executável Chromium. O instalador oficial recebeu uma página HTML `Site Unavailable` em vez do arquivo do navegador; a instalação falhou. Não foi exposta uma ferramenta de controlo da extensão local. Não foi executado Chromium, nem foram produzidas novas capturas ou aprovados mobile, foco ou offline no cliente.

A investigação prosseguiu por HTTP. A reprodução nativa que antes excedia 12 segundos passou a terminar em cerca de 0,05 segundos, com a mensagem de validação no HTML, depois de substituir a resposta com FormState por POST → redirect → GET. Os formulários são Server Components; apenas o botão de espera usa `useFormStatus`. As Server Actions mantêm Zod, autenticação e PKCE, e redirecionam para destinos internos fixos com códigos de mensagem permitidos. Não são colocados emails, palavras-passe ou mensagens arbitrárias nos parâmetros. Um código de mensagem não concede sessão nem comprova que uma operação aconteceu.

Foi adicionado `npm run test:auth-http`, executado depois do build e também no CI. Passaram 15 cenários na compilação standalone: entradas inválidas nos quatro formulários, validação adicional de password/nome, pelo transporte nativo e pelo transporte React Server Actions, redirect limitado e mensagem de erro no HTML; códigos desconhecidos e propriedades de protótipo não produzem mensagens. O teste usa apenas entradas inválidas e não faz mutações externas.

Passaram também 12 verificações adicionais com a Supabase real e a conta temporária B: pedido **nativo** de recuperação com resposta 303, receção do email com origem pública, redirect correto, callback com o cookie PKCE, sessão reconhecida no SSR, atualização da palavra-passe pelo transporte JavaScript, rejeição da anterior, login nativo com a nova, sessão SSR, logout e remoção dos dados privados do SSR. A credencial sintética foi atualizada apenas no estado privado de QA. Não houve nova conta nem alteração de dados do proprietário.

Lint, TypeScript, os oito testes existentes, build de produção e os 15 cenários HTTP passaram. Estes resultados verificam a compilação local ligada à instância real; não são uma execução visual de navegador nem a verificação desta alteração no deployment. A issue #2 fica aberta até publicar e verificar o fallback no deployment. Continuam pendentes a revisão mobile, o ciclo completo de foco/teclado e as falhas de rede no cliente.

## Retoma no Windows com Chrome instalado — 24 de outubro de 2026

O código foi recuperado de `main` no commit `e2c34fec018b0224030f80aad258a4e18efac722`. Playwright 1.62.1 conseguiu controlar o Chrome já instalado no Windows, em modo headless e com contextos descartáveis. Não foi necessário descarregar outro navegador nem usar o perfil pessoal do proprietário.

### Site publicado

Os quatro formulários foram abertos em contexto com JavaScript desativado. Foi recolhida a referência real de cada Server Action e submetido multipart nativo com dados deliberadamente inválidos, que param na validação antes de qualquer chamada externa de Auth. `/entrar`, `/registar`, `/recuperar` e `/conta/password` responderam com HTTP 303 para o código interno esperado e apresentaram o erro no HTML seguinte. Os percursos completos POST e GET demoraram aproximadamente 396, 232, 192 e 196 ms, respetivamente. A reprodução anterior do timeout com email inválido está assim resolvida no deployment observado. Estes testes não enviaram email, criaram contas nem alteraram passwords. Não identificam o commit do contentor no Coolify.

Foram capturadas as páginas `/`, `/planos`, `/planos/pagamento?plano=pro`, `/entrar`, `/registar`, `/recuperar` e `/app` num viewport mobile de 390 × 844. Todas tinham largura de documento de 390 px, sem overflow horizontal. Foram inspecionadas visualmente capturas da homepage, planos, login e dashboard. Isto é uma passagem Chrome com emulação de viewport/toque; não constitui teste em iOS/Android físico ou aprovação de todos os breakpoints.

No deployment foram reproduzidos dois problemas do menu mobile: o foco permanecia fora da navegação ao abrir e Escape não fechava o menu. O editor de tarefas também abria com foco no botão Fechar, apesar da intenção de focar o título. A passagem local adicional encontrou uma saída do foco do diálogo durante Tab e ausência de reposição de foco no botão de origem.

### Correções e compilação local

- O menu mobile passa a focar o botão Fechar, conter Tab/Shift+Tab, fechar com Escape e repor o foco na origem. A navegação fechada fica `inert`; enquanto está aberta, o conteúdo por trás fica `inert` e o scroll do documento é suspenso. O menu aberto tem nome e semântica de diálogo modal, e o botão de abertura expõe o estado e o destino. O comportamento é limitado ao breakpoint mobile de 740 px.
- Os diálogos contêm o ciclo Tab/Shift+Tab e repõem explicitamente o foco na origem ao desmontar. O título da tarefa recebe foco depois de `showModal()`. Um diálogo de projeto aberto a partir do menu possui o seu próprio ciclo de teclado: Escape fecha primeiro esse diálogo, mantendo o menu aberto; o segundo Escape fecha o menu.
- Passaram os 14 cenários finais de navegador na compilação de produção standalone, incluindo os sete percursos mobile anteriores, foco inicial do editor, 24 Tab e 24 Shift+Tab sem sair do diálogo, Escape e reposição de foco; ciclo equivalente no menu; exclusão da navegação fechada; diálogo de projeto sobre o menu; formulário de tarefa mobile dentro do viewport e gravação com sucesso.
- Com a dashboard visitante já carregada, foi cortada a rede no contexto do navegador. Criar uma tarefa continuou a funcionar; após restabelecer a ligação e recarregar a página, a tarefa persistiu. Não há promessa de abrir ou recarregar a aplicação offline: não existe service worker. Este resultado não verifica a conta sincronizada.
- Foi simulada uma falha de `localStorage.setItem` apenas no contexto descartável. A interface apresentou o erro, manteve o editor e o título preenchido, e o conteúdo anteriormente gravado permaneceu idêntico. Os dados sintéticos existiram apenas nos contextos de teste.
- Passaram lint, TypeScript, os oito testes de regras/SQL, build de produção e os 15 cenários `test:auth-http`. O build local não tinha credenciais Supabase; o fallback de configuração foi exercitado localmente e a validação configurada foi exercitada separadamente no deployment. Uma tentativa inicial de build encontrou `EPERM` do Windows na criação de uma pasta; a repetição com acesso de execução adequado terminou com sucesso, sem alteração de dependências ou do lockfile.

### Trabalho pendente à data desta etapa

As correções de teclado desta ronda foram verificadas localmente e propostas numa branch; ainda precisam de publicação e nova verificação no site. A issue #2 mantém-se aberta para o percurso publicado com email válido, receção e callback PKCE, que não foi repetido nesta sessão. As credenciais privadas das contas sintéticas do ambiente anterior não foram transferidas para este checkout. Faltam também falhas de rede na interface autenticada, sincronização entre dispositivos e a restante revisão interativa das vistas. Não foi feita nova auditoria Lighthouse, WCAG completa ou verificação administrativa do Coolify.

## Verificação autenticada no deployment — 24 de outubro de 2026

A aplicação publicada em [orbi.phire.fyi](https://orbi.phire.fyi), depois do merge da [proposta #3](https://github.com/FunkyWhiteCat/orbi/pull/3) no commit `a558dd6328ada107c37ae14df47be8d2adafa63a`, foi testada com uma nova conta sintética e uma caixa dedicada de [Mail.tm](https://mail.tm). As credenciais anteriores não estavam disponíveis no Windows. Foram usadas apenas a UI pública, as Server Actions públicas e o email recebido; nenhuma chave administrativa, consulta SQL, configuração Supabase ou serviço de infraestrutura foi alterado.

### Recuperação e sessões

- O registo publicado enviou a confirmação real a partir de `noreply@emails.phire.fyi`. A ligação original usou `https://supa.phire.fyi/auth/v1/verify`; ao abri-la no mesmo contexto, o callback PKCE estabeleceu a sessão e regressou a `/app`.
- A recuperação com email válido passou por multipart HTTP nativo, com as referências reais do formulário e os cookies do contexto com JavaScript desativado. Terminou em HTTP 303 para `/recuperar?estado=sent`, com a mensagem no HTML, em cerca de 2,0 segundos incluindo a abertura inicial da página.
- O email de recuperação foi recebido. A ligação original, sem reescrever o hostname ou o destino, regressou a `/conta/password`; a sessão foi reconhecida pelo servidor.
- A palavra-passe sintética foi alterada através da Server Action por HTTP nativo. A anterior foi recusada, a nova entrou e a sessão foi reconhecida no SSR. A alteração da palavra-passe não foi submetida por UI automatizada.
- Numa verificação adicional, o próprio navegador com JavaScript desativado preencheu e submeteu o formulário de recuperação. A navegação terminou com a mensagem de sucesso em cerca de 1,8 segundos. O segundo email chegou e a respetiva ligação estabeleceu a sessão de recuperação na página correta. Isto verifica o percurso visual nativo publicado que faltava à [issue #2](https://github.com/FunkyWhiteCat/orbi/issues/2); a issue foi encerrada com esta evidência.
- O logout foi executado na UI publicada. Os cookies de sessão desapareceram e um novo GET a `/app` não continha o nome nem os títulos privados da conta sintética no HTML do servidor.

### Sincronização entre sessões independentes

Foram iniciados dois contextos Chrome com cookies separados e login independente na mesma conta: desktop 1440 × 1000 e mobile 390 × 844 com emulação de toque. Não foram copiados cookies de um contexto para o outro.

A criação no desktop de um projeto e de uma tarefa com notas, prioridade e associação ao projeto apareceu na sessão móvel depois de recarregar. A edição do título/notas no móvel apareceu no desktop depois de recarregar. A conclusão no móvel foi lida como concluída no desktop. O segundo contexto não se atualizou automaticamente antes do reload, em conformidade com o desenho atual: a aplicação consulta o servidor ao abrir/recarregar e após as próprias alterações; não utiliza Realtime.

Estes resultados verificam duas sessões de navegador isoladas a aceder à instância real. Não constituem uma execução em dois dispositivos físicos ou em Safari/iOS.

### Falhas de rede na interface autenticada

- Com o editor já preenchido, foi desligada a rede apenas no contexto desktop. Criar a tarefa apresentou o erro de ligação e manteve o editor, o título e as notas. A sessão móvel independente confirmou que nenhuma nova tarefa tinha sido criada e que os dados anteriores permaneciam intactos.
- Depois de restabelecer a rede, o mesmo formulário foi novamente submetido. A sessão móvel leu exatamente uma ocorrência da tarefa.
- Durante uma edição, foi injetada uma resposta HTTP 503 apenas no pedido da Server Action do contexto de teste, sem contactar ou alterar a infraestrutura. A interface apresentou o erro e preservou os campos editados; a outra sessão confirmou que o valor guardado no servidor não mudara.
- Depois de retirar a simulação, repetir a gravação atualizou a mesma tarefa. A outra sessão confirmou o título novo, a ausência do antigo e nenhuma duplicação.

Estas falhas foram simuladas antes de uma escrita bem-sucedida. Não verificam perda de resposta depois de o servidor já ter confirmado uma inserção, fila offline, conflito de edições simultâneas ou recuperação de um servidor indisponível.

### Resultado e limites

Passaram 16 verificações de fluxos autenticados, além da criação da caixa dedicada de email. Foram inspecionadas capturas da interface, incluindo o erro offline com os campos preservados. O código funcional não mudou nesta ronda. Não foi necessário voltar a executar a migração, atualizar imagens ou alterar SMTP, confirmação de email, PKCE ou RLS.

Os dados sintéticos das tentativas e da passagem final foram mantidos apenas na conta de QA. Credenciais, tokens, cookies e identificadores das mensagens ficam em ficheiros ignorados por Git; não são incluídos neste relatório nem no repositório. A conta pode ser reutilizada em testes posteriores.

As parcelas autenticadas de recuperação, sessões, sincronização por reload e falhas de rede acima estão concluídas. Permanecem fora desta evidência a revisão completa de todas as vistas/fluxos, os cenários de falha adicionais referidos acima, dispositivos físicos, Lighthouse e auditoria WCAG completa.

Documentação de apoio consultada: [API Mail.tm](https://docs.mail.tm/) e [changelog Supabase](https://supabase.com/changelog.md). Não foi adotada nenhuma alteração de versão ou infraestrutura do serviço gerido.

## Revisão adicional de vistas, acessibilidade e desempenho — 24/10/2026

O [relatório de qualidade](quality-review-20261024.md) regista problemas reproduzidos no calendário, backups, demonstração de planos, navegação móvel, contraste, alvos de toque e reflow, bem como as correções verificadas localmente. Inclui 42 passagens axe-core, 14 cenários funcionais, 21 combinações de layout, medições Lighthouse e a comparação de uma lista de 500 tarefas. Os [dados estruturados](quality-metrics-20261024.json) distinguem a referência publicada das medições locais. Estas novas correções ainda precisam de publicação e verificação no site; não substituem os limites da evidência de acessibilidade e desempenho descritos no relatório.
