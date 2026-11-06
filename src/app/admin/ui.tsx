import Link from "next/link";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { lisbonTime } from "@/lib/billing";
import { euro, planNames, periodNames } from "@/lib/plans";
import { operationLabels, states, type AdminAccount, type AccountDetail, type AuditEvents, type RawAdminFilters } from "@/lib/admin";
import { adminAction } from "./actions";

export function dateLabel(value: string | null) {
  return value ? lisbonTime.format(new Date(value)) : "—";
}

export function PageHeading({ label, title, children }: { label: string; title: string; children?: React.ReactNode }) {
  return <div className="admin-heading"><p className="eyebrow">{label}</p><h1>{title}</h1>{children}</div>;
}

export function Feedback({ query, auditor }: { query: RawAdminFilters; auditor: boolean }) {
  const id = z.uuid().safeParse(query.correlacao).data;
  if (query.resultado === "done") return <p role="status" className="notice">Operação concluída.</p>;
  if (query.resultado !== "error" && query.resultado !== "rejected" && query.resultado !== "invalido") return null;
  return <p role="alert" className="error-message">
    {query.resultado === "rejected" ? "A operação foi recusada para o estado atual." : "A operação não pôde ser confirmada."}
    {id && <> Referência {auditor ? <Link href={`/admin/auditoria?referencia=${id}`}>{id}</Link> : <code>{id}</code>}.</>}
  </p>;
}

export function ActionForm({ actor, operation, subject, invoice, children, label }: {
  actor: string; operation: keyof typeof operationLabels; subject?: string; invoice?: string;
  children?: React.ReactNode; label?: string;
}) {
  return <form className="admin-inline" action={adminAction}>
    <input type="hidden" name="actor" value={actor} />
    <input type="hidden" name="operation" value={operation} />
    <input type="hidden" name="request" value={randomUUID()} />
    {subject && <input type="hidden" name="subject" value={subject} />}
    {invoice && <input type="hidden" name="invoice" value={invoice} />}
    {children}
    <button className="btn secondary small">{label ?? operationLabels[operation]}</button>
  </form>;
}

export function Pagination({ base, query, page, more }: {
  base: string; query: RawAdminFilters; page: number; more: boolean;
}) {
  if (!more && page === 1) return null;
  const link = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === "string" && key !== "resultado" && key !== "correlacao") params.set(key, value);
    }
    params.set("pagina", String(target));
    return `${base}?${params}`;
  };
  return <nav aria-label="Paginação" className="admin-inline admin-pagination">
    {page > 1 && <Link className="btn secondary small" href={link(page - 1)}>Anterior</Link>}
    <span>Página {page}</span>
    {more && page < 401 && <Link className="btn secondary small" href={link(page + 1)}>Seguinte</Link>}
  </nav>;
}

export function AccountName({ account }: { account: AdminAccount }) {
  return <>{account.synthetic ? `Teste ${account.id.slice(0, 8)}` : account.email ?? "Conta sem email"}</>;
}

export function AccountHistory({ detail }: { detail: AccountDetail }) {
  return <section className="admin-panel panel" aria-labelledby="admin-plan-history">
    <h2 id="admin-plan-history">Histórico de planos</h2>
    {detail.changes.length ? <ul className="admin-list">{detail.changes.map((change) => (
      <li key={change.version}>
        <span>{planNames[change.previous_plan]} → {planNames[change.plan]} · {periodNames[change.period]}</span>
        <time dateTime={change.changed_at}>{dateLabel(change.changed_at)}</time>
      </li>
    ))}</ul> : <p>Sem alterações registadas nesta conta.</p>}
  </section>;
}

export function AccountRows({ rows, billing }: { rows: AdminAccount[]; billing: boolean }) {
  if (!rows.length) return <p className="admin-panel panel">Nenhuma conta corresponde aos filtros.</p>;
  return <div className="admin-table panel" tabIndex={0} role="region" aria-label={billing ? "Lista de subscrições" : "Lista de utilizadores"}>
    <table>
      <caption className="sr-only">{billing ? "Subscrições da Orbi" : "Utilizadores da Orbi"}</caption>
      <thead><tr><th scope="col">Conta</th><th scope="col">Plano</th><th scope="col">{billing ? "Estado financeiro" : "Email"}</th>
        {billing && <th scope="col">Valor por ciclo</th>}
        <th scope="col">{billing ? "Próxima renovação" : "Entrada na Orbi"}</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>
        <th scope="row"><Link prefetch={false} href={`/admin/${billing ? "subscricoes" : "utilizadores"}/${row.id}`}><AccountName account={row} /></Link></th>
        <td>{planNames[row.plan]} · {periodNames[row.period]}</td>
        <td>{billing ? states[row.state] : row.confirmed ? "Confirmado" : "Por confirmar"}</td>
        {billing && <td>{euro(row.amount_cents)}</td>}
        <td>{dateLabel(billing ? row.next_at : row.enrolled_at)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function reasonLabel(reason: string) {
  if (reason.startsWith("previous_")) return "Plano alterado";
  if (reason.startsWith("cycles_")) return `Ciclos processados: ${reason.slice(7)}`;
  const reasons: Record<string, string> = {
    completed: "Concluído", database_checked: "Data API respondeu",
    sandbox_only: "Operação reservada a contas de teste", no_due_cycle: "Ciclo indisponível",
    invalid_plan: "Plano já em vigor", invoice_unavailable: "Documento indisponível",
    refund_limit: "Limite de reembolso", invalid_invoice_state: "Estado incompatível",
    disabled: "Eliminação desativada", owned_projects: "Propriedade por transferir",
    operator_access: "Conta com permissões administrativas", identity: "Verificação de identidade necessária",
    retry: "Execução revertida, pode retomar",
  };
  return reasons[reason] ?? "Sem detalhe";
}

export function EventRows({ rows }: { rows: AuditEvents }) {
  if (!rows.length) return <p className="admin-panel panel">Sem eventos neste intervalo.</p>;
  return <div className="admin-table panel" tabIndex={0} role="region" aria-label="Eventos administrativos">
    <table>
      <caption className="sr-only">Eventos administrativos</caption>
      <thead><tr><th scope="col">Data</th><th scope="col">Ação</th><th scope="col">Resultado</th><th scope="col">Operador e alvo</th><th scope="col">Referência</th></tr></thead>
      <tbody>{rows.map((event) => <tr key={event.request_id}>
        <td><time dateTime={event.occurred_at}>{dateLabel(event.occurred_at)}</time></td>
        <th scope="row">{operationLabels[event.action]}</th>
        <td>{event.result === "done" ? "Concluído" : "Recusado"}<br /><small>{reasonLabel(event.reason)}</small></td>
        <td><code>{event.actor ?? "—"}</code>{event.subject && <><br /><code>{event.subject}</code></>}</td>
        <td><code>{event.request_id}</code></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
