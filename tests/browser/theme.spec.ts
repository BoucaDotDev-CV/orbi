import { test, expect, type Page } from "@playwright/test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const themeKey = "orbi:theme";
const workspaceKey = "orbi:workspace:v1";
const toggle = (page: Page) => page.getByRole("button", { name: /^Tema (claro|escuro)$/ });

async function expectTheme(page: Page, theme: "light" | "dark") {
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", String(theme === "dark"));
  await expect(toggle(page)).toHaveText(theme === "dark" ? "Tema escuro" : "Tema claro");
  await expect(toggle(page)).toHaveAccessibleName(theme === "dark" ? "Tema escuro" : "Tema claro");
  expect(await page.locator("html").evaluate((element) => getComputedStyle(element).colorScheme)).toBe(theme);
}

async function noContrastOrAccessibilityViolations(page: Page) {
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (options: unknown) => Promise<{ violations: { id: string; nodes: { target: string[]; failureSummary: string }[] }[] }> } }).axe;
    const result = await axe.run({ runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "wcag2aaa"] } });
    return result.violations.map((item) => ({ id: item.id, nodes: item.nodes.map((node) => ({ target: node.target, failure: node.failureSummary })) }));
  });
  expect(violations, page.url()).toEqual([]);
}

test("theme persists through navigation and reload, synchronizes tabs and preserves tasks", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/app");
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), workspaceKey)).not.toBeNull();
  const workspace = await page.evaluate((key) => localStorage.getItem(key), workspaceKey);
  const second = await context.newPage();
  await second.goto("/");
  await expectTheme(page, "light");
  await toggle(page).click();
  await expectTheme(page, "dark");
  await expectTheme(second, "dark");
  expect(await page.evaluate((key) => localStorage.getItem(key), themeKey)).toBe("dark");
  expect(await page.evaluate((key) => localStorage.getItem(key), workspaceKey)).toBe(workspace);
  await page.reload();
  await expectTheme(page, "dark");
  await page.getByRole("button", { name: /O meu espaço/ }).click();
  await page.getByRole("link", { name: /Explorar planos/ }).click();
  await expectTheme(page, "dark");
  await toggle(page).focus();
  await page.keyboard.press("Space");
  await expectTheme(page, "light");
  await expectTheme(second, "light");
  await page.reload();
  await expectTheme(page, "light");
  expect(errors).toEqual([]);
});

test("system preference is followed until an explicit choice is saved", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expectTheme(page, "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "light");
  await toggle(page).click();
  await expectTheme(page, "dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "dark");
  await page.reload();
  await expectTheme(page, "dark");
});

test("saved dark theme is applied before hydration even when framework scripts are blocked", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "dark"), themeKey);
  await page.route("**/_next/**/*.js*", (route) => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.locator("body").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(21, 17, 30)");
  expect(await page.locator(".landing-preview").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(33, 27, 45)");
});

test("invalid or unavailable storage falls back to the system and keeps the toggle usable", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript((key) => {
    localStorage.setItem(key, "invalid");
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name: string) {
      if (name === key) throw new DOMException("Blocked", "SecurityError");
      return original.call(this, name);
    };
    Storage.prototype.setItem = () => { throw new DOMException("Blocked", "SecurityError"); };
  }, themeKey);
  await page.goto("/");
  await expectTheme(page, "dark");
  await toggle(page).click();
  await expectTheme(page, "light");
  await toggle(page).click();
  await expectTheme(page, "dark");
});

for (const width of [1440, 768, 390, 320]) {
  test(`dark theme covers public pages and workspace at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: "dark" });
    for (const route of ["/", "/planos", "/planos/pagamento", "/entrar", "/cookies"]) {
      await page.goto(route);
      await expectTheme(page, "dark");
      await expect(toggle(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
      const bounds = (await toggle(page).boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      await noContrastOrAccessibilityViolations(page);
    }
    await page.goto("/app");
    await expectTheme(page, "dark");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await noContrastOrAccessibilityViolations(page);
    for (const view of ["Quadro de tarefas", "Calendário", "O seu progresso"]) {
      if (width <= 740) await page.getByRole("button", { name: "Abrir navegação" }).click();
      await page.getByRole("button", { name: view, exact: true }).click();
      await noContrastOrAccessibilityViolations(page);
      if (view === "Quadro de tarefas" && (width === 1440 || width === 390))
        await page.screenshot({ path: info.outputPath(`dark-board-${width}.png`), fullPage: true });
    }
    await page.getByRole("button", { name: /Nova tarefa/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await page.getByRole("dialog").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(33, 27, 45)");
    await noContrastOrAccessibilityViolations(page);
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await toggle(page).click();
    await expectTheme(page, "light");
    await noContrastOrAccessibilityViolations(page);
  });
}
