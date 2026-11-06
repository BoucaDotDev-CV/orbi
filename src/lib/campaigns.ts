import { z } from "zod";

export const kinds = { banner: "Banner", popup: "Pop-up", newsletter: "Newsletter" } as const;
export const segments = { all: "Todas as contas", basic: "Básico", pro: "Pro", ultra: "Ultra" } as const;
export const statuses = { draft: "Rascunho", published: "Publicado", paused: "Em pausa" } as const;
export const destinations = { "/app": "A minha Orbi", "/planos": "Planos", "/conta/plano": "O meu plano",
  "/app/partilhados": "Projetos partilhados" } as const;
export const recipients = ["basic@orbi.invalid", "pro@orbi.invalid", "ultra@orbi.invalid"] as const;
export const kindSchema = z.enum(Object.keys(kinds) as (keyof typeof kinds)[]);
export const destinationSchema = z.enum(Object.keys(destinations) as (keyof typeof destinations)[]);
const timestamp = z.iso.datetime({ offset: true });
const message = z.object({
  id: z.uuid(), title: z.string(), body: z.string(), cta: z.string().nullable(), destination: destinationSchema.nullable(),
});
export const activeCampaignSchema = message.extend({ kind: z.enum(["banner", "popup"]) });
export type ActiveCampaign = z.infer<typeof activeCampaignSchema>;
const campaignListItem = message.pick({ id: true, title: true }).extend({
  kind: kindSchema, status: z.enum(Object.keys(statuses) as (keyof typeof statuses)[]), segment: z.enum(Object.keys(segments) as (keyof typeof segments)[]),
  starts_at: timestamp, ends_at: timestamp, updated_at: timestamp,
});
export const campaignListSchema = campaignListItem.array();
export const campaignDetailSchema = campaignListItem.extend({
  ...message.pick({ body: true, cta: true, destination: true }).shape,
  version: z.number().int().nonnegative(),
  window_status: z.enum(["ended", "scheduled", "active"]),
  tests: z.object({ id: z.uuid(), version: z.number().int().nonnegative(),
    recipient: z.enum(recipients), occurred_at: timestamp }).array(),
}).nullable();
export type CampaignDetail = NonNullable<z.infer<typeof campaignDetailSchema>>;
