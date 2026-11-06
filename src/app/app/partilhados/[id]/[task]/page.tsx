import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { z } from "zod";
import { readTeam, teamTaskSchema } from "@/lib/team";
import { priorityLabels, statusLabels } from "@/lib/tasks";
import { MemberField, TeamAction, TeamFeedback, TeamFields, teamDate, teamRoot } from "../../ui";
import { TeamForm } from "../../form";

export default async function SharedTask({ params, searchParams }: {
  params: Promise<{ id: string; task: string }>; searchParams: Promise<{ estado?: string }>;
}) {
  const [{ id, task }, query] = await Promise.all([params, searchParams]);
  if (!z.tuple([z.uuid(), z.uuid()]).safeParse([id, task]).success) notFound();
  const { actor, data } = await readTeam(teamTaskSchema, id, task);
  const t = data.task;
  const blocked = data.dependencies.some(dependency => dependency.status !== "done");

  return <>
    <Link href={`${teamRoot}/${id}`} prefetch={false}>← {data.name}</Link>
    <div className="team-heading"><h1>{t.title}</h1>
      <p>{statusLabels[t.status]} · Prioridade {priorityLabels[t.priority]}
        {t.due_date && ` · Prazo ${t.due_date}`}</p>
      {blocked && <p className="notice">Conclua os pré-requisitos antes de concluir esta tarefa.</p>}
      {!data.can_edit && <p className="notice">Esta tarefa está disponível para consulta.</p>}
    </div>
    <TeamFeedback value={query.estado} />
    {data.can_edit ? <section className="panel team-panel">
      <h2>Editar tarefa</h2>
      <TeamForm label="Guardar tarefa">
        <TeamFields actor={actor} operation="update_task" target={task} project={id} task={task} />
        <input type="hidden" name="revision" value={t.revision} />
        <label>Título<input name="title" defaultValue={t.title} maxLength={160} required /></label>
        <label>Notas<textarea name="notes" rows={4} maxLength={3000} defaultValue={t.notes} /></label>
        <div className="team-inline">
          <label>Estado<select name="status" defaultValue={t.status}>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Prioridade<select name="priority" defaultValue={t.priority}>
            {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Prazo<input type="date" name="due_date" defaultValue={t.due_date ?? ""} /></label>
          <MemberField members={data.members} value={t.assignee_id ?? ""} />
        </div>
      </TeamForm>
    </section> : <section className="panel team-panel">
      <h2>Notas</h2><p className="team-text">{t.notes || "Sem notas."}</p>
      <p>Responsável: {data.members.find(member => member.id === t.assignee_id)?.name ?? "Ninguém"}</p>
    </section>}
    <section className="panel team-panel">
      <h2>Dependências</h2>
      {data.dependencies.length ? <ul className="team-list">{data.dependencies.map(dependency => (
        <li key={dependency.id}>
          <div><Link href={`${teamRoot}/${id}/${dependency.id}`} prefetch={false}>{dependency.title}</Link>
            <br /><small>{statusLabels[dependency.status]}</small></div>
          {data.can_edit && <TeamAction actor={actor} operation="remove_dependency" target={task} project={id} task={task}
            label="Remover dependência">
            <input type="hidden" name="related" value={dependency.id} />
            <input type="hidden" name="revision" value={t.revision} />
          </TeamAction>}
        </li>
      ))}</ul> : <p>Sem pré-requisitos.</p>}
      {data.can_edit && data.candidates.length > 0 && <TeamForm label="Adicionar dependência">
        <TeamFields actor={actor} operation="add_dependency" target={task} project={id} task={task} />
        <input type="hidden" name="revision" value={t.revision} />
        <label>Pré-requisito<select name="related" defaultValue="" required>
          <option value="">Escolher tarefa</option>
          {data.candidates.map(candidate => <option key={candidate.id} value={candidate.id}>
            {candidate.title} · {statusLabels[candidate.status]}
          </option>)}
        </select></label>
      </TeamForm>}
    </section>
    <section id="comentarios" className="panel team-panel">
      <h2>Comentários</h2>
      {data.comments.length ? <ul className="team-comments">{data.comments.map(comment => (
        <li key={comment.id}>
          <p><strong>{comment.author}</strong> · <time dateTime={comment.created_at}>{teamDate(comment.created_at)}</time></p>
          {comment.mention && <p><small>Menção a {comment.mention}</small></p>}
          <p className="team-text">{comment.body}</p>
        </li>
      ))}</ul> : <p>Ainda não há comentários.</p>}
      {data.can_edit && <TeamForm label="Publicar comentário">
        <TeamFields actor={actor} operation="comment" target={task} project={id} task={task} request={randomUUID()} />
        <label>Comentário<textarea name="body" rows={3} maxLength={2000} required /></label>
        <MemberField members={data.members} label="Mencionar participante" />
      </TeamForm>}
    </section>
    <section className="panel team-panel">
      <h2>Anexos privados</h2>
      {data.attachments.length ? <ul className="team-list">{data.attachments.map(attachment => (
        <li key={attachment.id}>
          <a href={`${teamRoot}/anexos/${attachment.id}`}>{attachment.filename}</a>
          <small>{Math.max(1, Math.ceil(attachment.size_bytes / 1024))} KiB</small>
        </li>
      ))}</ul> : <p>Sem anexos.</p>}
      {data.can_edit && <TeamForm label="Adicionar anexo">
        <TeamFields actor={actor} operation="attach" target={task} project={id} task={task} request={randomUUID()} />
        <label>Ficheiro (até 512 KiB)<input type="file" name="attachment" required /></label>
      </TeamForm>}
    </section>
  </>;
}
