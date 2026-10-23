"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { backupSchema, taskInput } from "@/lib/tasks";
async function session() {
  const client = await createClient();
  if (!client) throw Error("A sincronização ainda não está configurada.");
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) throw Error("Entre na sua conta para continuar.");
  return { client, user };
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível guardar. Tente novamente.";
}
export async function saveTask(raw: unknown, id?: string) {
  try {
    const parsed = taskInput.parse(raw);
    if (id) z.uuid().parse(id);
    const { client, user } = await session();
    const payload = {
      ...parsed,
      completed_at: parsed.status === "done" ? new Date().toISOString() : null,
    };
    if (id) {
      const { data, error } = await client
        .from("orbi_tasks")
        .update(payload)
        .eq("id", id)
        .eq("user_id", user.id)
        .select("id");
      if (error) throw Error("Não foi possível atualizar a tarefa.");
      if (!data?.length) throw Error("A tarefa já não está disponível.");
    } else {
      const { error } = await client
        .from("orbi_tasks")
        .insert({ ...payload, user_id: user.id });
      if (error) throw Error("Não foi possível criar a tarefa.");
    }
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof z.ZodError ? "Verifique os campos da tarefa." : message(e),
    };
  }
}
export async function changeStatus(id: string, status: string) {
  try {
    z.uuid().parse(id);
    z.enum(["todo", "doing", "done"]).parse(status);
    const { client, user } = await session();
    if (status === "done") {
      const { error } = await client.rpc("orbi_complete_task", { task_id: id });
      if (error) throw Error("Não foi possível concluir a tarefa.");
    } else {
      const { data, error } = await client
        .from("orbi_tasks")
        .update({ status, completed_at: null })
        .eq("id", id)
        .eq("user_id", user.id)
        .select("id");
      if (error || !data?.length)
        throw Error("Não foi possível atualizar a tarefa.");
    }
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
export async function deleteTask(id: string) {
  try {
    z.uuid().parse(id);
    const { client, user } = await session();
    const { data, error } = await client
      .from("orbi_tasks")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");
    if (error || !data?.length)
      throw Error("Não foi possível eliminar a tarefa.");
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
export async function createProject(name: string) {
  try {
    const title = z.string().trim().min(1).max(60).parse(name);
    const { client, user } = await session();
    const { error } = await client
      .from("orbi_projects")
      .insert({ name: title, user_id: user.id });
    if (error) throw Error("Não foi possível criar o projeto.");
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
export async function createCategory(name: string) {
  try {
    const title = z.string().trim().min(1).max(40).parse(name);
    const { client, user } = await session();
    const { error } = await client
      .from("orbi_categories")
      .insert({ name: title, user_id: user.id });
    if (error)
      throw Error("Não foi possível criar a categoria. Pode já existir.");
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
export async function importBackup(raw: unknown) {
  try {
    const backup = backupSchema.parse(raw);
    const { client } = await session();
    const { error } = await client.rpc("orbi_import_backup", { backup });
    if (error)
      throw Error("Não foi possível importar os dados. Nada foi alterado.");
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof z.ZodError
          ? "O ficheiro não é uma cópia de segurança válida da Orbi."
          : message(e),
    };
  }
}
