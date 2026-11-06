import { loadWorkspace } from "@/lib/data";
import Link from "next/link";
import { Dashboard } from "@/components/dashboard";
import { WorkspaceCampaigns } from "@/components/workspace-campaigns";
import { connection } from "next/server";
import { localDate } from "@/lib/tasks";
import "./workspace.css";
export const metadata = {
  title: "A minha Orbi",
  robots: { index: false, follow: false },
};
export default async function Workspace() {
  await connection();
  const { campaigns, ...data } = await loadWorkspace();
  if (data.user && !data.subscription) {
    return <main id="conteudo" className="container">
      <h1>A minha Orbi</h1>
      <p role="alert">{data.error}</p>
      <Link href="/app">Tentar novamente</Link>
    </main>;
  }
  const scope = data.user ? `${data.user.id}:${data.subscription?.plan === "basic" ? "local" : "cloud"}` : "guest";
  return <Dashboard key={scope} initial={data} serverToday={localDate()}>
    {campaigns.length > 0 && <WorkspaceCampaigns campaigns={campaigns} />}
  </Dashboard>;
}
