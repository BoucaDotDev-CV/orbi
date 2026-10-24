import { loadWorkspace } from "@/lib/data";
import { Dashboard } from "@/components/dashboard";
import { connection } from "next/server";
import { localDate } from "@/lib/tasks";
import "./workspace.css";
export const metadata = {
  title: "A minha Orbi",
  robots: { index: false, follow: false },
};
export default async function Workspace() {
  await connection();
  const data = await loadWorkspace();
  return <Dashboard initial={data} serverToday={localDate()} />;
}
