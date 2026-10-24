# Diagnóstico do carregamento publicado — 24/10/2026

Base publicada: `7aab88fba69fcc7a4d010d65132a8dd231c6edcb` (proposta #5). Candidata medida: `f2010328208a742380629aa2d0add035dc9fbf7d`. A proposta reduz os estilos enviados por página e impede que a interferência de navegação seja aceite silenciosamente como referência. **Não foi publicada; os resultados abaixo comparam builds de produção, não duas versões publicadas.**

## Causa encontrada

O recurso bloqueante capturado no navegador deste computador contém as identificações **NordVPN / Threat Protection Pro**, `tp-shield` e `Jangler`. Tem 123 156 bytes; SHA-256 `76a8ebf1b3a80b91e21249124f08147628cee8cbbc4e070697996c377060dbec`. A amostra HTTPS anterior transfere 124 133 bytes nesse pedido, com aproximadamente 750 ms de bloqueio. O recurso não pertence ao código versionado da aplicação. O novo validador rejeita essa amostra real, conservando apenas o diagnóstico sanitizado no relatório versionado.

Uma inspeção preliminar do DOM num navegador remoto Firecrawl não encontrou esses marcadores. O script local remove o próprio elemento depois de executar, pelo que a ausência no DOM, isoladamente, não prova ausência na rede. O FCP remoto de 676 ms foi observado sem limitação de rede/CPU, sem LCP disponível; não é uma comparação Lighthouse.

A verificação independente mais forte é a [execução Linux no GitHub Actions](https://github.com/FunkyWhiteCat/orbi/actions/runs/40108288645): os pedidos e a auditoria de bloqueio do site público não apresentam esse recurso. A evidência aponta para uma adição da proteção de navegação ao percurso local. Os cerca de 2,5 s medidos anteriormente neste computador não isolam o custo do servidor/Coolify. Não se alterou nem contornou a proteção. Esta alteração da aplicação não remove o atraso introduzido por software externo.

Encontrou-se ainda um custo corrigível na aplicação: todas as páginas recebiam os estilos do workspace e das outras páginas, duplicados em HTML/RSC com `inlineCss`. A separação por rota reduz substancialmente o HTML e entre 4,9% e 9,2% dos bytes totais na comparação Linux.

## Alterações

- CSS comum em `globals.css`; folhas específicas para estrutura pública, homepage, planos, demonstração, Auth, páginas legais e workspace, importadas nas respetivas entradas. Conservam-se **659 tuplos de seletor, declarações e media query**, as fontes locais e as regras de acessibilidade.
- A medição rejeita erros de recursos críticos e scripts bloqueantes inesperados no mesmo domínio. Guarda relatórios brutos e diagnóstico separado; não bloqueia pedidos nem remove scripts. Os caminhos já existentes do Next.js e do edge são reconhecidos. Não é um detetor universal de interferência.
- Comparação automática em Linux entre dois checkouts compilados, no mesmo navegador e porta; três medições por rota, mobile, Lighthouse 13.5.0 e CPU 4×. As versões do Chrome, limitações e amostras individuais estão no [registo de resultados](published-bottleneck-metrics-20261024.json).
- Workflow manual `Published site performance` para repetir três medições por rota, com limitação real e simulada, depois da publicação. Ainda não foi executada: fica disponível no ramo principal após merge.
- Sem alterações de dependências, autenticação, RLS, pagamentos ou alojamento. `inlineCss` mantém-se experimental no Next.js 16.4.3.

## Antes e depois

Medianas de três execuções por rota. LCP mede quando aparece o principal conteúdo visível; os perfis e ambientes devem ser comparados separadamente.

### Linux independente — limitação DevTools

| Rota | LCP antes → depois | Variação | Bytes totais antes → depois |
|---|---:|---:|---:|
| / | 864 → 846 ms | −2,1% | 268 892 → 244 203 |
| /app | 899 → 817 ms | −9,1% | 325 659 → 309 580 |
| /planos | 854 → 826 ms | −3,3% | 272 141 → 248 163 |

Acessibilidade Lighthouse 100 em todas as amostras; CLS 0. Os ganhos das páginas públicas são pequenos e podem estar dentro da variabilidade do runner. Os scores de desempenho mantiveram-se em 99, 98 e 99, respetivamente. [Relatórios HTML/JSON no artefacto performance-comparison](https://github.com/FunkyWhiteCat/orbi/actions/runs/40108288645), com retenção de 14 dias.

### Windows local — limitação DevTools

| Rota | LCP antes → depois | Variação |
|---|---:|---:|
| / | 1 100 → 1 294 ms | +17,6% |
| /app | 1 042 → 994 ms | −4,6% |
| /planos | 1 002 → 1 224 ms | +22,1% |

**Há regressão neste perfil nas duas páginas públicas.** Ambas as versões foram medidas no mesmo endereço HTTP local, sem o recurso HTTPS da proteção. A regressão não pode ser atribuída a esse recurso. A separação de CSS reduz bytes consistentemente, mas não garante uma pintura inicial mais rápida em todos os ambientes. Uma experiência adicional de mover o CSS de planos para um layout não resolveu o resultado e foi retirada.

HTML descodificado: homepage 149 755 → 66 364 bytes; workspace 138 640 → 76 406; planos 137 686 → 47 278. Transferência total: −9,2%, −4,9% e −9,2%. Scores de desempenho e acessibilidade 100, CLS 0 nas nove amostras candidatas; esses scores não anulam a regressão de tempo observada.

### Windows local — rede simulada

| Rota | LCP antes → depois | FCP antes → depois |
|---|---:|---:|
| / | 2 477 → 2 473 ms | 816 → 663 ms |
| /app | 2 780 → 2 783 ms | 882 → 875 ms |
| /planos | 2 622 → 2 475 ms | 1 094 → 657 ms |

O LCP da homepage e do workspace fica praticamente estável; planos melhora 5,6%. Acessibilidade 100 e CLS 0 em todas as amostras. Não se misturam estes tempos simulados com os tempos DevTools.

### Site atualmente publicado — referência independente

Uma amostra Linux por rota, ainda da base publicada: LCP 1 372 ms (/), 1 012 ms (/app), 886 ms (/planos). Acessibilidade 100 nas três, CLS 0. Não é uma mediana nem uma comparação de produção antes/depois; a homepage teve TBT 696 ms e score de desempenho 83, pelo que continua a justificar acompanhamento. Avisos e respostas do edge constam dos relatórios. Sem dados de campo, não se conclui que todos os visitantes têm o mesmo atraso.

## Acessibilidade e verificação

- **63 auditorias axe, zero violações automáticas**: 21 estados em larguras 390, 768 e 1 440 px. Há 36 casos com itens inconclusivos, preservados para revisão; não equivale a certificação WCAG.
- Comparação de **191 632 propriedades calculadas** nos 63 casos: 191 630 iguais, duas diferenças de 1–2 níveis RGB no fundo de botões durante uma transição de hover. Sem outras diferenças de geometria, tipografia ou cores.
- Fontes normais, bloqueadas e atrasadas: texto visível, ligação para saltar para o conteúdo e foco por teclado preservados, CLS 0.
- 6 verificações de estilos/navegação, 14 fluxos de vistas, 21 casos de layout (320/390/768 px) e 14 verificações de teclado, diálogos, offline e armazenamento: todos passaram.
- Lint, TypeScript, build standalone, **14 testes de regras/SQL/validação da medição** e **15 cenários HTTP de Auth** passaram. [CI da candidata medida](https://github.com/FunkyWhiteCat/orbi/actions/runs/40108288450).
- Testes em modo visitante, com dados sintéticos. Não se verificou neste trabalho envio real de emails, sincronização autenticada, SQL remoto, Safari, dispositivos físicos, leitores de ecrã reais ou INP de campo.

## Reproduzir e interpretar

O [JSON versionado](published-bottleneck-metrics-20261024.json) inclui as amostras, condições, hashes dos ficheiros de runtime, diagnóstico sanitizado e resultados de QA. As alterações posteriores à revisão medida são apenas este relatório, os resultados e a workflow manual; o runtime permanece igual.

Para medir um build, usar `scripts/measure-performance.mjs` conforme [as instruções anteriores](loading-review-20261024.md#repetir-as-medições). Execuções inválidas falham explicitamente e conservam `*-invalid.json`. Não comparar scores de páginas com recursos em falta, bloqueios ou interferência detetada.

A workflow `Independent performance comparison` corre nas propostas `perf/` com alterações de runtime/auditoria. Usa dois builds e o mesmo runner/porta, sem credenciais de utilizadores. `scripts/performance-compare.mjs` aceita `QA_BASELINE_DIR` e `QA_CANDIDATE_DIR`. A execução manual publicada poderá confirmar o comportamento após uma eventual publicação, que não faz parte desta proposta.

Foram consultadas as instruções de CSS, fontes e `inlineCss` incluídas no Next.js 16.4.3 e revisto o [aviso de segurança de 14/10/2026](https://nextjs.org/blog/nextjs-security-update-october-14-2026). O benefício confirmado é a redução de dados e a correção das referências contaminadas; a aceleração de LCP depende do perfil, com as regressões Windows explicitadas acima.
