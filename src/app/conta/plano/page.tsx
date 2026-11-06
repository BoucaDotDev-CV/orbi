import Link from "next/link";
import { redirect } from "next/navigation";
import { Footer, Header } from "@/components/site-shell";
import { invoiceLabels, lisbonTime, loadMyBilling } from "@/lib/billing";
import { checkoutPath, euro, periodNames, planNames, planPrice, type PlanSelection } from "@/lib/plans";
import { loadPlanHistory, loadSubscription } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import "../../checkout.css";
import "./account-plan.css";

export const metadata = { title: "O meu plano", robots: { index: false } };

const options: PlanSelection[] = [
  { plan: "basic", period: "free" },
  { plan: "pro", period: "monthly" },
  { plan: "pro", period: "annual" },
  { plan: "ultra", period: "monthly" },
  { plan: "ultra", period: "annual" },
];
const date = new Intl.DateTimeFormat("pt-PT", { dateStyle: "medium", timeZone: "Europe/Lisbon" });

export default async function AccountPlan({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  if (client && !user) redirect("/entrar");
  const { estado } = await searchParams;
  const [subscription, history, billing] = client && user
    ? await Promise.all([loadSubscription(client, user.id), loadPlanHistory(client, user.id), loadMyBilling(client)])
    : [null, null, null];

  return (
    <>
      <Header />
      <main id="conteudo" className="container checkout-page account-plan">
        <Link href="/app" className="back-link">← Voltar à minha Orbi</Link>
        {user && <p><Link href="/conta/privacidade">Privacidade da conta</Link></p>}
        <div className="page-heading"><div>
          <h1>O meu plano</h1>
          <p>Escolha como quer usar o seu espaço. Todas as alterações são simuladas.</p>
        </div></div>
        {estado === "atualizado" && subscription && <p className="success-message" role="status">O seu plano está atualizado.</p>}
        {estado === "invalido" && <p className="error-message" role="alert">Escolha um plano e período válidos.</p>}
        {!subscription ? (
          <p className="notice" role="status">
            {client ? "O plano está indisponível neste momento. Tente novamente mais tarde." : "A gestão de planos fica disponível quando a ligação à conta estiver configurada."}
          </p>
        ) : (
          <>
            <section className="panel account-plan-panel" aria-labelledby="current-plan">
              <h2 id="current-plan">Orbi {planNames[subscription.plan]}</h2>
              <p>{subscription.courtesy ? "Pro de cortesia · sem cobrança" :
                `${periodNames[subscription.period]} · ${euro(subscription.amount_cents)} de referência por período`}</p>
              <p>{subscription.plan === "basic"
                ? "As tarefas que editar ficam neste navegador."
                : "A edição e a sincronização estão disponíveis na sua conta."}</p>
              {billing?.next_at && <p>Próxima renovação simulada: {lisbonTime.format(new Date(billing.next_at))}</p>}
              {billing && billing.credit_cents > 0 && <p>Crédito simulado: {euro(billing.credit_cents)}</p>}
              {subscription.plan === "basic" && <Link href="/conta/arquivo">Consultar o arquivo da conta</Link>}
            </section>
            <section className="panel account-plan-panel" aria-labelledby="change-plan">
              <h2 id="change-plan">Alterar plano</h2>
              <ul className="account-plan-list">
                {options.map((selection) => {
                  const current = !subscription.courtesy && selection.plan === subscription.plan
                    && selection.period === subscription.period;
                  return (
                    <li key={`${selection.plan}-${selection.period}`}>
                      <span><strong>Orbi {planNames[selection.plan]}</strong> · {periodNames[selection.period]} · {euro(planPrice(selection))}</span>
                      {current ? <span className="tag personal">Plano atual</span>
                        : <Link className="btn secondary small" href={checkoutPath(selection)}
                          aria-label={`Escolher Orbi ${planNames[selection.plan]}, ${periodNames[selection.period]}`}>Escolher</Link>}
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="panel account-plan-panel" aria-labelledby="plan-billing">
              <h2 id="plan-billing">Documentos de demonstração</h2>
              <p>Simulação · sem cobrança.</p>
              {!billing ? <p>Os documentos estão temporariamente indisponíveis.</p>
                : !billing.invoices.length ? <p>Ainda não tem documentos de demonstração.</p>
                : <ul className="account-plan-list">{billing.invoices.map((invoice) => (
                  <li key={invoice.id}>
                    <span><strong>{planNames[invoice.plan]} · {periodNames[invoice.period]}</strong><br />
                      {date.format(new Date(invoice.issued_at))} · {invoiceLabels[invoice.status]} · {euro(invoice.amount_cents - invoice.credit_cents)}<br />
                      <small>DEMO-{invoice.id}</small>
                    </span>
                  </li>
                ))}</ul>}
            </section>
            <section className="panel account-plan-panel" aria-labelledby="plan-history">
              <h2 id="plan-history">Últimas alterações</h2>
              {!history ? <p>O histórico está temporariamente indisponível.</p>
                : !history.length ? <p>Ainda não alterou o seu plano.</p>
                : <ul className="account-plan-list">{history.map((entry) => (
                  <li key={entry.version}>
                    <span>{planNames[entry.previous_plan]} → {planNames[entry.plan]} · {periodNames[entry.period]}</span>
                    <time dateTime={entry.changed_at}>{date.format(new Date(entry.changed_at))}</time>
                  </li>
                ))}</ul>}
            </section>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
