import test from "node:test";
import assert from "node:assert/strict";
import {
  backupSchema,
  completeTask,
  deleteCategoryFromBackup,
  editTask,
  changedDetails,
  taskDetails,
  taskPatch,
  isoDate,
  nextDue,
  sampleTasks,
  taskInput,
} from "../src/lib/tasks.ts";
test("rejects impossible calendar dates and oversized backups", () => {
  assert.equal(isoDate.safeParse("2026-02-30").success, false);
  assert.equal(isoDate.safeParse("2028-02-29").success, true);
  assert.equal(
    backupSchema.safeParse({
      version: 1,
      tasks: Array(501).fill(sampleTasks("2026-10-23")[0]),
      projects: [],
      categories: [],
    }).success,
    false,
  );
});
test("recurrence crosses month and year boundaries", () => {
  assert.equal(nextDue("2026-12-31", "daily"), "2027-01-01");
  assert.equal(nextDue("2026-12-28", "weekly"), "2027-01-04");
});
test("completion is idempotent and reopening does not generate duplicate occurrences", () => {
  const task = {
    ...sampleTasks("2026-10-23")[0],
    recurrence: "weekly" as const,
  };
  const once = completeTask([task], task.id, new Date("2026-10-23T12:00:00Z"));
  assert.equal(once.length, 2);
  assert.equal(once[1].due_date, "2026-10-30");
  assert.equal(completeTask(once, task.id).length, 2);
  const reopened = once.map((t) =>
    t.id === task.id
      ? { ...t, status: "todo" as const, completed_at: null }
      : t,
  );
  assert.equal(completeTask(reopened, task.id).length, 2);
});
test("accepts Postgres timezone timestamps in exported data", () => {
  const task = {
    ...sampleTasks("2026-10-23")[0],
    created_at: "2026-10-23T12:00:00+00:00",
  };
  assert.equal(
    backupSchema.safeParse({
      version: 1,
      tasks: [task],
      projects: [],
      categories: [],
    }).success,
    true,
  );
});

test("backup rejects duplicate identifiers within each entity type", () => {
  const task = sampleTasks("2026-10-24")[0];
  const project = { id: task.id, name: "QA" };
  const backup = { version: 1, tasks: [task], projects: [project], categories: [] };
  assert.equal(backupSchema.safeParse(backup).success, true);
  assert.equal(backupSchema.safeParse({ ...backup, tasks: [task, task] }).success, false);
  assert.equal(backupSchema.safeParse({ ...backup, projects: [project, project] }).success, false);
});

test("checklist identities cannot be duplicated inside one task", () => {
  const task = sampleTasks("2026-10-24")[0];
  const item = { id: task.id, title: "Passo", done: false };
  assert.equal(taskInput.safeParse({ ...task, checklist: [item] }).success, true);
  assert.equal(taskInput.safeParse({ ...task, checklist: [item, item] }).success, false);
});

test("stale edits cannot reopen tasks, reset recurrence, or silently save deleted tasks", () => {
  const original = { ...sampleTasks("2026-10-26")[0], recurrence: "daily" as const };
  const input = { ...taskDetails.parse(original), notes: "Texto a preservar" };
  const completed = completeTask([original], original.id);
  assert.throws(() => editTask(completed, input, original), /alterada.*preservado/);
  assert.equal(completed[0].status, "done");
  assert.equal(completed[0].recurrence_spawned, true);
  assert.equal(completeTask(completed, original.id).length, 2);
  assert.throws(() => editTask([], input, original), /eliminada.*preservado/);
  const fresh = editTask(completed, input, completed[0]);
  assert.equal(fresh[0].status, "done");
  assert.equal(fresh[0].completed_at, completed[0].completed_at);
  assert.equal(fresh[0].recurrence_spawned, true);
  assert.equal(fresh[0].revision, completed[0].revision + 1);
  assert.deepEqual(changedDetails(input, original), { notes: "Texto a preservar" });
  assert.deepEqual(taskPatch.parse({ title: "Novo nome" }), { title: "Novo nome" });
  assert.equal(taskPatch.safeParse({ status: "todo" }).success, false);
  assert.equal(taskPatch.safeParse({ recurrence_spawned: false }).success, false);
});
test("new sample workspaces have unique task IDs and old backups default revision to zero", () => {
  const a = sampleTasks("2026-10-26");
  const b = sampleTasks("2026-10-26");
  assert.equal(new Set([...a, ...b].map((t) => t.id)).size, 6);
  const legacy = { ...a[0] } as Partial<typeof a[0]>;
  delete legacy.revision;
  const parsed = backupSchema.parse({ version: 1, tasks: [legacy], projects: [], categories: [] });
  assert.equal(parsed.tasks[0].revision, 0);
});

test("category deletion only removes unused custom categories and preserves workspace data", () => {
  const tasks = sampleTasks("2026-10-26");
  const backup = { version: 1 as const, tasks, projects: [], categories: ["Saúde", "Lazer"] };
  const deleted = deleteCategoryFromBackup(backup, "Saúde");
  assert.deepEqual(deleted.categories, ["Lazer"]);
  assert.equal(deleted.tasks, backup.tasks);
  assert.equal(deleted.projects, backup.projects);
  assert.deepEqual(backup.categories, ["Saúde", "Lazer"]);
  assert.throws(() => deleteCategoryFromBackup(backup, "Pessoal"), /categorias base/);
  assert.throws(() => deleteCategoryFromBackup(backup, "Ausente"), /não está disponível/);
  for (const status of ["todo", "doing", "done"] as const) {
    const used = { ...backup, tasks: [{ ...tasks[0], category: "Saúde", status }] };
    assert.throws(() => deleteCategoryFromBackup(used, "Saúde"), /tarefas associadas/);
    assert.deepEqual(used.categories, ["Saúde", "Lazer"]);
  }
});
