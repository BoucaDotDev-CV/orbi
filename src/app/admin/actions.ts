"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminOperation, adminSession, hasRole } from "@/lib/admin";

export async function adminAction(form: FormData) {
  const parsed = z.object({
    operation: adminOperation,
    request: z.uuid(),
    actor: z.uuid(),
    subject: z.uuid().nullable(),
    invoice: z.uuid().nullable(),
    input: z.string().max(24).nullable(),
  }).safeParse({
    operation: form.get("operation"), request: form.get("request"), actor: form.get("actor"),
    subject: form.get("subject"), invoice: form.get("invoice"), input: form.get("input"),
  });
  if (!parsed.success) redirect("/admin?resultado=invalido");
  const { operation, request, actor, subject, invoice, input } = parsed.data;
  const { client, roles, actor: activeActor } = await adminSession();
  const destination = operation === "probe" ? "/admin/operacoes"
    : subject ? `/admin/subscricoes/${subject}` : "/admin/subscricoes";
  if (actor !== activeActor || !hasRole(roles, operation === "probe" ? "operations" : "billing")) {
    redirect("/admin?resultado=invalido");
  }
  const { data, error } = await client.rpc("orbi_admin_action", {
    operation, subject, doc_id: invoice, input, request_key: request,
  }).abortSignal(AbortSignal.timeout(6500));
  const result = z.object({ result: z.enum(["done", "rejected"]), id: z.uuid().nullable() }).safeParse(data);
  const status = !error && result.success ? result.data.result : "error";
  if (status === "error") console.error("[Orbi admin] Falha na operação", request, operation);
  const target = operation === "create" && result.success && result.data.id
    ? `/admin/subscricoes/${result.data.id}` : destination;
  redirect(`${target}?resultado=${status}&correlacao=${request}`);
}
