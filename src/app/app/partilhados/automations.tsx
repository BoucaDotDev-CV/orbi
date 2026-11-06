import Link from "next/link";
import { randomUUID } from "node:crypto";
import type { TeamProject } from "@/lib/team";
import { TeamForm } from "./form";
import { TeamAction, TeamFields, teamDate, teamRoot } from "./ui";

const outcomes = {
  started: "Passou para Em curso",
  blocked: "Pré-requisitos por concluir",
  unchanged: "Já estava em curso ou concluída",
} as const;

export function TeamAutomations({ actor, data }: { actor: string; data: TeamProject }) {
  const manage = data.role === "owner" && data.can_edit;
  const fields = { actor, target: data.id, project: data.id };
  const titles = new Map(data.tasks.map(task => [task.id, task.title]));
  function taskLink(id: string) {
    const title = titles.get(id);
    return title ? <Link href={`${teamRoot}/${data.id}/${id}`} prefetch={false}>{title}</Link> : "Tarefa indisponível";
  }
  const options = data.tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>);

  return <section className="panel team-panel">
    <h2>Automatizações</h2>
    <p>Ao concluir uma tarefa, a regra tenta iniciar outra se todos os seus pré-requisitos estiverem concluídos.</p>
    {!data.owner_ultra && <p className="notice">As automatizações ficam em pausa enquanto o dono estiver fora do Ultra.</p>}
    {data.rules.length ? <ul className="team-list">{data.rules.map(rule => (
      <li key={rule.id}>
        <div>
          Concluir {taskLink(rule.source_id)} inicia {taskLink(rule.target_id)}.
          <br /><small>{rule.enabled && data.owner_ultra ? "Ativa" : "Em pausa"}</small>
        </div>
        {manage && <div className="team-inline">
          <TeamAction {...fields} operation={rule.enabled ? "pause_rule" : "resume_rule"}
            request={rule.id} label={rule.enabled ? "Pausar regra" : "Retomar regra"}>
            <input type="hidden" name="revision" value={data.automation_revision} />
          </TeamAction>
          <TeamAction {...fields} operation="remove_rule" request={rule.id} label="Remover regra">
            <input type="hidden" name="revision" value={data.automation_revision} />
          </TeamAction>
        </div>}
      </li>
    ))}</ul> : <p>Sem regras configuradas.</p>}
    {manage && (data.tasks.length < 2 ? <p>Crie duas tarefas para configurar uma regra.</p> :
      <TeamForm label="Criar automatização">
        <TeamFields {...fields} operation="create_rule" request={randomUUID()} />
        <input type="hidden" name="revision" value={data.automation_revision} />
        <div className="team-inline">
          <label>Ao concluir<select name="source" defaultValue="" required>
            <option value="">Escolher tarefa</option>{options}
          </select></label>
          <label>Passar para Em curso<select name="related" defaultValue="" required>
            <option value="">Escolher outra tarefa</option>{options}
          </select></label>
        </div>
      </TeamForm>)}
    <details>
      <summary>Histórico de automatizações</summary>
      {data.runs.length ? <ul className="team-list">{data.runs.map(run => (
        <li key={run.id}>
          <div>{taskLink(run.source_id)} → {taskLink(run.target_id)}<br /><small>{outcomes[run.outcome]}</small></div>
          <time dateTime={run.occurred_at}>{teamDate(run.occurred_at)}</time>
        </li>
      ))}</ul> : <p>Sem execuções registadas.</p>}
    </details>
  </section>;
}
