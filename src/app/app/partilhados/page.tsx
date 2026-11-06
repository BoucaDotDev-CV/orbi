import Link from "next/link";
import { randomUUID } from "node:crypto";
import { readTeam, teamIndexSchema, teamRoleNames } from "@/lib/team";
import { TeamAction, TeamFeedback, TeamFields, teamDate, teamRoot } from "./ui";
import { TeamForm } from "./form";

export default async function TeamIndex({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const [{ actor, data }, query] = await Promise.all([readTeam(teamIndexSchema), searchParams]);
  return <>
    <div className="team-heading">
      <p className="eyebrow">Espaço de equipa</p>
      <h1>Projetos partilhados</h1>
      <p>Consulte os seus projetos, convites e menções.</p>
    </div>
    <TeamFeedback value={query.estado} />
    <section className="panel team-panel">
      <h2>Os seus projetos</h2>
      {data.projects.length ? <ul className="team-list">{data.projects.map((project) => (
        <li key={project.id}>
          <Link href={`${teamRoot}/${project.id}`} prefetch={false}>{project.name}</Link>
          <small>{teamRoleNames[project.role]}{(!project.owner_ultra || !data.can_create || project.role === "viewer") && " · Consulta"}</small>
        </li>
      ))}</ul> : <p>Ainda não participa num projeto partilhado.</p>}
      {data.can_create ? <TeamForm label="Criar projeto partilhado">
        <TeamFields actor={actor} operation="create_project" target={randomUUID()} />
        <label>Nome do projeto<input name="name" required maxLength={80} /></label>
      </TeamForm> : <p>O plano Ultra permite criar projetos e aceitar convites. <Link href="/conta/plano">Gerir o meu plano</Link></p>}
    </section>
    <section className="panel team-panel">
      <h2>Convites recebidos</h2>
      {data.invites.length ? <ul className="team-list">{data.invites.map((invite) => <li key={invite.id}>
        <div><strong>{invite.project_name}</strong><br />
          <small>{teamRoleNames[invite.role]} · Expira {teamDate(invite.expires_at)}</small></div>
        {invite.can_accept ? <TeamAction actor={actor} operation="accept" target={invite.id}
          label={invite.role === "transfer" ? "Aceitar transferência" : "Aceitar convite"} />
          : <small>O convite ainda não pode ser aceite.</small>}
      </li>)}</ul> : <p>Não tem convites ativos para o email confirmado da sua conta.</p>}
    </section>
    <section className="panel team-panel">
      <h2>Menções para mim</h2>
      {data.mentions.length ? <ul className="team-list">{data.mentions.map((mention, index) => (
        <li key={`${mention.task_id}-${mention.created_at}-${index}`}>
          <Link href={`${teamRoot}/${mention.project_id}/${mention.task_id}#comentarios`} prefetch={false}>{mention.title}</Link>
          <small>{mention.project_name} · {teamDate(mention.created_at)}</small>
        </li>
      ))}</ul> : <p>Sem menções recentes.</p>}
    </section>
  </>;
}
