import "server-only";
import { z } from "zod";
import { parsePlanSelection } from "./plans";
import { createClient } from "./supabase/server";

type Client = NonNullable<Awaited<ReturnType<typeof createClient>>>;
const selectionSchema = z.object({ plan: z.unknown(), period: z.unknown() })
  .transform(({ plan, period }, context) => {
    const selection = parsePlanSelection(plan, period);
    if (selection) return selection;
    context.addIssue({ code: "custom", message: "Combinação de plano e período inválida." });
    return z.NEVER;
  });
const subscriptionSchema = z.intersection(selectionSchema, z.object({
  amount_cents: z.number().int().nonnegative(),
  courtesy: z.boolean(),
  version: z.number().int().nonnegative(),
  changed_at: z.iso.datetime({ offset: true }).nullable(),
}));
const historySchema = z.intersection(selectionSchema, z.object({
  previous_plan: z.enum(["basic", "pro", "ultra"]),
  version: z.number().int().positive(),
  amount_cents: z.number().int().nonnegative(),
  changed_at: z.iso.datetime({ offset: true }),
}));
export type Subscription = z.infer<typeof subscriptionSchema>;

export async function loadSubscription(client: Client, userId: string) {
  const { data, error } = await client.from("orbi_subscriptions")
    .select("plan,period,amount_cents,courtesy,version,changed_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  if (data === null) return { plan: "basic", period: "free", amount_cents: 0, courtesy: false,
    version: 0, changed_at: null } satisfies Subscription;
  const parsed = subscriptionSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function loadPlanHistory(client: Client, userId: string) {
  const { data, error } = await client.from("orbi_plan_changes")
    .select("version,previous_plan,plan,period,amount_cents,changed_at")
    .eq("user_id", userId).order("version", { ascending: false }).limit(20);
  const parsed = historySchema.array().safeParse(data);
  return !error && parsed.success ? parsed.data : null;
}
