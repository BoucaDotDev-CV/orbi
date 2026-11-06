"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { attachmentLimit, teamPriority, teamSession, teamStatus } from "@/lib/team";
import { isoDate } from "@/lib/tasks";

const root = "/app/partilhados";
const uuid = z.uuid();
const role = z.enum(["editor", "viewer"]);
const title = z.string().trim().min(1).max(160);
const revision = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().max(2147483647));
const operations = z.enum([
  "create_project", "invite", "accept", "revoke_invite", "change_role", "remove_member", "leave",
  "transfer", "create_task", "update_task", "move", "comment", "attach",
  "add_dependency", "remove_dependency", "create_rule", "pause_rule", "resume_rule", "remove_rule",
]);
const ruleOperations = new Set(["create_rule", "pause_rule", "resume_rule", "remove_rule"]);

async function execute(form: FormData) {
  const header = z.object({
    operation: operations, target: uuid, actor: uuid, project: uuid.nullable(), task: uuid.nullable(),
  }).safeParse({
    operation: form.get("operation"), target: form.get("target"), actor: form.get("actor"),
    project: form.get("project"), task: form.get("task"),
  });
  if (!header.success) return { destination: root, error: "invalido" } as const;

  const { operation, target, actor, project, task } = header.data;
  const destination = project ? `${root}/${project}${task && operation !== "move" ? `/${task}` : ""}` : root;
  const invalid = { destination, error: "invalido" } as const;
  const session = await teamSession();
  if (!session) redirect("/entrar");
  if (actor !== session.actor) return { destination: root, error: "acesso" } as const;

  const fields: Record<string, string | number | null> = {};
  try {
    if (operation === "create_project") fields.name = z.string().trim().min(1).max(80).parse(form.get("name"));
    if (operation === "invite" || operation === "transfer" || operation === "revoke_invite" ||
      operation === "create_task" || operation === "comment" || operation === "attach") fields.id = uuid.parse(form.get("request"));
    if (operation === "invite") fields.email = z.email().max(254).parse(String(form.get("email") ?? "").trim());
    if (operation === "invite" || operation === "change_role") fields.role = role.parse(form.get("role"));
    if (operation === "transfer" || operation === "remove_member" || operation === "change_role") {
      fields.member = uuid.parse(form.get("member"));
    }
    if (operation === "create_task" || operation === "update_task" || operation === "comment") {
      fields.member = uuid.nullable().parse(form.get("member") || null);
    }
    if (operation === "create_task" || operation === "update_task") fields.title = title.parse(form.get("title"));
    if (operation === "update_task" || operation === "move") {
      fields.revision = revision.parse(form.get("revision"));
      fields.status = teamStatus.parse(form.get("status"));
    }
    if (operation === "add_dependency" || operation === "remove_dependency") {
      fields.revision = revision.parse(form.get("revision"));
      fields.related = uuid.parse(form.get("related"));
    }
    if (ruleOperations.has(operation)) {
      fields.revision = revision.parse(form.get("revision"));
      fields.id = uuid.parse(form.get("request"));
    }
    if (operation === "create_rule") {
      fields.source = uuid.parse(form.get("source"));
      fields.related = uuid.parse(form.get("related"));
      if (fields.source === fields.related) return { destination, error: "mesma_tarefa" } as const;
    }
    if (operation === "update_task") {
      fields.notes = z.string().trim().max(3000).parse(form.get("notes"));
      fields.priority = teamPriority.parse(form.get("priority"));
      fields.due_date = isoDate.nullable().parse(form.get("due_date") || null);
    }
    if (operation === "comment") fields.body = z.string().trim().min(1).max(2000).parse(form.get("body"));
    if (operation === "attach") {
      const file = form.get("attachment");
      if (!(file instanceof File) || !file.size || file.size > attachmentLimit) return { destination, error: "ficheiro" } as const;
      fields.filename = z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001f\u007f/\\]+$/).parse(file.name);
      fields.data = Buffer.from(await file.arrayBuffer()).toString("base64");
    }
  } catch {
    return invalid;
  }

  const { data, error } = await session.client.rpc("orbi_team_write", {
    operation: operation === "move" ? "update_task" : operation, target, fields,
  }).abortSignal(AbortSignal.timeout(6500));
  if (error) {
    const errors: Record<string, string> = {
      "42501": "acesso", "23505": "existente", "54000": "limite", "40001": "conflito",
      "22023": "invalido", "22P02": "invalido", "23502": "invalido", "23514": "invalido",
      "P0410": "ciclo", "P0411": "dependencias", "P0412": "dependentes", "P0413": "regra_existente",
      "P0414": "regras_alteradas",
    };
    return { destination, error: errors[error.code] ?? "indisponivel" };
  }
  const result = uuid.safeParse(data);
  if (!result.success) return { destination, error: "indisponivel" } as const;
  if (operation === "create_project" || operation === "accept") return { destination: `${root}/${result.data}` };
  if (operation === "create_task" && project) return { destination: `${root}/${project}/${result.data}` };
  if (operation === "leave") return { destination: root };
  return { destination };
}

export async function teamAction(form: FormData) {
  const result = await execute(form);
  const params = new URLSearchParams({ estado: result.error ?? "ok" });
  const page = form.get("pagina");
  if (form.get("operation") === "move" && typeof page === "string" && /^\d{1,2}$/.test(page)) {
    params.set("pagina", page);
  }
  redirect(`${result.destination}?${params}`);
}

export async function teamFormAction(_previous: string, form: FormData) {
  const result = await execute(form);
  if (result.error) return result.error;
  redirect(`${result.destination}?estado=ok`);
}
