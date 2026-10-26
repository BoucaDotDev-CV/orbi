import { z } from "zod";
export const statusLabels = {
  todo: "Por fazer",
  doing: "Em curso",
  done: "Concluídas",
} as const;
export const priorityLabels = {
  high: "Alta",
  medium: "Média",
  low: "Baixa",
} as const;
export const defaultCategories = ["Trabalho", "Estudos", "Pessoal"];
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T12:00:00Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Data inválida");
export const taskInput = z.object({
  title: z.string().trim().min(1, "Dê um nome à tarefa.").max(160),
  notes: z.string().trim().max(3000).default(""),
  category: z.string().trim().min(1).max(40),
  priority: z.enum(["high", "medium", "low"]),
  status: z.enum(["todo", "doing", "done"]),
  due_date: isoDate.nullable(),
  project_id: z.uuid().nullable(),
  recurrence: z.enum(["none", "daily", "weekly"]),
  checklist: z
    .array(
      z.object({
        id: z.uuid(),
        title: z.string().trim().min(1).max(160),
        done: z.boolean(),
      }),
    )
    .max(30)
    .refine(
      (items) => new Set(items.map((item) => item.id)).size === items.length,
      "Os passos têm de ter identificadores únicos.",
    )
    .default([]),
});
export const taskSchema = taskInput.extend({
  id: z.uuid(),
  revision: z.number().int().nonnegative().default(0),
  created_at: z.iso.datetime({ offset: true }),
  completed_at: z.iso.datetime({ offset: true }).nullable(),
  recurrence_spawned: z.boolean().default(false),
});
export type TaskInput = z.infer<typeof taskInput>;
// Editing details must never write completion or recurrence bookkeeping.
export const taskDetails = taskInput.omit({ status: true }).extend({
  notes: taskInput.shape.notes.removeDefault(),
  checklist: taskInput.shape.checklist.removeDefault(),
});
export const taskPatch = taskDetails.partial().strict();
export type TaskDetails = z.infer<typeof taskDetails>;
export function changedDetails(input: TaskDetails, original: Task) {
  return Object.fromEntries(
    Object.entries(input).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key as keyof Task]),
    ),
  );
}
export function editTask(tasks: Task[], input: TaskDetails, original: Task) {
  const current = tasks.find((task) => task.id === original.id);
  if (!current) throw Error("A tarefa foi eliminada. O seu texto foi preservado; copie-o antes de fechar.");
  if (current.revision !== original.revision)
    throw Error("A tarefa foi alterada noutro separador. O seu texto foi preservado; copie-o e reabra a tarefa atualizada.");
  const patch = changedDetails(input, original);
  return tasks.map((task) => task.id === original.id
    ? { ...task, ...patch, revision: task.revision + 1 }
    : task);
}
export type Task = z.infer<typeof taskSchema>;
export type Project = { id: string; name: string };
export const backupSchema = z
  .object({
    version: z.literal(1),
    tasks: z.array(taskSchema).max(500),
    projects: z
      .array(z.object({ id: z.uuid(), name: z.string().trim().min(1).max(60) }))
      .max(50),
    categories: z.array(z.string().trim().min(1).max(40)).max(40),
  })
  .superRefine((backup, context) => {
    for (const key of ["tasks", "projects"] as const) {
      const ids = new Set<string>();
      backup[key].forEach((item, index) => {
        if (ids.has(item.id)) {
          context.addIssue({
            code: "custom",
            path: [key, index, "id"],
            message: "A cópia contém identificadores repetidos.",
          });
        }
        ids.add(item.id);
      });
    }
  });
export type Backup = z.infer<typeof backupSchema>;
export function deleteCategoryFromBackup(backup: Backup, name: string): Backup {
  if (defaultCategories.includes(name))
    throw Error("As categorias base não podem ser eliminadas.");
  if (backup.tasks.some((task) => task.category === name))
    throw Error("Esta categoria tem tarefas associadas. Mude a categoria dessas tarefas ou elimine-as antes de continuar.");
  if (!backup.categories.includes(name))
    throw Error("A categoria já não está disponível.");
  return { ...backup, categories: backup.categories.filter((category) => category !== name) };
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function nextDue(date: string, recurrence: Task["recurrence"]) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (recurrence === "weekly" ? 7 : 1));
  return d.toISOString().slice(0, 10);
}
export function completeTask(
  tasks: Task[],
  id: string,
  now = new Date(),
): Task[] {
  const task = tasks.find((t) => t.id === id);
  if (!task || task.status === "done") return tasks;
  const result = tasks.map((t) =>
    t.id === id
      ? {
          ...t,
          revision: t.revision + 1,
          status: "done" as const,
          completed_at: now.toISOString(),
          recurrence_spawned: t.recurrence_spawned || t.recurrence !== "none",
        }
      : t,
  );
  if (task.recurrence !== "none" && !task.recurrence_spawned)
    result.push({
      ...task,
      id: crypto.randomUUID(),
      revision: 0,
      status: "todo",
      completed_at: null,
      recurrence_spawned: false,
      created_at: now.toISOString(),
      due_date: nextDue(task.due_date ?? localDate(now), task.recurrence),
      checklist: task.checklist.map((item) => ({ ...item, done: false })),
    });
  return result;
}
export function sampleTasks(today: string): Task[] {
  const base = {
    notes: "",
    revision: 0,
    project_id: null,
    recurrence: "none" as const,
    recurrence_spawned: false,
    checklist: [],
    created_at: `${today}T09:00:00.000Z`,
    completed_at: null,
  };
  return [
    {
      ...base,
      id: crypto.randomUUID(),
      title: "Preparar apresentação",
      category: "Trabalho",
      priority: "high",
      status: "doing",
      due_date: today,
      notes: "Reunir as ideias principais e preparar os slides.",
    },
    {
      ...base,
      id: crypto.randomUUID(),
      title: "Rever apontamentos",
      category: "Estudos",
      priority: "medium",
      status: "todo",
      due_date: today,
    },
    {
      ...base,
      id: crypto.randomUUID(),
      title: "Planear a semana",
      category: "Pessoal",
      priority: "low",
      status: "done",
      due_date: today,
      completed_at: `${today}T09:30:00.000Z`,
    },
  ];
}
