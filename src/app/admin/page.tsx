import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminFilters, adminSession, hasRole, overviewSchema, readAdmin, type RawAdminFilters } from "@/lib/admin";
import { euro } from "@/lib/plans";
import { Feedback, PageHeading } from "./ui";
import { readPhaseFive } from "./phase-five-data";

export default async function Overview({ searchParams }: { searchParams: Promise<RawAdminFilters> }) {
  const query = await searchParams;
  const filters = adminFilters(query);
  const { roles } = await adminSession();
  if (!(roles.includes("owner") || roles.some(role => role === "support" || role === "operations" || role === "billing" || role === "auditor"))) {
    redirect(hasRole(roles, "privacy") ? "/admin/privacidade" : "/admin/campanhas");
  }
  const sandbox = filters.cohort === "sandbox";
  const [data, pending] = await Promise.all([readAdmin("overview", overviewSchema, filters),
    !sandbox && hasRole(roles, "privacy") ? readPhaseFive("privacy", "orbi_privacy_read", { scope: "pending" }, z.number().int().nonnegative()) : null]);
  const days = String(filters.days);
  const suffix = `dias=${days}&ambiente=${sandbox ? "teste" : "orbi"}`;
  const users = !sandbox && hasRole(roles, "support") ? "/admin/utilizadores" : null;
  const billing = hasRole(roles, "billing") ? "/admin/subscricoes" : null;
  const usersOrBilling = users ?? billing;
  const cards = [
    ["Contas", data.accounts, usersOrBilling],
    ["Entradas no período", data.registered, usersOrBilling && `${usersOrBilling}?recentes=true&${suffix}`],
    ["Emails confirmados", sandbox ? "—" : data.confirmed, users && `${users}?confirmado=true&${suffix}`],
    ["Perto da quota", sandbox ? "—" : data.near_quota, users && `${users}?quota=true&${suffix}`],
    ["Receita mensal simulada", euro(data.mrr), billing && `${billing}?estadoFinanceiro=active&${suffix}`],
    ["Faturado no período", euro(data.billed), billing && `${billing}?${suffix}`],
    ["Recebido líquido no período", euro(data.received), billing && `${billing}?${suffix}`],
    ["Renovações nos próximos 7 dias", data.renewals, billing && `${billing}?renovacao=true&${suffix}`],
    ["Tentativas falhadas", data.failures, billing && `${billing}?falhas=true&${suffix}`],
    ["Pro de cortesia", data.courtesy, billing && `${billing}?estadoFinanceiro=courtesy&${suffix}`],
  ] as const;

  return <>
    <PageHeading label="Painel do Orbi" title="Visão geral">
      <p>Acompanhe contas, utilização e faturação simulada. Datas apresentadas em Europe/Lisbon.</p>
    </PageHeading>
    <Feedback query={query} auditor={hasRole(roles, "auditor")} />
    <form className="admin-inline admin-filters" action="/admin">
      <label>Ambiente <select name="ambiente" defaultValue={sandbox ? "teste" : "orbi"}><option value="orbi">Contas Orbi</option><option value="teste">Contas de teste</option></select></label>
      <label>Intervalo <select name="dias" defaultValue={days}><option value="7">7 dias</option><option value="30">30 dias</option></select></label>
      <button className="btn secondary small">Aplicar</button>
    </form>
    <div className="admin-cards">
      {cards.map(([label, value, href]) => <article key={label} className="admin-panel panel admin-card">
        <h2>{label}</h2><p>{value}</p>{href && <Link href={href.includes("?") ? href : `${href}?${suffix}`} prefetch={false}>Ver detalhe<span className="sr-only"> · {label}</span></Link>}
      </article>)}
    </div>
    <section className="admin-panel panel"><h2>Distribuição por plano</h2>
      <dl className="admin-metadata">
        {([["basic", "Básico", data.basic], ["pro", "Pro", data.pro], ["ultra", "Ultra", data.ultra]] as const).map(([plan, label, total]) => (
          <div key={plan}><dt>{label}</dt><dd>{usersOrBilling ? <Link href={`${usersOrBilling}?plano=${plan}&${suffix}`}>{total}<span className="sr-only"> contas</span></Link> : total}</dd></div>
        ))}
        {pending !== null && <div><dt>Pedidos de privacidade pendentes</dt>
          <dd><Link href="/admin/privacidade?estado=pendentes">{pending}<span className="sr-only"> pedidos</span></Link></dd></div>}
      </dl>
    </section>
  </>;
}
