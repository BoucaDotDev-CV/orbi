# Reteste do foco nas datas selecionadas — 26/10/2026

O reteste do deployment após o PR #9 encontrou uma falha residual de WCAG 2.2, 2.4.13 Focus Appearance (AAA): o foco corrigido tem área suficiente numa data normal, mas não numa data já selecionada. Isto não é uma nova falha AA confirmada.

A seleção desenha um contorno interior roxo de 2px (`#7045F6`). O foco de 3px com offset -3px sobrepõe esse contorno com `#452095`. A mudança entre estes dois roxos fica abaixo de 3:1; apenas a faixa adicional de 1px contribui com contraste suficiente. Verificar apenas a espessura/offset computados não deteta o defeito.

## Medições no deployment

Capturas Chromium 145.0.7632.6 a 1×, Playwright 1.58.0; comparação dos mesmos píxeis antes/depois do foco. Cinco datas por largura: quatro cantos e o dia atual, nos estados selecionado/não selecionado. Os 15 casos não selecionados passaram; os 15 selecionados falharam. Exemplos da primeira célula:

| Viewport | Célula | Selecionada: área com mudança ≥3:1 | Referência: perímetro exterior de 2px | Com a correção |
|---|---|---:|---:|---:|
| 1440px | 150,84375×96 | 474px² | 1003,375px² | 1398px² |
| 390px | 46×60 | 192px² | 440px² | 552px² |
| 320px | 36×60 | 172px² | 400px² | 492px² |

A auditoria anterior usava um perímetro interior conservador: no desktop 971,375px² e no móvel 368px². A falha selecionada também fica abaixo desses valores. O teste novo usa o perímetro exterior, mais exigente.

## Alteração

O outline continua com 3px e passa a offset -5px. A faixa de foco fica inteiramente dentro da célula, afastada 2px da borda e sem se sobrepor ao contorno de seleção. A grelha, seleção e alvos não mudam de tamanho.

A hipótese foi medida no site em contextos efémeros com override CSS local: 30 casos passaram. Esse override não altera o deployment. O build local com a alteração e os novos testes de píxeis também passou: 13 testes de browser, 16 testes unitários/base de dados, lint, typecheck e build.

As capturas/JSON brutos ficam no workspace em `audit/deployment-2026-10-26/`, incluindo `focus-state-measurements.json` e `focus-candidate/focus-state-measurements.json`; não são anexos públicos do PR. Não se declara conformidade global nem se substituem testes com leitores de ecrã reais. A versão corrigida necessita de novo deployment e reteste para confirmar a correção publicada.

Fonte normativa: [WCAG 2.2 — Focus Appearance](https://www.w3.org/TR/WCAG22/#focus-appearance), consultada em 26/10/2026; [Understanding Focus Appearance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html).
