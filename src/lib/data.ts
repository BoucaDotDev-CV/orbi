import "server-only";
import { createClient } from "./supabase/server";
import { loadSubscription } from "./subscriptions";
import { taskSchema, type Task, type Project } from "./tasks";
import { activeCampaignSchema, type ActiveCampaign } from "./campaigns";

export async function loadWorkspace(archive = false) {
  const empty = { tasks: [] as Task[], projects: [] as Project[], categories: [] as string[], campaigns: [] as ActiveCampaign[] };
  const client = await createClient();
  if (!client)
    return {
      user: null,
      ...empty,
      subscription: null,
      error: null,
    };
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user)
    return {
      user: null,
      ...empty,
      subscription: null,
      error:
        authError && authError.name !== "AuthSessionMissingError"
          ? "Não foi possível contactar a conta. Pode usar a versão local."
          : null,
    };
  const [subscription, campaigns] = await Promise.all([
    loadSubscription(client, user.id),
    archive ? [] : client.rpc("orbi_active_campaigns").abortSignal(AbortSignal.timeout(1200)).then(({ data, error }) =>
      error ? [] : activeCampaignSchema.array().safeParse(data).data ?? []),
  ]);
  const account = {
    id: user.id,
    email: user.email ?? "",
    name: typeof user.user_metadata?.name === "string" ? user.user_metadata.name.slice(0, 60) : "",
  };
  if (!subscription || (subscription.plan === "basic" && !archive)) {
    return { user: account, subscription, ...empty, campaigns,
      error: subscription ? null : "Não foi possível confirmar o plano. Atualize a página para aceder à conta." };
  }
  const [tasks, projects, categories] = await Promise.all([
    client
      .from("orbi_tasks")
      .select(
        "id,revision,title,notes,category,priority,status,due_date,project_id,recurrence,recurrence_spawned,checklist,created_at,completed_at",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(500),
    client
      .from("orbi_projects")
      .select("id,name")
      .eq("user_id", user.id)
      .order("created_at")
      .limit(50),
    client
      .from("orbi_categories")
      .select("name")
      .eq("user_id", user.id)
      .order("created_at")
      .limit(40),
  ]);
  const parsed = taskSchema.array().safeParse(tasks.data ?? []);
  return {
    user: account,
    subscription,
    campaigns,
    tasks: parsed.success ? parsed.data : [],
    projects: (projects.data ?? []) as Project[],
    categories: (categories.data ?? []).map((c) => c.name as string),
    error:
      tasks.error || projects.error || categories.error || !parsed.success
        ? "Não foi possível carregar os dados. Confirme a ligação e a instalação da base de dados."
        : null,
  };
}
