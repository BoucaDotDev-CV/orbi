import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminFilters, adminSession, hasRole, movementLabels, readAdmin, states, subscriptionDetailSchema, userDetailSchema, type RawAdminFilters } from "@/lib/admin";
import { invoiceLabels } from "@/lib/billing";
import { euro, periodNames, planNames } from "@/lib/plans";
import { AccountHistory, AccountName, ActionForm, dateLabel, Feedback, PageHeading, Pagination } from "../../ui";

export default async function AdminDetail({ params, searchParams }: {
  params: Promise<{ area: string; id: string }>; searchParams: Promise<RawAdminFilters>;
}) {
  const [{ area, id }, query] = await Promise.all([params, searchParams]);
  if ((area !== "utilizadores" && area !== "subscricoes") || !z.uuid().safeParse(id).success) notFound();
  const { actor, roles } = await adminSession();
  const billing = area === "subscricoes";
  const filters = adminFilters(query);
  const subscription = billing
    ? await readAdmin("subscription", subscriptionDetailSchema, { id, offset: filters.offset }, "billing")
    : null;
  const detail = billing ? subscription : await readAdmin("user", userDetailSchema, { id }, "support");
  if (!detail) notFound();
  const a = detail.account;
  const invoices = subscription?.invoices ?? [];
  const returnTo = `/admin/${area}${a.synthetic ? "?ambiente=teste" : ""}`;

  return <>
    <Link className="back-link" href={returnTo}>← {billing ? "Subscrições" : "Utilizadores"}</Link>
    <PageHeading label={a.synthetic ? "Conta de teste isolada" : billing ? "Subscrição simulada" : "Conta Orbi"}
      title={billing ? "Detalhe da subscrição" : "Detalhe do utilizador"}>
      <p><AccountName account={a} /></p>
    </PageHeading>
    <Feedback query={query} auditor={hasRole(roles, "auditor")} />
    <section className="panel admin-panel">
      <h2>Resumo da conta</h2>
      <dl className="admin-metadata">
        <div><dt>ID</dt><dd><code>{a.id}</code></dd></div>
        {!a.synthetic && <div><dt>Email</dt><dd>{a.confirmed ? "Confirmado" : "Por confirmar"}</dd></div>}
        <div><dt>Plano</dt><dd>{planNames[a.plan]} · {periodNames[a.period]}</dd></div>
        <div><dt>Estado financeiro simulado</dt><dd>{states[a.state]}</dd></div>
        {billing && <>
          <div><dt>Valor por ciclo</dt><dd>{euro(a.amount_cents)}</dd></div>
          <div><dt>Crédito disponível</dt><dd>{euro(a.credit_cents)}</dd></div>
          <div><dt>Próxima renovação</dt><dd>{dateLabel(a.next_at)}</dd></div>
        </>}
        {a.synthetic && <div><dt>Relógio de teste</dt><dd>{dateLabel(a.sandbox_at)}</dd></div>}
      </dl>
      {!billing && hasRole(roles, "billing") && <Link href={`/admin/subscricoes/${a.id}`}>Abrir subscrição</Link>}
      {!a.synthetic && hasRole(roles, "privacy") && <p><Link href={`/admin/privacidade?conta=${a.id}`}>Pedidos de privacidade</Link></p>}
    </section>
    {detail.quota && <section className="panel admin-panel"><h2>Utilização da conta</h2>
      <dl className="admin-metadata">
        <div><dt>Tarefas sincronizadas</dt><dd>{detail.quota.tasks} / 500</dd></div>
        <div><dt>Projetos</dt><dd>{detail.quota.projects} / 50</dd></div>
        <div><dt>Categorias</dt><dd>{detail.quota.categories} / 40</dd></div>
      </dl>
    </section>}
    <AccountHistory detail={detail} />
    {billing && a.synthetic && <section className="panel admin-panel">
      <h2>Cenários de teste</h2>
      <p>As operações usam o relógio desta conta. A próxima renovação avança-o para a data do ciclo.</p>
      <div className="admin-inline">
        {a.next_at && a.state !== "overdue" && <>
          <ActionForm actor={actor} subject={a.id} operation="advance" label="Avançar e renovar" />
          <ActionForm actor={actor} subject={a.id} operation="decline" label="Avançar e simular falha" />
        </>}
        <ActionForm actor={actor} subject={a.id} operation="change" label="Alterar plano de teste">
          <label>Novo plano <select name="input" required defaultValue="">
            <option value="" disabled>Escolher</option>
            <option value="basic/free">Básico</option>
            <option value="pro/monthly">Pro mensal</option><option value="pro/annual">Pro anual</option>
            <option value="ultra/monthly">Ultra mensal</option><option value="ultra/annual">Ultra anual</option>
          </select></label>
        </ActionForm>
      </div>
    </section>}
    {billing && <section className="panel admin-panel">
      <h2>Documentos e movimentos</h2>
      <p className="muted">Simulação · sem cobrança. Os documentos são demonstrativos.</p>
      {!invoices.length && <p>Sem documentos de demonstração nesta página.</p>}
      {invoices.slice(0, 25).map((invoice) => <details className="admin-document" key={invoice.id} open={invoice.status === "open"}>
        <summary><strong>{planNames[invoice.plan]} · {periodNames[invoice.period]}</strong> · {euro(invoice.amount_cents - invoice.credit_cents)} · {invoiceLabels[invoice.status]} · {dateLabel(invoice.issued_at)}</summary>
        <p className="admin-reference"><code>DEMO-{invoice.id}</code></p>
        <dl className="admin-metadata">
          <div><dt>Período</dt><dd>{dateLabel(invoice.period_start)} a {dateLabel(invoice.period_end)}</dd></div>
          <div><dt>Valor base</dt><dd>{euro(invoice.amount_cents)}</dd></div>
          <div><dt>Crédito aplicado</dt><dd>{euro(invoice.credit_cents)}</dd></div>
        </dl>
        {invoice.movements.length > 0 && <ul className="admin-list">
          {invoice.movements.map((movement) => <li key={movement.id}>
            <span>{movementLabels[movement.kind]} · {euro(movement.amount_cents)}</span>
            <time dateTime={movement.occurred_at}>{dateLabel(movement.occurred_at)}</time>
          </li>)}
        </ul>}
        {a.synthetic && invoice.status === "open" && <ActionForm actor={actor} subject={a.id} invoice={invoice.id} operation="retry" />}
        {a.synthetic && invoice.status === "paid" && invoice.refundable > 0 && (
          <ActionForm actor={actor} subject={a.id} invoice={invoice.id} operation="refund" label="Registar reembolso de teste">
            <label>Montante em cêntimos <input type="number" name="input" min={1} max={invoice.refundable} step={1} required /></label>
            <span>Disponível {euro(invoice.refundable)}</span>
          </ActionForm>
        )}
      </details>)}
      <Pagination base={`/admin/subscricoes/${id}`} query={query} page={filters.page} more={invoices.length > 25} />
    </section>}
  </>;
}
