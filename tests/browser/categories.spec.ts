import { test, expect, type Page } from "@playwright/test";
import { createRequire } from "node:module";

const storageKey = "orbi:workspace:v1";
const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");

async function navigate(page: Page, name: string | RegExp) {
  if ((page.viewportSize()?.width ?? 1440) <= 740)
    await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name, exact: typeof name === "string" }).click();
}
async function ready(page: Page) {
  await page.addInitScript((key) => {
    if (localStorage.getItem(key)) return;
    const task = {
      id: "38c632b8-fb2a-4dde-b48d-543c36ff89fe", revision: 0, title: "Tarefa ativa",
      notes: "Preservar notas", category: "Pessoal", priority: "medium", status: "todo",
      due_date: null, project_id: null, recurrence: "none", checklist: [],
      created_at: "2026-10-26T08:00:00Z", completed_at: null, recurrence_spawned: false,
    };
    localStorage.setItem(key, JSON.stringify({
      version: 1, categories: ["Férias", "Saúde", "C".repeat(40)], projects: [],
      tasks: [task, { ...task, id: "ca8e02a2-a041-44a6-9054-08ef86ee453a", title: "Consulta concluída", category: "Saúde", status: "done", completed_at: "2026-10-26T09:00:00Z" }],
    }));
  }, storageKey);
  await page.goto("/app");
  await navigate(page, /O meu espaço/);
  await expect(page.getByRole("heading", { name: "Categorias personalizadas", exact: true })).toBeVisible();
}
async function stored(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
}

test("delete an unused category with confirmation, persist it and remove it from the task editor", async ({ page }) => {
  await ready(page);
  const before = await stored(page);
  await page.getByRole("button", { name: "Eliminar categoria Férias", exact: true }).click();
  await page.getByRole("button", { name: "Manter categoria", exact: true }).click();
  expect(await stored(page)).toEqual(before);
  await page.getByRole("button", { name: "Eliminar categoria Férias", exact: true }).click();
  await page.getByRole("button", { name: "Eliminar categoria", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Criar categoria", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Eliminar categoria Férias", exact: true })).toHaveCount(0);
  const after = await stored(page);
  expect(after.categories).toEqual(before.categories.filter((name: string) => name !== "Férias"));
  expect(after.tasks).toEqual(before.tasks);
  expect(after.projects).toEqual(before.projects);
  await page.reload();
  await navigate(page, /O meu espaço/);
  await expect(page.getByRole("button", { name: "Eliminar categoria Férias", exact: true })).toHaveCount(0);
  await navigate(page, "Todas as tarefas");
  await page.getByRole("button", { name: /Nova tarefa/ }).first().click();
  const options = await page.getByRole("combobox", { name: "Categoria", exact: true }).locator("option").allTextContents();
  expect(options).not.toContain("Férias");
  expect(options).toContain("Pessoal");
});

test("completed tasks prevent deletion; reassignment enables it; built-in categories stay fixed", async ({ page }) => {
  await ready(page);
  const remove = page.getByRole("button", { name: "Eliminar categoria Saúde", exact: true });
  await expect(remove).toBeDisabled();
  await expect(remove).toHaveAccessibleDescription("1 tarefa associada · Não pode ser eliminada");
  for (const name of ["Trabalho", "Estudos", "Pessoal"])
    await expect(page.getByRole("button", { name: `Eliminar categoria ${name}`, exact: true })).toHaveCount(0);
  await navigate(page, "Todas as tarefas");
  await page.getByRole("button", { name: /^Consulta concluída/ }).click();
  await page.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("Pessoal");
  await page.getByRole("button", { name: "Guardar alterações", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await navigate(page, /O meu espaço/);
  await expect(remove).toBeEnabled();
  await remove.click();
  await page.getByRole("button", { name: "Eliminar categoria", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await stored(page)).tasks.find((task: { title: string }) => task.title === "Consulta concluída")).toMatchObject({ category: "Pessoal", status: "done" });
});

test("an assignment in another tab disables an already open deletion confirmation", async ({ page, context }) => {
  await ready(page);
  await page.getByRole("button", { name: "Eliminar categoria Férias", exact: true }).click();
  const second = await context.newPage();
  await second.goto("/app");
  await navigate(second, "Todas as tarefas");
  await second.getByRole("button", { name: /^Tarefa ativa/ }).click();
  await second.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("Férias");
  await second.getByRole("button", { name: "Guardar alterações", exact: true }).click();
  await expect(second.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Eliminar categoria", exact: true })).toBeDisabled();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("tarefas associadas");
  expect((await stored(page)).categories).toContain("Férias");
});

test("the write checks current storage even before the interface receives an update", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: "Eliminar categoria Férias", exact: true }).click();
  await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!);
    data.tasks[0].category = "Férias";
    localStorage.setItem(key, JSON.stringify(data));
  }, storageKey);
  const before = await stored(page);
  await page.getByRole("button", { name: "Eliminar categoria", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("tarefas associadas");
  expect(await stored(page)).toEqual(before);
});

test("failed storage preserves the category and keeps confirmation open", async ({ page }) => {
  await ready(page);
  const before = await stored(page);
  await page.getByRole("button", { name: "Eliminar categoria Férias", exact: true }).click();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); }; });
  await page.getByRole("button", { name: "Eliminar categoria", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Não foi possível guardar");
  expect(await stored(page)).toEqual(before);
});

for (const width of [1440, 390, 320]) test(`category controls reflow and remain accessible at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const button = page.getByRole("button", { name: "Eliminar categoria Férias", exact: true });
  const box = (await button.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect(page.getByRole("button", { name: "Manter categoria", exact: true })).toBeFocused();
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (options: unknown) => Promise<{ violations: { id: string }[] }> } }).axe;
    const results = await axe.run({ runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return results.violations.map((item) => item.id);
  });
  expect(violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button).toBeFocused();
});
