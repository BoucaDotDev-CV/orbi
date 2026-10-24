# Diagnóstico do carregamento publicado — 24/10/2026

Base: `7aab88fba69fcc7a4d010d65132a8dd231c6edcb` (proposta #5). Esta proposta corrige a medição e reduz o CSS enviado por rota. As medições finais e respetivas condições são registadas neste relatório depois da comparação automática.

## Causa identificada nas medições anteriores

O recurso bloqueante de aproximadamente 120 KiB capturado no navegador deste computador identifica-se no próprio conteúdo como **NordVPN / Threat Protection Pro**, com os marcadores `tp-shield` e `Jangler`. Não é código versionado da aplicação. O conteúdo capturado tem 123 156 bytes e SHA-256 `76a8ebf1b3a80b91e21249124f08147628cee8cbbc4e070697996c377060dbec`. O recurso não é reproduzido nem enviado para o repositório.

Uma inspeção independente do mesmo endereço num navegador remoto Firecrawl não recebeu esse script nem os quatro marcadores. Observou os chunks normais do Next.js e o beacon do Cloudflare. O FCP dessa inspeção foi 676 ms, sem limitação de rede/CPU; **não é comparável** aos tempos Lighthouse anteriores e não constitui uma melhoria medida. Não foi obtido LCP nessa inspeção.

A evidência aponta para uma adição da proteção de navegação ao percurso local. As medições HTTPS anteriores com esse recurso estão contaminadas para avaliar exclusivamente o Orbi; não demonstram que o servidor ou o Coolify causam os cerca de 2,5 s. Não se desativou, contornou ou alterou a proteção do computador nem do alojamento.

## Correções

- `measure-performance.mjs` passa a rejeitar execuções com scripts bloqueantes inesperados no mesmo domínio, além dos erros de recursos já detetados. Guarda o relatório bruto e um diagnóstico separado, sem incluir o score numa comparação válida. A verificação não bloqueia pedidos de rede nem remove scripts. Os caminhos existentes do Next.js e do edge são reconhecidos; uma nova integração tem de ser revista no código antes de a aceitar como referência.
- Os estilos comuns continuam em `globals.css`. Cabeçalho/rodapé, homepage, planos, demonstração, Auth, páginas legais e workspace carregam as suas próprias folhas apenas nas respetivas entradas de servidor. Mantêm-se as fontes locais, os contrastes, o foco, os tamanhos de toque e todas as regras de apresentação.
- A movimentação conserva **659 tuplos de seletor, declarações e contexto de media query**. São comparados estilos calculados e auditada a acessibilidade em computador, tablet e telemóvel.
- Uma comparação em GitHub Actions usa dois checkouts, duas compilações de produção e o mesmo navegador/porta num runner Linux. Mede também a resposta pública de forma independente. Os relatórios completos são guardados como artefacto, sem credenciais, contas ou dados privados.

`inlineCss` mantém-se experimental no Next.js 16.4.3. Reduz-se o volume de estilos duplicados em HTML/RSC em vez de voltar a enviar todos os estilos a todas as rotas. As dependências e o lockfile permanecem inalterados; `npm test` passa a incluir os testes de validação das auditorias. A pasta temporária de QA fica excluída do lint para não analisar recursos de terceiros capturados durante o diagnóstico.

## Validação e reprodução

Lint, TypeScript, testes de regras/SQL/medição, build standalone e testes HTTP de Auth são executados antes de concluir a proposta. As comparações usam modo visitante; não verificam a instalação remota de SQL, entrega de emails ou dados privados. Zero violações automáticas não equivale a certificação WCAG. Não há medições de campo/INP, Safari, dispositivos físicos ou leitores de ecrã reais.

Para medir um build, usar `scripts/measure-performance.mjs` conforme [as instruções anteriores](loading-review-20261024.md#repetir-as-medições). Execuções com interferência falham explicitamente e conservam os ficheiros `*-invalid.json` para diagnóstico.

A workflow `Independent performance comparison` corre nas propostas de branches `perf/` quando mudam as entradas de runtime ou de auditoria. Instala Lighthouse 13.5.0 apenas na pasta temporária, compila base e candidata, faz três medições por rota em cada build e publica o artefacto `performance-comparison`. `scripts/performance-compare.mjs` também pode ser executado com `QA_BASELINE_DIR` e `QA_CANDIDATE_DIR` apontados a checkouts já compilados.

Foram consultadas as instruções de CSS, fontes e `inlineCss` incluídas no Next.js 16.4.3 e revisto o [aviso de segurança de 14/10/2026](https://nextjs.org/blog/nextjs-security-update-october-14-2026). Não há mudança de versão, autenticação, RLS, pagamentos, cache privado ou configuração do alojamento.
