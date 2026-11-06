"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkoutPath, planQuery, parsePlanSelection } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

export async function changePlan(form: FormData) {
  const selection = parsePlanSelection(form.get("plan"), form.get("period"));
  if (!selection) redirect("/conta/plano?estado=invalido");

  const fields = z.object({
    version: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().max(2147483647)),
    operation: z.uuid(),
    account: z.uuid(),
  }).safeParse({ version: form.get("version"), operation: form.get("operation"), account: form.get("account") });
  if (!fields.success) redirect("/conta/plano?estado=invalido");

  const client = await createClient();
  if (!client) redirect("/conta/plano?estado=indisponivel");
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) redirect(`/entrar?${planQuery(selection)}`);

  if (user.id !== fields.data.account) redirect(`${checkoutPath(selection)}&estado=conflito`);

  const { data, error } = await client.rpc("orbi_change_plan", {
    requested_plan: selection.plan,
    requested_period: selection.period,
    expected_version: fields.data.version,
    operation_id: fields.data.operation,
  });
  if (error || !["changed", "replayed", "unchanged", "conflict"].includes(data)) {
    redirect(`${checkoutPath(selection)}&estado=indisponivel`);
  }
  if (data === "conflict") redirect(`${checkoutPath(selection)}&estado=conflito`);

  revalidatePath("/app");
  revalidatePath("/conta/plano");
  redirect("/conta/plano?estado=atualizado");
}
