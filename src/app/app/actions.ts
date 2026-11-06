"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadSubscription } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import { backupSchema, defaultCategories, taskDetails, taskPatch } from "@/lib/tasks";
async function session() {
  const client = await createClient();
  if (!client) throw Error("A sincronização ainda não está configurada.");
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) throw Error("Entre na sua conta para continuar.");
  const subscription = await loadSubscription(client, user.id);
  if (!subscription || subscription.plan === "basic") {
    throw Error("A edição na conta está indisponível. Confirme o plano em O meu plano.");
  }
  return { client, user };
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível guardar. Tente novamente.";
}
export async function saveTask(raw: unknown, id?: string, revision?: number) {
  try {
    const parsed = (id ? taskPatch : taskDetails).parse(raw);
    if (id) z.uuid().parse(id);
    if (id) z.number().int().nonnegative().parse(revision);
    const { client, user } = await session();
    if (id) {
      const table = client.from("orbi_tasks");
      const operation = Object.keys(parsed).length ? table.update(parsed) : table.select("id");
      const { data, error } = await operation
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("revision", revision!)
        .select("id");
      if (error) throw Error("Não foi possível atualizar a tarefa.");
      if (!data?.length) throw Error("A tarefa foi alterada ou eliminada. O seu texto foi preservado; copie-o e reabra a tarefa atualizada.");
    } else {
      const { error } = await client
        .from("orbi_tasks")
        .insert({ ...parsed, status: "todo", completed_at: null, user_id: user.id });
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
export async function deleteCategory(name: string) {
  try {
    const title = z.string().trim().min(1).max(40).parse(name);
    if (defaultCategories.includes(title))
      throw Error("As categorias base não podem ser eliminadas.");
    const { client } = await session();
    const { data, error } = await client.rpc("orbi_delete_category", { category_name: title });
    if (error?.code === "23503")
      throw Error("Esta categoria tem tarefas associadas. Mude a categoria dessas tarefas ou elimine-as antes de continuar.");
    if (error?.code === "P0002") throw Error("A categoria já não está disponível.");
    if (error || data !== true) throw Error("Não foi possível eliminar a categoria. Tente novamente.");
    revalidatePath("/app");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof z.ZodError ? "Escolha uma categoria válida." : message(e) };
  }
}
export async function importBackup(raw: unknown) {
  try {
    const backup = backupSchema.parse(raw);
    const { client } = await session();
    const { data, error } = await client.rpc("orbi_import_backup", { backup });
    if (error)
      throw Error("Não foi possível importar os dados. Nada foi alterado.");
    revalidatePath("/app");
    const counts = z.object({
      tasks_imported: z.number().int().nonnegative(), tasks_skipped: z.number().int().nonnegative(),
      projects_imported: z.number().int().nonnegative(), projects_skipped: z.number().int().nonnegative(),
    }).parse(data);
    return { ok: true, message: `Cópia importada: ${counts.tasks_imported} tarefas e ${counts.projects_imported} projetos importados; ${counts.tasks_skipped} tarefas e ${counts.projects_skipped} projetos já existentes.` };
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
