import { z } from "zod";

export const privacyKinds = { access: "Acesso aos dados", export: "Exportação dos dados", delete: "Eliminação dos dados" } as const;
export const privacyStates = { received: "Recebido", review: "Em verificação", running: "Em execução",
  completed: "Concluído", refused: "Recusado", failed: "Falhado" } as const;
export const privacyFailures = { identity: "A identidade tem de ser verificada novamente.",
  disabled: "A eliminação aguarda a aprovação da política de retenção.",
  operator_access: "É necessário revogar as permissões administrativas da conta.",
  owned_projects: "É necessário transferir a propriedade dos projetos partilhados.",
  retry: "A execução foi revertida. Retome o pedido para tentar de novo." } as const;
export const privacyKind = z.enum(Object.keys(privacyKinds) as (keyof typeof privacyKinds)[]);
export const privacyState = z.enum(Object.keys(privacyStates) as (keyof typeof privacyStates)[]);
const timestamp = z.iso.datetime({ offset: true });
const request = z.object({ id: z.uuid(), kind: privacyKind, status: privacyState, created_at: timestamp });
const exportWindow = z.object({ export_until: timestamp.nullable() });
export const ownPrivacySchema = z.object({ closed: z.boolean(), requests: request.extend({ ...exportWindow.shape, export_available: z.boolean() }).array() });
export const privacyQueueSchema = request.extend({ email: z.string().nullable(), assignee: z.uuid().nullable() }).array();
export const privacyDetailSchema = request.extend({
  ...exportWindow.shape,
  email: z.string().nullable(), assignee: z.uuid().nullable(), subject: z.uuid().nullable(),
  version: z.number().int().nonnegative(), email_confirmed: z.boolean(), assignee_active: z.boolean(), verified_at: timestamp.nullable(),
  note: z.string(), failure: z.enum(Object.keys(privacyFailures) as (keyof typeof privacyFailures)[]).nullable(), deletion_enabled: z.boolean(),
  owned_projects: z.number().int().nonnegative(),
}).nullable();
export const privacyParts = z.enum(["core", "tasks", "comments", "attachments", "file"]);
