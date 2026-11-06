import { randomUUID } from "node:crypto";
import { teamRoleNames, type TeamMember } from "@/lib/team";
import { teamAction } from "./actions";
import { teamFeedback } from "./feedback";

export const teamRoot = "/app/partilhados";
const time = new Intl.DateTimeFormat("pt-PT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Lisbon" });
export function teamDate(value: string) { return time.format(new Date(value)); }

type Fields = {
  actor: string; operation: string; target: string; project?: string; task?: string;
  request?: string; member?: string;
};
export function TeamFields({ actor, operation, target, project, task, request, member }: Fields) {
  return <>
    <input type="hidden" name="actor" value={actor} />
    <input type="hidden" name="operation" value={operation} />
    <input type="hidden" name="target" value={target} />
    {project && <input type="hidden" name="project" value={project} />}
    {task && <input type="hidden" name="task" value={task} />}
    {request && <input type="hidden" name="request" value={request} />}
    {member && <input type="hidden" name="member" value={member} />}
  </>;
}

export function TeamAction({ label, children, ...fields }: Fields & { label: string; children?: React.ReactNode }) {
  return <form className="team-inline" action={teamAction}>
    <TeamFields {...fields} />
    {children}
    <button className="btn secondary small">{label}</button>
  </form>;
}

export function TeamFeedback({ value }: { value?: string }) {
  if (value === "ok") return <p className="success-message" role="status">Alteração guardada.</p>;
  if (!value || !Object.hasOwn(teamFeedback, value)) return null;
  return <p className="error-message" role="alert">{teamFeedback[value]}</p>;
}

export function MemberField({ members, label = "Atribuir a", value = "" }: {
  members: TeamMember[]; label?: string; value?: string;
}) {
  return <label>{label}<select name="member" defaultValue={value}>
    <option value="">Ninguém</option>
    {members.map((member) => <option key={member.id} value={member.id}>
      {member.name} · {teamRoleNames[member.role]}
    </option>)}
  </select></label>;
}

export function RolesField({ value = "editor" }: { value?: "editor" | "viewer" }) {
  return <label>Papel <select name="role" defaultValue={value}>
    <option value="editor">Editor</option>
    <option value="viewer">Leitor</option>
  </select></label>;
}

export function TeamMembers({ actor, project, ownerUltra, owner, members }: {
  actor: string; project: string; ownerUltra: boolean; owner: boolean; members: TeamMember[];
}) {
  return <section className="panel team-panel">
    <h2>Participantes</h2>
    <ul className="team-list">{members.map((member) => <li key={member.id}>
      <div><strong>{member.name}</strong><br />
        <small>{teamRoleNames[member.role]}{member.ultra ? "" : " · Consulta"}</small></div>
      {owner && member.role !== "owner" && <div className="team-inline">
        {ownerUltra && <TeamAction actor={actor} operation="change_role" target={project} project={project}
          member={member.id} label="Guardar papel"><RolesField value={member.role} /></TeamAction>}
        {member.ultra && <TeamAction actor={actor} operation="transfer" target={project} project={project}
          request={randomUUID()} member={member.id} label="Propor transferência" />}
        <TeamAction actor={actor} operation="remove_member" target={project} project={project}
          member={member.id} label="Remover acesso" />
      </div>}
    </li>)}</ul>
    {owner ? <p className="muted">A transferência só acontece quando o participante Ultra a aceitar.</p>
      : <TeamAction actor={actor} operation="leave" target={project} project={project} label="Sair do projeto" />}
  </section>;
}
