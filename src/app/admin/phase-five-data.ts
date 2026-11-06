import "server-only";
import { notFound } from "next/navigation";
import type { ZodType } from "zod";
import { adminSession, hasRole } from "@/lib/admin";

export async function readPhaseFive<T>(role: "privacy" | "campaigns",
  rpc: "orbi_campaign_read" | "orbi_privacy_read", args: Record<string, string | number | null>, schema: ZodType<T>) {
  const { client, roles } = await adminSession();
  if (!hasRole(roles, role)) notFound();
  const { data, error } = await client.rpc(rpc, args).abortSignal(AbortSignal.timeout(4500));
  if (error?.code === "42501") notFound();
  const parsed = schema.safeParse(data);
  if (error || !parsed.success) throw Error("Não foi possível carregar esta área administrativa.");
  return parsed.data;
}
