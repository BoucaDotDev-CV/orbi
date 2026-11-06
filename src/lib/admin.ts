import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { billingDate, invoiceSchema } from "./billing";
import { createClient } from "./supabase/server";

export const roleSchema = z.enum(["owner", "support", "operations", "billing", "auditor", "privacy", "campaigns"]);
export type AdminRole = z.infer<typeof roleSchema>;
export const adminAreas = {
  utilizadores: { label: "Utilizadores", role: "support" },
  operacoes: { label: "Operações", role: "operations" },
  auditoria: { label: "Auditoria", role: "auditor" },
  subscricoes: { label: "Subscrições", role: "billing" },
  privacidade: { label: "Privacidade", role: "privacy" },
  campanhas: { label: "Campanhas", role: "campaigns" },
} as const;

export function hasRole(roles: AdminRole[], role: AdminRole) {
  return roles.includes("owner") || roles.includes(role);
}

export const adminSession = cache(async () => {
  const client = await createClient();
  if (!client) notFound();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) redirect("/entrar");
  const { data, error } = await client.rpc("orbi_admin_read", { section: "roles" })
    .abortSignal(AbortSignal.timeout(4500));
  const roles = roleSchema.array().safeParse(data);
  if (error || !roles.success || !roles.data.length) notFound();
  return { client, roles: roles.data, actor: user.id };
});

const count = z.number().int().nonnegative();
const plan = z.enum(["basic", "pro", "ultra"]);
const period = z.enum(["free", "monthly", "annual"]);
export const states = { free: "Gratuito", courtesy: "Cortesia", active: "Ativo", overdue: "Pagamento pendente" } as const;
const stateSchema = z.enum(["free", "courtesy", "active", "overdue"]);
const account = z.object({
  id: z.uuid(), email: z.string().nullable(), confirmed: z.boolean(), enrolled_at: billingDate,
  synthetic: z.boolean(), plan, period, courtesy: z.boolean(), amount_cents: count,
  credit_cents: count, next_at: billingDate.nullable(), sandbox_at: billingDate.nullable(), state: stateSchema,
});
export const overviewSchema = z.object({
  accounts: count, confirmed: count, registered: count, basic: count, pro: count, ultra: count,
  courtesy: count, renewals: count, mrr: count, near_quota: count,
  received: z.number().int(), billed: count, failures: count,
});
export const accountsSchema = account.array();
export type AdminAccount = z.infer<typeof account>;
const planChange = z.object({ version: count, previous_plan: plan, plan, period, changed_at: billingDate });
const detail = z.object({
  account, quota: z.object({ tasks: count, projects: count, categories: count }).nullable(),
  changes: planChange.array(),
});
export const userDetailSchema = detail.nullable();
export const movementLabels = {
  payment: "Pagamento", failure: "Falha no pagamento", refund: "Reembolso",
  credit_granted: "Crédito proporcional", credit_used: "Crédito aplicado", credit_restored: "Crédito devolvido",
} as const;
export const subscriptionDetailSchema = detail.extend({
  invoices: invoiceSchema.extend({
    refundable: count,
    movements: z.object({
      id: count, occurred_at: billingDate, amount_cents: count,
      kind: z.enum(["payment", "failure", "refund", "credit_granted", "credit_used", "credit_restored"]),
    }).array(),
  }).array(),
}).nullable();
export type AccountDetail = z.infer<typeof detail>;
export const operationLabels = {
  probe: "Verificar Data API", create: "Criar conta de teste", change: "Mudar plano",
  advance: "Renovar", decline: "Simular falha", retry: "Repetir pagamento",
  refund: "Reembolsar", renew_due: "Processar renovações vencidas",
  privacy_claim: "Assumir pedido de privacidade", privacy_release: "Libertar pedido de privacidade",
  privacy_note: "Atualizar nota de privacidade", privacy_verify: "Verificar identidade do titular",
  privacy_prepare: "Preparar pedido de privacidade", privacy_complete: "Executar pedido de privacidade",
  privacy_refuse: "Recusar pedido de privacidade",
  campaign_create: "Criar campanha", campaign_save: "Editar campanha", campaign_publish: "Publicar campanha",
  campaign_pause: "Pausar campanha", campaign_test: "Registar teste de newsletter",
} as const;
export const adminOperation = z.enum(["probe", "create", "change", "advance", "decline", "retry", "refund", "renew_due"]);
const auditOperation = z.enum(Object.keys(operationLabels) as (keyof typeof operationLabels)[]);
export const eventsSchema = z.object({
  request_id: z.uuid(), actor: z.uuid().nullable(), subject: z.uuid().nullable(), action: auditOperation,
  occurred_at: billingDate, result: z.enum(["done", "rejected"]), reason: z.string(),
}).array();
export type AuditEvents = z.infer<typeof eventsSchema>;

export type RawAdminFilters = Record<string, string | string[] | undefined>;
export function adminFilters(query: RawAdminFilters) {
  const page = typeof query.pagina === "string" && /^\d{1,3}$/.test(query.pagina)
    ? Math.max(1, Math.min(401, Number(query.pagina))) : 1;
  return {
    page, offset: (page - 1) * 25,
    days: query.dias === "7" ? 7 : 30,
    cohort: query.ambiente === "teste" ? "sandbox" : "prototype",
    q: typeof query.q === "string" ? query.q.trim().slice(0, 254) : "",
    plan: plan.safeParse(query.plano).data,
    period: period.safeParse(query.periodo).data,
    state: stateSchema.safeParse(query.estadoFinanceiro).data,
    confirmed: query.confirmado === "true" || query.confirmado === "false" ? query.confirmado : undefined,
    recent: query.recentes === "true" ? "true" : undefined,
    renewal: query.renovacao === "true" ? "true" : undefined,
    near: query.quota === "true" ? "true" : undefined,
    failures: query.falhas === "true" ? "true" : undefined,
    action: auditOperation.safeParse(query.acao).data,
    id: z.uuid().safeParse(query.conta).data,
    actor: z.uuid().safeParse(query.operador).data,
    reference: z.uuid().safeParse(query.referencia).data,
  };
}

export async function readAdmin<T>(section: string, schema: z.ZodType<T>, filters = {}, role?: AdminRole): Promise<T> {
  const { client, roles } = await adminSession();
  if (role && !hasRole(roles, role)) notFound();
  const { data, error } = await client.rpc("orbi_admin_read", { section, filters })
    .abortSignal(AbortSignal.timeout(4500));
  if (error?.code === "42501") notFound();
  const parsed = schema.safeParse(data);
  if (error || !parsed.success) throw Error("Não foi possível ler a administração da Orbi.");
  return parsed.data;
}
