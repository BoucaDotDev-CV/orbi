import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { z } from "zod";
import { readTeam, teamProjectSchema, teamRoleNames } from "@/lib/team";
import { statusLabels } from "@/lib/tasks";
import { MemberField, RolesField, TeamAction, TeamFeedback, TeamFields, TeamMembers, teamDate, teamRoot } from "../ui";
import { TeamForm } from "../form";
import { TeamAutomations } from "../automations";

export default async function SharedProject({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ estado?: string; pagina?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const { actor, data } = await readTeam(teamProjectSchema, id);
  const owner = data.role === "owner";
  const page = typeof query.pagina === "string" && /^\d{1,2}$/.test(query.pagina)
    ? Math.max(1, Math.min(34, Number(query.pagina))) : 1;
  const boardPageSize = 15;
  const hasMore = Object.keys(statusLabels).some(status =>
    data.tasks.filter(task => task.status === status).length > page * boardPageSize);
  const names = new Map(data.members.map(member => [member.id, member.name]));
  const blocked = new Set(data.blocked_tasks);

  return <>
    <div className="team-heading">
      <p className="eyebrow">Projeto partilhado · {teamRoleNames[data.role]}</p>
      <h1>{data.name}</h1>
      {!data.can_edit && <p className="notice">{data.owner_ultra
        ? "Tem acesso de consulta a este projeto."
        : "O projeto está em consulta enquanto a conta do dono estiver fora do Ultra."}</p>}
    </div>
    <TeamFeedback value={query.estado} />
    {data.can_edit && <section className="panel team-panel">
      <h2>Nova tarefa</h2>
      <TeamForm label="Criar tarefa">
        <TeamFields actor={actor} operation="create_task" target={id} project={id} request={randomUUID()} />
        <label>Título<input name="title" maxLength={160} required /></label>
        <MemberField members={data.members} />
      </TeamForm>
    </section>}
    <section aria-labelledby="team-board">
      <h2 id="team-board">Kanban partilhado</h2>
      <div className="team-board">
        {(Object.keys(statusLabels) as (keyof typeof statusLabels)[]).map(status => {
          const tasks = data.tasks.filter(task => task.status === status);
          const visible = tasks.slice((page - 1) * boardPageSize, page * boardPageSize);
          return <section className="panel team-panel team-column" key={status}>
            <h3>{statusLabels[status]} · {tasks.length}</h3>
            {visible.length ? <ul className="team-list">{visible.map(task => (
              <li key={task.id}>
                <Link href={`${teamRoot}/${id}/${task.id}`} prefetch={false}>{task.title}</Link>
                <small>{task.assignee_id ? names.get(task.assignee_id) ?? "Sem responsável" : "Sem responsável"}
                  {task.due_date && ` · ${task.due_date}`}</small>
                {blocked.has(task.id) && <small>Pré-requisitos por concluir</small>}
                {data.can_edit && <TeamAction actor={actor} operation="move" target={task.id} project={id}
                  task={task.id} label="Mover">
                  <input type="hidden" name="pagina" value={page} />
                  <input type="hidden" name="revision" value={task.revision} />
                  <label>Estado <span className="sr-only">de {task.title}</span><select name="status" defaultValue={status}>
                    {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select></label>
                </TeamAction>}
              </li>
            ))}</ul> : <p>Sem tarefas desta fase nesta página.</p>}
          </section>;
        })}
      </div>
      {(page > 1 || hasMore) && <nav aria-label="Páginas do Kanban" className="team-inline">
        {page > 1 && <Link href={`${teamRoot}/${id}?pagina=${page - 1}`}>Anterior</Link>}
        <span>Página {page}</span>
        {hasMore && <Link href={`${teamRoot}/${id}?pagina=${page + 1}`}>Seguinte</Link>}
      </nav>}
    </section>
    <section className="panel team-panel">
      <h2>Progresso do grupo</h2>
      <p>{data.tasks.filter(task => task.status === "done").length} de {data.tasks.length} tarefas concluídas
        · {data.tasks.filter(task => !task.assignee_id).length} sem responsável</p>
      <div className="team-table">
        <table>
          <thead><tr><th scope="col">Participante</th><th scope="col">Atribuídas</th><th scope="col">Concluídas</th></tr></thead>
          <tbody>{data.members.map(member => <tr key={member.id}>
            <th scope="row">{member.name}</th><td>{member.assigned}</td><td>{member.done}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
    <TeamAutomations actor={actor} data={data} />
    <TeamMembers actor={actor} project={id} ownerUltra={data.owner_ultra} owner={owner} members={data.members} />
    {owner && <section className="panel team-panel">
      <h2>Convites enviados</h2>
      {data.invites.length ? <ul className="team-list">{data.invites.map(invite => <li key={invite.id}>
        <div><strong>{invite.email}</strong><br />
          <small>{teamRoleNames[invite.role]} · Expira {teamDate(invite.expires_at)}</small></div>
        <TeamAction actor={actor} operation="revoke_invite" target={id} project={id} request={invite.id} label="Revogar convite" />
      </li>)}</ul> : <p>Sem convites pendentes.</p>}
      {data.owner_ultra && <TeamForm label="Convidar participante">
        <TeamFields actor={actor} operation="invite" target={id} project={id} request={randomUUID()} />
        <label>Email da conta Orbi<input name="email" type="email" maxLength={254} required /></label>
        <RolesField />
        <p className="muted">O convite fica disponível em Projetos partilhados na conta destinatária durante sete dias.</p>
      </TeamForm>}
    </section>}
  </>;
}
