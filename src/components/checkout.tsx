import Link from "next/link";
import { randomUUID } from "node:crypto";
import { changePlan } from "@/app/conta/plan-actions";
import { euro, periodNames, planNames, planPrice, planQuery, type PlanSelection } from "@/lib/plans";
import type { BillingEstimate } from "@/lib/billing";
import type { Subscription } from "@/lib/subscriptions";
import { AuthSubmit } from "./auth-submit";
import { Icon } from "./icon";

export function Checkout({
  selection, subscription, accountEmail, accountId, configured, feedback, estimate,
}: {
  selection: PlanSelection;
  subscription: Subscription | null;
  accountEmail: string | null;
  accountId: string | null;
  configured: boolean;
  estimate: BillingEstimate | null;
  feedback: string | string[] | undefined;
}) {
  const title = planNames[selection.plan];
  const price = planPrice(selection);
  const active = subscription && !subscription.courtesy && subscription.plan === selection.plan
    && subscription.period === selection.period;
  return (
    <>
      <Link href={accountEmail !== null ? "/conta/plano" : "/planos"} className="back-link">
        ← {accountEmail !== null ? "Voltar ao meu plano" : "Voltar aos planos"}
      </Link>
      <div className="page-heading">
        <div>
          <h1>Confirmar plano Orbi {title}</h1>
          <p>O plano entra em vigor assim que confirmar a alteração.</p>
        </div>
      </div>
      <div className="checkout-grid">
        <section className="panel checkout-info">
          <span className="large-icon"><Icon name="layers" size={40} /></span>
          <p className="eyebrow">ORBI {title.toUpperCase()} · SIMULAÇÃO</p>
          <h2>{active ? "Este é o seu plano atual." : "O que muda no seu espaço"}</h2>
          <p>{selection.plan === "basic"
            ? "A edição passa para este navegador. Os dados sincronizados continuam disponíveis para consulta e exportação no arquivo da conta."
            : "Pode editar e sincronizar os seus projetos, categorias personalizadas, checklists e tarefas recorrentes."}</p>
          {selection.plan === "ultra" && <p>O Ultra permite colaborar em projetos partilhados, com tarefas atribuídas, comentários e anexos privados.</p>}
          {accountEmail && <p>Conta: <strong>{accountEmail}</strong></p>}
          {feedback === "conflito" && <p className="error-message" role="alert">
            O plano mudou entretanto. Reveja o estado atual e confirme novamente.
          </p>}
          {(feedback === "indisponivel" || (accountEmail !== null && !subscription)) &&
            <p className="error-message" role="alert">Não foi possível confirmar o estado da conta. Atualize a página e tente novamente.</p>}
          <div className="notice">Simulação · sem cobrança. Pode voltar a mudar de plano quando quiser.</div>
          {subscription && accountId && !active ? (
            <form action={changePlan}>
              <input type="hidden" name="plan" value={selection.plan} />
              <input type="hidden" name="period" value={selection.period} />
              <input type="hidden" name="account" value={accountId} />
              <input type="hidden" name="version" value={subscription.version} />
              <input type="hidden" name="operation" value={randomUUID()} />
              <AuthSubmit mode="plan" configured />
            </form>
          ) : active ? (
            <Link className="btn" href="/app">Ir para a minha Orbi <Icon name="arrow" /></Link>
          ) : accountEmail === null && configured ? (
            <Link className="btn" href={`/entrar?${planQuery(selection)}`}>Entrar para confirmar <Icon name="arrow" /></Link>
          ) : !configured ? (
            <Link className="btn" href="/app">Experimentar a Orbi sem conta <Icon name="arrow" /></Link>
          ) : null}
        </section>
        <aside className="panel order-summary">
          <h2>Resumo da alteração</h2>
          {subscription && <p>Plano atual: {planNames[subscription.plan]}{subscription.courtesy ? " de cortesia" : ""}</p>}
          <div className="summary-plan">
            <strong>Orbi {title}</strong>
            <span className="tag personal">{periodNames[selection.period]}</span>
            <Link href="/planos">Comparar planos</Link>
          </div>
          <div className="summary-line">
            <span>Preço de referência</span>
            <span>{euro(price)}</span>
          </div>
          {estimate && !active && <>
            {estimate.credit_added > 0 && <div className="summary-line"><span>Crédito proporcional estimado</span><span>{euro(estimate.credit_added)}</span></div>}
            {estimate.credit_used > 0 && <div className="summary-line"><span>Crédito aplicado</span><span>−{euro(estimate.credit_used)}</span></div>}
            <div className="summary-line"><span>Total simulado estimado</span><strong>{euro(estimate.charge)}</strong></div>
            {estimate.balance > 0 && <div className="summary-line"><span>Saldo de crédito estimado</span><span>{euro(estimate.balance)}</span></div>}
            <p className="muted">O valor é recalculado no momento da confirmação.</p>
          </>}
          <div className="summary-total">
            <span>Cobrança real</span>
            <strong>{euro(0)}</strong>
          </div>
        </aside>
      </div>
    </>
  );
}
