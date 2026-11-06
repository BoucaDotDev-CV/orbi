import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminSession, type RawAdminFilters } from "@/lib/admin";
import { privacyDetailSchema, privacyFailures, privacyKinds, privacyStates } from "@/lib/privacy";
import { dateLabel, PageHeading } from "../../ui";
import { PhaseFiveFeedback, PhaseFiveForm } from "../../phase-five";
import { readPhaseFive } from "../../phase-five-data";

export default async function PrivacyRequest({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<RawAdminFilters>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const [{ actor }, data] = await Promise.all([adminSession(),
    readPhaseFive("privacy", "orbi_privacy_read", { scope: "detail", target: id }, privacyDetailSchema)]);
  if (!data) notFound();
  const fields = { area: "privacidade" as const, actor, target: id, version: data.version };
  const pending = data.status !== "completed" && data.status !== "refused";
  const mine = data.assignee === actor;
  const review = data.status === "review" || data.status === "failed";
  const deletion = data.kind === "delete";

  return <>
    <Link className="back-link" href="/admin/privacidade">← Privacidade</Link>
    <PageHeading label="Pedido de privacidade" title={privacyKinds[data.kind]}>
      <p>{data.email ?? "Conta indisponível"} · {privacyStates[data.status]}</p>
    </PageHeading>
    <PhaseFiveFeedback query={query} />
    <section className="panel admin-panel">
      <h2>Estado e verificação</h2>
      <dl className="admin-metadata">
        <div><dt>Recebido</dt><dd>{dateLabel(data.created_at)}</dd></div>
        <div><dt>Identidade verificada</dt><dd>{dateLabel(data.verified_at)}</dd></div>
        <div><dt>Operador</dt><dd>{mine ? "Atribuído a mim" : data.assignee ?? "Por atribuir"}</dd></div>
        {data.export_until && <div><dt>Exportação disponível até</dt><dd>{dateLabel(data.export_until)}</dd></div>}
        {deletion && <div><dt>Projetos partilhados próprios</dt><dd>{data.owned_projects}</dd></div>}
      </dl>
      {data.failure && <p className="error-message" role="alert">{privacyFailures[data.failure]}</p>}
      {deletion && !data.deletion_enabled && <p className="notice">{privacyFailures.disabled}</p>}
      {pending && data.subject !== actor && (!data.assignee || !data.assignee_active) &&
        <PhaseFiveForm {...fields} operation="claim" label="Assumir pedido" />}
    </section>
    <section className="panel admin-panel">
      <h2>Notas operacionais</h2>
      {pending && mine ? <PhaseFiveForm {...fields} operation="note" label="Guardar nota">
        <label>Nota<textarea name="note" rows={3} maxLength={1000} defaultValue={data.note} /></label>
      </PhaseFiveForm> : <p>{data.note || "Sem notas."}</p>}
    </section>
    {pending && mine && data.subject !== actor && <section className="panel admin-panel">
      <h2>Tratar pedido</h2>
      {review && !data.verified_at && <>
        <p>{data.email_confirmed ? "O email da conta está confirmado. Registe a verificação após confirmar que o pedido pertence ao titular."
          : "O titular precisa de confirmar o email da conta."}</p>
        {data.email_confirmed && <PhaseFiveForm {...fields} operation="verify" label="Registar verificação">
          <label><input type="checkbox" name="confirmed" required /> Confirmei a identidade do titular</label>
        </PhaseFiveForm>}
      </>}
      {review && data.verified_at && (!deletion || data.deletion_enabled) &&
        <PhaseFiveForm {...fields} operation="prepare" label={data.status === "failed" ? "Retomar pedido" : "Preparar execução"} />}
      {data.status === "running" && (!deletion || data.deletion_enabled) &&
        <PhaseFiveForm {...fields} operation="complete" label={deletion ? "Eliminar dados da Orbi" : "Disponibilizar exportação"}>
          <label><input type="checkbox" name="confirmed" required />
            {deletion ? "Confirmo a eliminação dos dados abrangidos por este pedido" : "Confirmo a entrega à própria conta por 48 horas"}
          </label>
        </PhaseFiveForm>}
      {data.status !== "running" && <PhaseFiveForm {...fields} operation="release" label="Libertar atribuição" />}
      <PhaseFiveForm {...fields} operation="refuse" label="Recusar pedido" />
    </section>}
  </>;
}
