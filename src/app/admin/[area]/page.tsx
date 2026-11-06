import Link from "next/link";
import { notFound } from "next/navigation";
import { accountsSchema, adminAreas, adminFilters, adminSession, eventsSchema, hasRole, operationLabels, readAdmin, states, type RawAdminFilters } from "@/lib/admin";
import { periodNames, planNames } from "@/lib/plans";
import { AccountRows, ActionForm, dateLabel, EventRows, Feedback, PageHeading, Pagination } from "../ui";

export default async function AdminArea({ params, searchParams }: {
  params: Promise<{ area: string }>; searchParams: Promise<RawAdminFilters>;
}) {
  const [{ area }, query] = await Promise.all([params, searchParams]);
  if (area !== "utilizadores" && area !== "subscricoes" && area !== "auditoria" && area !== "operacoes") notFound();
  const filters = adminFilters(query);
  const { actor, roles } = await adminSession();
  const audit = hasRole(roles, "auditor");
  const base = `/admin/${area}`;

  if (area === "operacoes") {
    const probes = await readAdmin("operations", eventsSchema, {}, "operations");
    const sha = process.env.ORBI_RELEASE_SHA ?? process.env.SOURCE_COMMIT ?? "";
    const coolify = process.env.ORBI_COOLIFY_URL;
    let coolifyLink: string | undefined;
    try {
      const url = coolify ? new URL(coolify) : null;
      if (url?.protocol === "https:" && !url.username && !url.password) coolifyLink = url.href;
    } catch { /* An invalid deployment URL stays hidden. */ }
    return <>
      <PageHeading label="Estado do serviço" title="Operações"><p>Sinais da plataforma e verificações recentes.</p></PageHeading>
      <Feedback query={query} auditor={audit} />
      <div className="admin-cards">
        <article className="panel admin-panel"><h2>Aplicação</h2><p>A responder</p><p>Versão { /^[a-f0-9]{7,64}$/i.test(sha) ? <code>{sha.slice(0, 12)}</code> : "sem dados" }</p>
          {coolifyLink && <a href={coolifyLink}>Abrir Coolify</a>}</article>
        <article className="panel admin-panel"><h2>Supabase Data API</h2><p>Consulta administrativa concluída</p>
          <p>Última verificação registada {dateLabel(probes[0]?.occurred_at ?? null)}</p>
          <ActionForm actor={actor} operation="probe" /></article>
        <article className="panel admin-panel"><h2>Autenticação</h2><p>A sessão atual foi validada pelo Auth.</p></article>
        <article className="panel admin-panel"><h2>Entrega de email</h2><p>Sem dados</p><p>Requer telemetria de entrega do fornecedor SMTP.</p></article>
      </div>
      {hasRole(roles, "billing") && <p><Link href="/admin/subscricoes?ambiente=teste">Abrir cenários de faturação simulada</Link></p>}
      <h2>Verificações recentes</h2>
      <EventRows rows={probes} />
    </>;
  }
  if (area === "auditoria") {
    const events = await readAdmin("audit", eventsSchema, filters, "auditor");
    return <>
      <PageHeading label="Registo administrativo" title="Auditoria"><p>Operações administrativas e as referências usadas para as localizar.</p></PageHeading>
      <form className="admin-inline admin-filters" action={base}>
        <label>Ação <select name="acao" defaultValue={filters.action ?? ""}><option value="">Todas</option>
          {Object.entries(operationLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Intervalo <select name="dias" defaultValue={String(filters.days)}><option value="7">7 dias</option><option value="30">30 dias</option></select></label>
        <label>Operador <input name="operador" defaultValue={filters.actor} maxLength={36} /></label>
        <label>Conta <input name="conta" defaultValue={filters.id} maxLength={36} /></label>
        <label>Referência <input name="referencia" defaultValue={filters.reference} maxLength={36} /></label>
        <button className="btn secondary small">Filtrar</button><Link href={base}>Limpar</Link>
      </form>
      <EventRows rows={events.slice(0, 25)} />
      <Pagination base={base} query={query} page={filters.page} more={events.length > 25} />
    </>;
  }

  const billing = area === "subscricoes";
  const accounts = await readAdmin(billing ? "subscriptions" : "users", accountsSchema, filters, adminAreas[area].role);
  return <>
    <PageHeading label={billing ? "Faturação simulada" : "Apoio a utilizadores"} title={adminAreas[area].label}>
      <p>{billing ? "Consulte ciclos, pagamentos, créditos e reembolsos de demonstração. Sem cobranças reais."
        : "Pesquise contas com atividade na Orbi e consulte as respetivas quotas e planos."}</p>
    </PageHeading>
    <Feedback query={query} auditor={audit} />
    <form className="admin-inline admin-filters" action={base}>
      <input type="hidden" name="dias" value={filters.days} />
      {filters.recent && <input type="hidden" name="recentes" value="true" />}
      {filters.renewal && <input type="hidden" name="renovacao" value="true" />}
      {filters.near && <input type="hidden" name="quota" value="true" />}
      {filters.failures && <input type="hidden" name="falhas" value="true" />}
      <label>Email ou ID <input name="q" maxLength={254} defaultValue={filters.q} /></label>
      <label>Plano <select name="plano" defaultValue={filters.plan ?? ""}><option value="">Todos</option>
        {Object.entries(planNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {billing ? <>
        <label>Ambiente <select name="ambiente" defaultValue={filters.cohort === "sandbox" ? "teste" : "orbi"}>
          <option value="orbi">Contas Orbi</option><option value="teste">Contas de teste</option></select></label>
        <label>Período <select name="periodo" defaultValue={filters.period ?? ""}><option value="">Todos</option>
          {Object.entries(periodNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Estado <select name="estadoFinanceiro" defaultValue={filters.state ?? ""}><option value="">Todos</option>
          {Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </> : <label>Email <select name="confirmado" defaultValue={filters.confirmed ?? ""}>
        <option value="">Todos</option><option value="true">Confirmado</option><option value="false">Por confirmar</option>
      </select></label>}
      <button className="btn secondary small">Filtrar</button><Link href={base}>Limpar</Link>
    </form>
    {(filters.recent || filters.renewal || filters.near || filters.failures) && <p className="muted">
      {filters.recent && `Entradas nos últimos ${filters.days} dias. `}
      {filters.renewal && "Renovações nos próximos 7 dias. "}
      {filters.near && "Contas a partir de 90% de uma quota. "}
      {filters.failures && `Falhas nos últimos ${filters.days} dias.`}
    </p>}
    {billing && (filters.cohort === "sandbox" ? <ActionForm actor={actor} operation="create" />
      : <ActionForm actor={actor} operation="renew_due" />)}
    <AccountRows rows={accounts.slice(0, 25)} billing={billing} />
    <Pagination base={base} query={query} page={filters.page} more={accounts.length > 25} />
  </>;
}
