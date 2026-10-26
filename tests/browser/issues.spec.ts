import { test, expect, type Page } from "@playwright/test";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const storageKey = "orbi:workspace:v1";
async function ready(page: Page) {
  await page.goto("/app");
  await expect.poll(() => page.evaluate((key) => !!localStorage.getItem(key), storageKey)).toBe(true);
}
async function allTasks(page: Page) {
  await page.getByRole("button", { name: "Todas as tarefas", exact: true }).click();
}
async function stored(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
}
async function noAxeViolations(page: Page) {
  await page.addScriptTag({ path: axePath });
  const results = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (options: unknown) => Promise<{ violations: { id: string; nodes: { target: string[]; failureSummary: string }[] }[] }> } }).axe;
    const result = await axe.run({ runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "wcag2aaa"] } });
    return result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => ({ target: n.target, failure: n.failureSummary })) }));
  });
  expect.soft(results, page.url()).toEqual([]);
}
for (const operation of ["complete", "recurrence", "delete"] as const) {
  test(`issue 7: stale editor preserves draft after ${operation} in another tab`, async ({ page, context }) => {
    await ready(page);
    await allTasks(page);
    if (operation === "recurrence") {
      await page.getByRole("button", { name: /^Rever apontamentos/ }).click();
      await page.getByRole("combobox", { name: "Repetir", exact: true }).selectOption("daily");
      await page.getByRole("button", { name: "Guardar alterações" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    const second = await context.newPage();
    await ready(second);
    await allTasks(second);
    await page.getByRole("button", { name: /^Rever apontamentos/ }).click();
    await page.getByLabel("Notas", { exact: true }).fill("Texto que deve sobreviver ao conflito");
    if (operation === "delete") {
      await second.getByRole("button", { name: "Eliminar Rever apontamentos", exact: true }).click();
      await second.getByRole("button", { name: "Eliminar tarefa", exact: true }).click();
      await expect(second.getByRole("dialog")).toHaveCount(0);
    } else {
      await second.getByRole("checkbox", { name: "Concluir Rever apontamentos", exact: true }).click();
      await expect(second.getByRole("checkbox", { name: "Reabrir Rever apontamentos", exact: true })).toBeChecked();
    }
    const before = await stored(second);
    await page.getByRole("button", { name: "Guardar alterações" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(/alterada|eliminada/);
    await expect(page.getByLabel("Notas", { exact: true })).toHaveValue("Texto que deve sobreviver ao conflito");
    expect(await stored(page)).toEqual(before);
    if (operation === "recurrence") {
      const original = second.locator(".task-row").filter({ has: second.getByRole("button", { name: "Rever apontamentos Hoje", exact: true }) });
      await original.getByRole("checkbox").click();
      await expect(original.getByRole("checkbox")).not.toBeChecked();
      await original.getByRole("checkbox").click();
      await expect(original.getByRole("checkbox")).toBeChecked();
      expect((await stored(second)).tasks).toHaveLength(4);
    }
  });
}
test("issue 7: simultaneous creates retain both writes", async ({ page, context }) => {
  await ready(page);
  const second = await context.newPage();
  await ready(second);
  await Promise.all([page, second].map(async (tab, i) => {
    await tab.getByRole("button", { name: /Nova tarefa/ }).first().click();
    await tab.getByLabel("O que precisa de fazer?").fill(`Criada no separador ${i}`);
    await tab.getByRole("button", { name: "Criar tarefa", exact: true }).click();
    await expect(tab.getByRole("dialog")).toHaveCount(0);
  }));
  const data = await stored(page);
  expect(data.tasks).toHaveLength(5);
  expect(data.tasks.map((t: { title: string }) => t.title)).toEqual(expect.arrayContaining(["Criada no separador 0", "Criada no separador 1"]));
});
for (const width of [1440, 390, 320]) {
  test(`issue 8: reflow, search semantics, hit areas and focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    // Use a valid backup with maximum length and unbroken category/project names.
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!);
      const project = { id: crypto.randomUUID(), name: "P".repeat(60) };
      data.projects.push(project);
      data.categories.push("Planeamento e organização pessoal", "C".repeat(40));
      localStorage.setItem(key, JSON.stringify(data));
    }, storageKey);
    await page.reload();
    await page.getByRole("button", { name: /Nova tarefa/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.addStyleTag({ content: "* {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important} p{margin-bottom:2em!important}" });
    const geometry = await page.getByRole("dialog").evaluate((dialog) => {
      const bounds = dialog.getBoundingClientRect();
      return { width: dialog.clientWidth, scroll: dialog.scrollWidth, outside: Array.from(dialog.querySelectorAll("input,select,textarea,button")).filter((e) => {
        const box = e.getBoundingClientRect();
        return box.left < bounds.left || box.right > bounds.right;
      }).map((e) => e.getAttribute("name") ?? e.textContent) };
    });
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.width + 1);
    expect(geometry.outside).toEqual([]);
    await noAxeViolations(page);
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    if (width <= 740) await page.getByRole("button", { name: "Abrir navegação" }).click();
    await allTasks(page);
    const search = page.getByRole("textbox", { name: "Pesquisar tarefas" });
    await search.fill("zzzz-sem-resultados");
    await expect(page.locator("[data-search-status]")).toContainText("0 tarefas encontradas");
    await expect(search).toBeFocused();
    await search.fill("");
    await expect(page.locator("[data-search-status]")).toContainText("3 tarefas encontradas");
    // Real hit areas, including mobile overrides.
    const targets = await page.locator("button.delete-task, button[aria-label='Abrir navegação']").evaluateAll((elements) => elements.filter((e) => e.getClientRects().length).map((e) => {
      const rect = e.getBoundingClientRect(); return { width: rect.width, height: rect.height };
    }));
    for (const target of targets) { expect(target.width).toBeGreaterThanOrEqual(44); expect(target.height).toBeGreaterThanOrEqual(44); }
    if (width <= 740) await page.getByRole("button", { name: "Abrir navegação" }).click();
    await page.getByRole("button", { name: "Calendário", exact: true }).click();
    await page.getByLabel("Escolher data", { exact: true }).fill("2026-10-26");
    const date = page.locator(".calendar-day[aria-pressed='true']");
    await expect(date).toHaveCount(1);
    await page.keyboard.press("Tab");
    await date.focus();
    const indicator = await date.evaluate((e) => { const style = getComputedStyle(e); return { width: style.outlineWidth, offset: style.outlineOffset, style: style.outlineStyle }; });
    expect(indicator).toEqual({ width: "3px", offset: "-5px", style: "solid" });
    const datePicker = await page.getByLabel("Escolher data", { exact: true }).boundingBox();
    expect(datePicker!.width).toBeGreaterThanOrEqual(44); expect(datePicker!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await noAxeViolations(page);
  });
}
test("issue 8: public text contrast, including the header background and hover", async ({ page }) => {
  await page.goto("/");
  await noAxeViolations(page);
  const enter = page.locator(".header-actions").getByRole("link", { name: "Entrar", exact: true });
  const colors = await enter.evaluate((element) => ({
    text: getComputedStyle(element).color,
    background: getComputedStyle(element.closest("header")!, "::after").backgroundColor,
  }));
  function ratio(foreground: string, background: string) {
    function luminance(color: string) {
      const [r,g,b] = color.match(/\d+/g)!.slice(0,3).map(Number).map((c) => {
        const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126*r + 0.7152*g + 0.0722*b;
    }
    const a = luminance(foreground), b = luminance(background);
    return (Math.max(a,b)+0.05) / (Math.min(a,b)+0.05);
  }
  expect(ratio(colors.text, colors.background)).toBeGreaterThanOrEqual(7);
  await enter.hover();
  await page.waitForTimeout(180);
  const hover = await enter.evaluate((element) => ({ text: getComputedStyle(element).color, background: getComputedStyle(element).backgroundColor }));
  expect(ratio(hover.text, hover.background)).toBeGreaterThanOrEqual(7);
  await noAxeViolations(page);
  await expect(page.getByRole("link", { name: "Perguntas e respostas" })).toHaveCount(2);
  await page.goto("/app");
  await page.getByRole("button", { name: /O meu espaço/ }).click();
  await expect(page.getByText(/notação de objetos JavaScript/)).toBeVisible();
});

test("issue 7: failed local writes preserve storage and the open draft", async ({ page }) => {
  await ready(page);
  const before = await stored(page);
  await page.getByRole("button", { name: /Nova tarefa/ }).first().click();
  await page.getByLabel("O que precisa de fazer?").fill("Guardar mais tarde");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("No space", "QuotaExceededError"); };
  });
  await page.getByRole("button", { name: "Criar tarefa", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("O que precisa de fazer?")).toHaveValue("Guardar mais tarde");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Não foi possível guardar");
  expect(await stored(page)).toEqual(before);
});
test("issue 8: shared text tokens work across public routes and workspace views", async ({ page }) => {
  for (const route of ["/planos", "/planos/pagamento", "/entrar", "/registar", "/recuperar", "/cookies", "/privacyPolicy", "/personalDataPolicy", "/termsAndConditions"]) {
    await page.goto(route);
    await noAxeViolations(page);
  }
  await ready(page);
  await noAxeViolations(page);
  for (const name of ["Todas as tarefas", "Quadro de tarefas", "O seu progresso"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await noAxeViolations(page);
  }
  await page.getByRole("button", { name: /O meu espaço/ }).click();
  await noAxeViolations(page);
});

for (const width of [1440, 390, 320]) {
  test(`calendar focus changes enough pixels on selected dates at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    if (width <= 740) await page.getByRole("button", { name: "Abrir navegação" }).click();
    await page.getByRole("button", { name: "Calendário", exact: true }).click();
    const todayIndex = await page.locator(".calendar-day").evaluateAll((days) => days.findIndex((day) => day.getAttribute("aria-current") === "date"));
    const indices = [...new Set([0, 6, 35, 41, todayIndex].filter((index) => index >= 0))];
    for (const index of indices) for (const selected of [false, true]) {
      const target = page.locator(".calendar-day").nth(index);
      await page.locator(".calendar-day").nth(selected ? index : index === 0 ? 1 : 0).click();
      await page.mouse.move(0, 0);
      await page.keyboard.press("Tab");
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
      await target.scrollIntoViewIfNeeded();
      const rect = (await target.boundingBox())!;
      const before = await target.screenshot({ scale: "css" });
      await target.evaluate((element) => element.focus({ preventScroll: true }));
      await expect(target).toBeFocused();
      expect(await target.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
      const after = await target.screenshot({ scale: "css" });
      const changed = await page.evaluate(async ({ before, after }) => {
        async function pixels(base64: string) {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        }
        const a = await pixels(before), b = await pixels(after);
        function luminance(data: Uint8ClampedArray, index: number) {
          const c = [data[index], data[index + 1], data[index + 2]].map((value) => {
            const x = value / 255;
            return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        }
        let count = 0;
        for (let index = 0; index < a.length; index += 4) {
          const x = luminance(a, index), y = luminance(b, index);
          if ((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= 3) count++;
        }
        return count;
      }, { before: before.toString("base64"), after: after.toString("base64") });
      // Use an outer 2px perimeter, stricter than the original audit's inner one.
      expect(changed, `date ${index}, selected=${selected}`).toBeGreaterThanOrEqual(4 * (rect.width + rect.height) + 16);
    }
  });
}
