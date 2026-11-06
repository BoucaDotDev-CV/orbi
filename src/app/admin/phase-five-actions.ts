"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { adminSession, hasRole } from "@/lib/admin";
import { destinationSchema, kindSchema, recipients, segments } from "@/lib/campaigns";

const header = z.object({
  area: z.enum(["privacidade","campanhas"]), actor: z.uuid(), target: z.uuid(), request: z.uuid(),
  operation: z.string(), version: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().max(2147483647)),
});
const campaignOperations = z.enum(["create", "save", "publish", "pause", "test"]);
const privacyOperations = z.enum(["claim", "release", "note", "verify", "prepare", "complete", "refuse"]);
const schedule = z.iso.datetime({ local: true, precision: -1 }).refine(value => value.length === 16).transform(value => `${value}:00Z`);
const content = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(600),
  cta: z.string().trim().max(40),
  destination: z.union([destinationSchema, z.literal("")]),
  segment: z.enum(Object.keys(segments) as (keyof typeof segments)[]),
  starts_at: schedule, ends_at: schedule,
}).refine(fields => Boolean(fields.cta) === Boolean(fields.destination) && fields.ends_at > fields.starts_at);

export async function phaseFiveAction(form: FormData) {
  const input = header.safeParse(Object.fromEntries(["area","actor","target","request","operation","version"]
    .map(key => [key, form.get(key)])));
  if (!input.success) notFound();
  const { area, actor, operation, target, request, version } = input.data;
  const { client, roles, actor: verifiedActor } = await adminSession();
  const campaign = area === "campanhas";
  if (actor !== verifiedActor || !hasRole(roles, campaign ? "campaigns" : "privacy")) notFound();
  const path = `/admin/${area}`;
  const detail = `${path}/${target}`;
  const fail = operation === "create" ? path : detail;
  if (!(campaign ? campaignOperations : privacyOperations).safeParse(operation).success) notFound();

  let fields: Record<string, string | boolean> = {};
  if (campaign && (operation === "create" || operation === "save")) {
    const parsed = content.safeParse(Object.fromEntries(
      ["title","body","cta","destination","segment","starts_at","ends_at"].map(key => [key, form.get(key)])));
    if (!parsed.success) redirect(`${fail}?resultado=invalid`);
    fields = parsed.data;
    if (operation === "create") {
      const kind = kindSchema.safeParse(form.get("kind"));
      if (!kind.success) redirect(`${fail}?resultado=invalid`);
      fields.kind = kind.data;
    }
  } else if (operation === "test") {
    const recipient = z.enum(recipients).safeParse(form.get("recipient"));
    if (!recipient.success) redirect(`${fail}?resultado=invalid`);
    fields.recipient = recipient.data;
  } else if (operation === "verify" || operation === "complete") {
    if (form.get("confirmed") !== "on") redirect(`${fail}?resultado=invalid`);
    fields.confirmed = true;
  } else if (operation === "note") {
    const note = z.string().trim().max(1000).safeParse(form.get("note"));
    if (!note.success) redirect(`${fail}?resultado=invalid`);
    fields.note = note.data;
  }

  const { data, error } = await client.rpc(campaign ? "orbi_campaign_write" : "orbi_privacy_write", {
    operation, target, expected: version, request_key: request, fields,
  }).abortSignal(AbortSignal.timeout(9000));
  if (error?.code === "42501") notFound();
  const result = z.enum(["done","conflict","missing","state","claimed","identity","segment"]).safeParse(data).data ?? "error";
  redirect(`${result === "done" ? detail : fail}?resultado=${result}`);
}
