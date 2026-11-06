import { loadWorkspace } from "@/lib/data";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const workspace = await loadWorkspace(true);
  if (!workspace.user) return new Response(null, { status: 401, headers });
  if (!workspace.subscription || workspace.error) return new Response(null, { status: 503, headers });
  if (workspace.subscription.plan !== "basic") return new Response(null, { status: 403, headers });
  return Response.json(
    { version: 1, tasks: workspace.tasks, projects: workspace.projects, categories: workspace.categories },
    { headers: { ...headers, "Content-Disposition": 'attachment; filename="orbi-arquivo.json"' } },
  );
}
