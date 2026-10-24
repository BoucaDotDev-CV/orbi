# Carregamento do conteúdo principal — 24/10/2026

Comparação da revisão publicada `4aa1fcfe9ae0436438ad0e312bba64784cb81229` com a candidata desta proposta. As duas versões foram compiladas em produção standalone e medidas em `http://127.0.0.1:3100`, no mesmo computador. Os resultados são locais e não são uma previsão do Coolify/Cloudflare. Os [dados estruturados](loading-metrics-20261024.json) incluem as amostras, condições, hashes dos três ficheiros de runtime e resultados dos testes.

## Alteração e compromisso

O CSS externo obrigava o navegador a esperar por outro pedido antes de apresentar a página. Foi ativado `experimental.inlineCss` no Next.js **16.4.3** para entregar os estilos com o HTML. Os estilos, contrastes, controlos e comportamento dos formulários mantêm-se. A opção funciona no build de produção e continua **experimental** nesta versão do framework.

As fontes locais Outfit e DM Sans passam pelo `next/font/local`: preload automático, nomes com hash e cache imutável. O fallback Arial recebe ajustes de tamanho e métricas. `display: optional` evita uma troca tardia de fonte: numa primeira visita lenta ou com fontes indisponíveis, o navegador pode manter a fonte alternativa nessa página. O texto permanece visível; numa ligação rápida as fontes da marca continuam a ser usadas. Não se alteraram os ficheiros das fontes, as dependências ou o lockfile.

**Custo:** o CSS é repetido no HTML e no conteúdo de navegação do framework, em vez de ser guardado apenas como uma folha externa. Nestes ensaios, a transferência total a frio aumentou cerca de **25–27 KiB por página**. A folha de estilos deixou de bloquear a primeira apresentação, mas a alteração não reduz o bundle JavaScript nem os dados totais enviados. A opção pode ser revertida em `next.config.ts`; uma atualização do Next.js deve voltar a verificar este comportamento e a navegação entre páginas.

## Medições a frio

Lighthouse **13.5.0**, Chrome **155**, viewport mobile simulado, perfil temporário, CPU ×4, RTT configurado de 150 ms e throughput de 1638,4 Kbps. No perfil DevTools, o Lighthouse aplica os seus valores de latência/throughput ajustados ao navegador; os parâmetros completos estão no JSON. Foram feitas **três execuções por rota, versão e perfil**, sem outras auditorias pesadas em paralelo. As tabelas apresentam medianas. HTML, CSS, scripts e fontes com falhas tornam a medição inválida.

### Limitação real de rede e CPU no navegador (`devtools`)

| Rota | LCP antes → depois | Redução | Desempenho antes → depois | CLS antes → depois |
| --- | ---: | ---: | ---: | ---: |
| `/` | 1,786 → 1,150 s | 35,6% | 98 → 100 | 0,0015 → 0 |
| `/app` visitante | 1,705 → 1,054 s | 38,2% | 99 → 100 | 0,00034 → 0 |
| `/planos` | 1,677 → 1,007 s | 40,0% | 99 → 100 | 0,0317 → 0 |

O FCP coincidiu com o LCP nestas amostras. A mediana de TBT passou, respetivamente, de 94/79/75 ms para 52/59/55 ms. Acessibilidade Lighthouse e Best Practices ficaram em **100 nas nove passagens da candidata**.

### Simulação padrão do Lighthouse (`simulate`)

| Rota | LCP antes → depois | Desempenho antes → depois |
| --- | ---: | ---: |
| `/` | 2,504 → 2,629 s | 97 → 97 |
| `/app` visitante | 2,634 → 2,779 s | 97 → 96 |
| `/planos` | 2,478 → 2,628 s | 98 → 97 |

Este perfil apresentou uma **regressão de 5–6% no LCP simulado**, juntamente com o maior HTML. Não se conclui que todos os cenários ficaram mais rápidos nem que o score padrão melhorou. A proposta privilegia o ganho medido na apresentação real sob limitação de rede; conserva os dois perfis para revisão, sem substituir a simulação por um único resultado favorável.

## Visitas repetidas e robustez

