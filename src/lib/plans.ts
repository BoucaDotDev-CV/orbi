export const planNames = { basic: "Básico", pro: "Pro", ultra: "Ultra" } as const;
export const periodNames = { free: "Gratuito", monthly: "Mensal", annual: "Anual" } as const;
export type PlanSelection =
  | { plan: "basic"; period: "free" }
  | { plan: "pro" | "ultra"; period: "monthly" | "annual" };

export function parsePlanSelection(plan: unknown, period: unknown): PlanSelection | null {
  if (plan === "basic" && period === "free") return { plan, period };
  if ((plan === "pro" || plan === "ultra") && (period === "monthly" || period === "annual")) return { plan, period };
  return null;
}

export const planPrices = { basic: { free: 0 }, pro: { monthly: 500, annual: 4788 }, ultra: { monthly: 1000, annual: 9588 } } as const;

export function planPrice(selection: PlanSelection) {
  return selection.plan === "basic" ? planPrices.basic.free : planPrices[selection.plan][selection.period];
}

export function euro(cents: number) {
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function planQuery(selection: PlanSelection) {
  return new URLSearchParams({
    plano: selection.plan,
    periodo: selection.period === "annual" ? "anual" : selection.period === "monthly" ? "mensal" : "gratuito",
  }).toString();
}

export function planFromQuery(plan: unknown, period: unknown) {
  return parsePlanSelection(plan,
    period === "anual" ? "annual" : period === "mensal" ? "monthly" : period === "gratuito" ? "free" : undefined);
}

export function checkoutPath(selection: PlanSelection) {
  return `/planos/pagamento?${planQuery(selection)}`;
}

export const pendingPlanCookie = "orbi-pending-plan";
export function pendingPlanPath(cookie: string | undefined) {
  const query = new URLSearchParams(cookie);
  const selection = planFromQuery(query.get("plano"), query.get("periodo"));
  return selection ? checkoutPath(selection) : "/app";
}
