import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Footer, Header } from "@/components/site-shell";
import { loadWorkspace } from "@/lib/data";
import { statusLabels } from "@/lib/tasks";
import "../../checkout.css";
import "../plano/account-plan.css";

export const metadata = { title: "Arquivo da conta", robots: { index: false } };

export default async function Archive() {
  await connection();
  const workspace = await loadWorkspace(true);
  if (!workspace.user) redirect("/entrar");
  if (workspace.subscription && workspace.subscription.plan !== "basic") redirect("/app");
  return (
    <>
      <Header />
      <main id="conteudo" className="container checkout-page account-plan">
        <Link className="back-link" href="/app">← Voltar ao espaço local</Link>
        <div className="page-heading"><div>
          <h1>Arquivo da conta</h1>
          <p>Consulte os dados sincronizados antes de passar para o Básico.</p>
        </div></div>
        {workspace.error ? <p role="alert">{workspace.error}</p> : <>
          <Link className="btn secondary" href="/conta/arquivo/exportar" prefetch={false}>Exportar arquivo JSON</Link>
          <section className="panel account-plan-panel">
            <h2>Projetos e categorias</h2>
            <p>{workspace.projects.length ? workspace.projects.map((project) => project.name).join(", ") : "Sem projetos arquivados."}</p>
            {workspace.categories.length > 0 && <p>Categorias: {workspace.categories.join(", ")}</p>}
          </section>
          <section className="panel account-plan-panel">
            <h2>Tarefas arquivadas</h2>
            {workspace.tasks.length ? (
              <ul className="account-plan-list">{workspace.tasks.map((task) => (
                <li key={task.id}>
                  <details>
                    <summary><strong>{task.title}</strong> · {statusLabels[task.status]}</summary>
                    <p>{task.category}{task.due_date ? ` · Prazo ${task.due_date}` : ""}</p>
                    {task.project_id && <p>Projeto: {workspace.projects.find((project) => project.id === task.project_id)?.name}</p>}
                    {task.recurrence !== "none" && <p>Recorrência {task.recurrence === "daily" ? "diária" : "semanal"} · pausada</p>}
                    {task.notes && <p>{task.notes}</p>}
                    {task.checklist.length > 0 && <ul>{task.checklist.map((item) => (
                      <li key={item.id}>{item.done ? "Concluído" : "Por concluir"} · {item.title}</li>
                    ))}</ul>}
                  </details>
                </li>
              ))}</ul>
            ) : <p>O arquivo ainda está vazio.</p>}
          </section>
        </>}
      </main>
      <Footer />
    </>
  );
}
