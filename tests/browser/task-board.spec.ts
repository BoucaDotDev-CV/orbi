import { test, expect, type Page, type Locator } from "@playwright/test";

const storageKey = "orbi:workspace:v1";

async function openBoard(page: Page) {
  await page.addInitScript((key) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      version: 1, projects: [], categories: [],
      tasks: [{
        id: "fe72aa33-ddd8-42ab-a125-60c237eef005", revision: 0,
        title: "Preparar proposta", notes: "Notas preservadas", category: "Trabalho",
        priority: "high", status: "todo", due_date: "2026-10-26", project_id: null,
        recurrence: "daily", checklist: [], created_at: "2026-10-26T08:00:00Z",
        completed_at: null, recurrence_spawned: false,
      }],
    }));
  }, storageKey);
  await page.goto("/app");
  if ((page.viewportSize()?.width ?? 1440) <= 740)
    await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Quadro de tarefas", exact: true }).click();
  await expect(page.locator(".kanban-card")).toHaveCount(1);
}

function column(page: Page, status: string) {
  return page.locator(`[data-kanban-status="${status}"]`);
}

async function drag(page: Page, source: Locator, destination: Locator, cancel = false) {
  const start = (await source.boundingBox())!;
  const end = (await destination.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + 55, { steps: 12 });
  await expect(destination).toHaveClass(/is-drop-target/);
  if (cancel) await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".kanban-drag-preview")).toHaveCount(0);
}

async function stored(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
}

test("drag between phases persists, completes recurrence once and reopens", async ({ page }) => {
  await openBoard(page);
  await drag(page, page.getByRole("button", { name: "Mover Preparar proposta", exact: true }), column(page, "doing"));
  await expect(column(page, "doing").locator(".kanban-card")).toHaveCount(1);
  expect((await stored(page)).tasks[0]).toMatchObject({ status: "doing", revision: 1, notes: "Notas preservadas" });
  await drag(page, column(page, "doing").locator(".task-title"), column(page, "done"));
  await expect(column(page, "done").locator(".kanban-card")).toHaveCount(1);
  await expect(column(page, "todo").locator(".kanban-card")).toHaveCount(1);
  const completed = (await stored(page)).tasks.find((task: { status: string }) => task.status === "done");
  expect(completed.completed_at).toBeTruthy();
  expect(completed.recurrence_spawned).toBe(true);
  await page.reload();
  await page.getByRole("button", { name: "Quadro de tarefas", exact: true }).click();
  await expect(column(page, "done").locator(".kanban-card")).toHaveCount(1);
  await drag(page, column(page, "done").locator(".kanban-drag-handle"), column(page, "doing"));
  await expect(column(page, "doing").locator(".kanban-card")).toHaveCount(1);
  await drag(page, column(page, "doing").locator(".kanban-drag-handle"), column(page, "done"));
  await expect(column(page, "done").locator(".kanban-card")).toHaveCount(1);
  expect((await stored(page)).tasks).toHaveLength(2);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("same phase, Escape and drop outside the board keep data unchanged", async ({ page }) => {
  await openBoard(page);
  const before = await stored(page);
  const handle = page.getByRole("button", { name: "Mover Preparar proposta", exact: true });
  await drag(page, handle, column(page, "todo"));
  expect(await stored(page)).toEqual(before);
  await drag(page, handle, column(page, "doing"), true);
  expect(await stored(page)).toEqual(before);
  const start = (await handle.boundingBox())!;
  await page.mouse.move(start.x + 20, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 10 });
  await page.mouse.up();
  expect(await stored(page)).toEqual(before);
  await page.getByRole("button", { name: /^Preparar proposta / }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("failed persistence leaves the card in its original phase", async ({ page }) => {
  await openBoard(page);
  const before = await stored(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("No space", "QuotaExceededError"); };
  });
  await drag(page, page.getByRole("button", { name: "Mover Preparar proposta", exact: true }), column(page, "doing"));
  await expect(page.locator(".error-message[role='alert']")).toContainText("Não foi possível guardar");
  await expect(column(page, "todo").locator(".kanban-card")).toHaveCount(1);
  expect(await stored(page)).toEqual(before);
});

test("keyboard users can reach the state selector from the move handle", async ({ page }) => {
  await openBoard(page);
  const handle = page.getByRole("button", { name: "Mover Preparar proposta", exact: true });
  await handle.focus();
  await page.keyboard.press("Enter");
  const status = page.getByRole("combobox", { name: "Estado de Preparar proposta", exact: true });
  await expect(status).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(column(page, "doing").locator(".kanban-card")).toHaveCount(1);
});

test.describe("touch board", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("touch handle moves a card to an empty phase without opening the editor", async ({ page, context }) => {
    await openBoard(page);
    const handle = page.getByRole("button", { name: "Mover Preparar proposta", exact: true });
    await handle.scrollIntoViewIfNeeded();
    const start = (await handle.boundingBox())!;
    const end = (await column(page, "doing").boundingBox())!;
    const session = await context.newCDPSession(page);
    const x = start.x + start.width / 2, y = start.y + start.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 10; step++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{
        x: x + (end.x + end.width / 2 - x) * step / 10,
        y: y + (Math.min(end.y + 55, 740) - y) * step / 10,
      }] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(column(page, "doing").locator(".kanban-card")).toHaveCount(1);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