Ensaio separado com Playwright/CDP: 390 × 844, CPU ×4, latência de 150 ms, download de 1638,4 Kbps e upload de 675 Kbps. Cada rota foi carregada antes de voltar a carregar na mesma sessão. Três sessões por versão; condições diferentes do perfil Lighthouse acima.

| Rota | Mediana LCP antes → depois, cache aquecido |
| --- | ---: |
| `/` | 388 → 316 ms |
| `/app` visitante | 336 → 268 ms |
| `/planos` | 380 → 240 ms |

As fontes antigas exigiam revalidação; na candidata foram servidas do cache sem transferência. O HTML dinâmico de `/app` aumentou de aproximadamente 5 para 30 KiB neste ensaio. Um dos três reloads da candidata em `/app` registou CLS de 0,0016; a mediana foi zero. Estes ensaios curtos não representam todas as combinações de cache e navegação.

- Fontes normais, bloqueadas e atrasadas três segundos: texto visível, ligação para saltar ao conteúdo acessível por teclado e ausência de overflow. O atraso provocou CLS de 0,0014 na referência e zero na candidata. Foram inspecionadas as capturas com fontes normais/alternativas e do editor móvel.
- Navegação cliente homepage → planos → aplicação → homepage: estilos presentes, sem erros de runtime/hidratação; diálogo de tarefa mantém foco inicial e Escape. Confirmadas duas fontes com resposta 200 e cache imutável.
- **42 passagens axe-core 4.14.0**, em 1440 × 1000 e 390 × 844: zero violações nas regras WCAG A/AA avaliadas. Os itens incompletos de 24 passagens permanecem no JSON para revisão manual.
- **14 cenários funcionais, 14 regressões de teclado/offline e 21 combinações de layout** em 320/390/768 px aprovados, incluindo conteúdo longo e erros de armazenamento.
- Lint, TypeScript, **10 testes de regras/SQL**, build de produção e **15 cenários HTTP de Auth** aprovados.

Não foram alterados dados, autenticação, RLS, pagamentos, regras de cache privado ou a configuração do alojamento. O build local não tinha Supabase configurado: a passagem de Auth verifica o fallback e entradas inválidas, sem criar contas nem enviar emails. A integração autenticada no deployment, leitores de ecrã reais, Safari/dispositivos físicos e dados de campo/INP não foram repetidos. Zero violações automáticas não equivale a certificação WCAG. A candidata ainda precisa de publicação e confirmação no site.

## Repetir as medições

As ferramentas ficam na pasta ignorada, fora das dependências da aplicação:

```powershell
npm install --prefix tmp/audit-tools --no-save --package-lock=false --ignore-scripts lighthouse@13.5.0
npm run build
node -e "const fs=require('fs');fs.cpSync('.next/static','.next/standalone/.next/static',{recursive:true});fs.cpSync('public','.next/standalone/public',{recursive:true});"
$env:PORT='3100'
$env:HOSTNAME='127.0.0.1'
node .next/standalone/server.js
```

Noutro terminal, com o servidor já pronto:

```powershell
$env:QA_ORIGIN='http://127.0.0.1:3100'
$env:CHROME_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:QA_THROTTLING_METHOD='devtools'
$env:QA_TAG='candidate-devtools'
node scripts/measure-performance.mjs
$env:QA_THROTTLING_METHOD='simulate'
$env:QA_TAG='candidate-simulate'
node scripts/measure-performance.mjs
```

O script mede três vezes cada rota e guarda HTML, JSON completo e resumo em `tmp/performance/<tag>/`. Usar tags diferentes para a referência e candidata; não executar outros testes de navegador em paralelo. `QA_RUNS` permite 1–10 execuções e `QA_TOOLS_DIR` permite outro diretório das ferramentas. Os relatórios completos desta passagem estão na pasta local de QA; o JSON versionado conserva os valores necessários para analisar a comparação.

Documentação consultada na instalação de Next.js 16.4.3: `01-app/03-api-reference/05-config/01-next-config-js/inlineCss.md`, `01-app/03-api-reference/02-components/font.md` e `01-app/02-guides/lazy-loading.md` em `node_modules/next/dist/docs/`. Foram revistas as [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md) e o [aviso de segurança de 14/10/2026](https://nextjs.org/blog/nextjs-security-update-october-14-2026); a versão do framework permanece inalterada.
