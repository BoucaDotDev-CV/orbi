import "server-only";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "./supabase/server";
import { isoDate } from "./tasks";

export const attachmentLimit = 512 * 1024;
export const teamRoleNames = { owner: "Dono", editor: "Editor", viewer: "Leitor", transfer: "Transferência" } as const;
export const teamStatus = z.enum(["todo", "doing", "done"]);
export const teamPriority = z.enum(["high", "medium", "low"]);
const role = z.enum(["owner", "editor", "viewer"]);
const date = z.iso.datetime({ offset: true });
const projectSchema = z.object({ id: z.uuid(), name: z.string(), role, owner_ultra: z.boolean() });
export const teamIndexSchema = z.object({
  can_create: z.boolean(),
  projects: projectSchema.array(),
  invites: z.object({
    id: z.uuid(), role: z.enum(["editor", "viewer", "transfer"]), expires_at: date,
    project_name: z.string(), can_accept: z.boolean(),
  }).array(),
  mentions: z.object({
    task_id: z.uuid(), project_id: z.uuid(), title: z.string(), project_name: z.string(), created_at: date,
  }).array(),
});
const memberSchema = z.object({
  id: z.uuid(), name: z.string(), role, ultra: z.boolean(),
  assigned: z.number().int().nonnegative(), done: z.number().int().nonnegative(),
});
export type TeamMember = z.infer<typeof memberSchema>;
const taskPreview = z.object({
  id: z.uuid(), title: z.string(), status: teamStatus, priority: teamPriority,
  due_date: isoDate.nullable(), assignee_id: z.uuid().nullable(), revision: z.number().int().nonnegative(),
});
const projectDetail = projectSchema.extend({ can_edit: z.boolean(), members: memberSchema.array() });
const taskReference = taskPreview.pick({ id: true, title: true, status: true });
const automationTasks = z.object({ source_id: z.uuid(), target_id: z.uuid() });
export const teamProjectSchema = projectDetail.extend({
  tasks: taskPreview.array(),
  blocked_tasks: z.uuid().array(),
  automation_revision: z.number().int().nonnegative(),
  rules: automationTasks.extend({ id: z.uuid(), enabled: z.boolean() }).array(),
  runs: automationTasks.extend({
    id: z.string(), outcome: z.enum(["started", "blocked", "unchanged"]), occurred_at: date,
  }).array(),
  invites: z.object({
    id: z.uuid(), email: z.string(), role: z.enum(["editor", "viewer", "transfer"]), expires_at: date,
  }).array(),
}).nullable();
export type TeamProject = NonNullable<z.infer<typeof teamProjectSchema>>;
export const teamTaskSchema = projectDetail.extend({
  task: taskPreview.extend({ notes: z.string() }),
  dependencies: taskReference.array(),
  candidates: taskReference.array(),
  comments: z.object({
    id: z.uuid(), author: z.string(), body: z.string(), created_at: date, mention: z.string().nullable(),
  }).array(),
  attachments: z.object({ id: z.uuid(), filename: z.string(), size_bytes: z.number().int().positive() }).array(),
}).nullable();

export async function teamSession() {
  const client = await createClient();
  if (!client) return null;
  const { data: { user }, error } = await client.auth.getUser();
  return !error && user ? { client, actor: user.id } : null;
}

export async function readTeam<T>(schema: z.ZodType<T>, project?: string, task?: string) {
  const session = await teamSession();
  if (!session) redirect("/entrar");
  const { data, error } = await session.client.rpc("orbi_team_read", { project, task })
    .abortSignal(AbortSignal.timeout(4500));
  if (error?.code === "42501") notFound();
  const parsed = schema.safeParse(data);
  if (error || !parsed.success) throw Error("Não foi possível carregar os projetos partilhados.");
  if (parsed.data === null) notFound();
  return { actor: session.actor, data: parsed.data };
}
