import "server-only";
import { z } from "zod";
import type { PlanSelection } from "./plans";
import type { createClient } from "./supabase/server";

export type OrbiClient = NonNullable<Awaited<ReturnType<typeof createClient>>>;
export const billingDate = z.iso.datetime({ offset: true });
export const invoiceSchema = z.object({
  id: z.uuid(),
  plan: z.enum(["pro", "ultra"]),
  period: z.enum(["monthly", "annual"]),
  period_start: billingDate,
  period_end: billingDate,
  issued_at: billingDate,
  amount_cents: z.number().int().positive(),
  credit_cents: z.number().int().nonnegative(),
  status: z.enum(["paid", "open", "void"]),
});
export const invoiceLabels = { paid: "Liquidado", open: "Em aberto", void: "Anulado" } as const;
export const lisbonTime = new Intl.DateTimeFormat("pt-PT", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Lisbon",
});

const billingSummary = z.object({
  next_at: billingDate.nullable(),
  credit_cents: z.number().int().nonnegative(),
  invoices: invoiceSchema.array(),
});
const estimateSchema = z.object({
  credit_added: z.number().int().nonnegative(),
  credit_used: z.number().int().nonnegative(),
  charge: z.number().int().nonnegative(),
  balance: z.number().int().nonnegative(),
});
export type BillingEstimate = z.infer<typeof estimateSchema>;

export async function loadMyBilling(client: OrbiClient) {
  const { data, error } = await client.rpc("orbi_my_billing").abortSignal(AbortSignal.timeout(4500));
  const parsed = billingSummary.safeParse(data);
  return !error && parsed.success ? parsed.data : null;
}

export async function estimateChange(client: OrbiClient, selection: PlanSelection) {
  const { data, error } = await client.rpc("orbi_my_billing", {
    requested_plan: selection.plan, requested_period: selection.period,
  }).abortSignal(AbortSignal.timeout(4500));
  const parsed = estimateSchema.safeParse(data);
  return !error && parsed.success ? parsed.data : null;
}
