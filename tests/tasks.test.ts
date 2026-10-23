import test from "node:test";
import assert from "node:assert/strict";
import {
  backupSchema,
  completeTask,
  isoDate,
  nextDue,
  sampleTasks,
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
