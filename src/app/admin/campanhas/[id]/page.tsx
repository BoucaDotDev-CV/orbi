import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CampaignMessage } from "@/components/campaign-message";
import { adminSession, type RawAdminFilters } from "@/lib/admin";
import { campaignDetailSchema, kinds, recipients, segments, statuses } from "@/lib/campaigns";
import { CampaignFields } from "../editor";
import { PhaseFiveFeedback, PhaseFiveForm } from "../../phase-five";
import { readPhaseFive } from "../../phase-five-data";
import { dateLabel, PageHeading } from "../../ui";

export default async function Campaign({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<RawAdminFilters>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const [{ actor }, campaign] = await Promise.all([adminSession(),
    readPhaseFive("campaigns", "orbi_campaign_read", { target: id }, campaignDetailSchema)]);
  if (!campaign) notFound();
  const fields = { actor, area: "campanhas" as const, target: id, version: campaign.version };
  const newsletter = campaign.kind === "newsletter";
  const published = campaign.status === "published";
  const windowLabels = { ended: "Terminada", scheduled: "Agendada", active: "Em período de publicação" };
  const windowStatus = published ? windowLabels[campaign.window_status] : statuses[campaign.status];

  return <>
    <Link className="back-link" href="/admin/campanhas">← Campanhas</Link>
    <PageHeading label={kinds[campaign.kind]} title={campaign.title}>
      <p>{windowStatus} · {segments[campaign.segment]} · {dateLabel(campaign.starts_at)} a {dateLabel(campaign.ends_at)}</p>
    </PageHeading>
    <PhaseFiveFeedback query={query} />
    <section className="panel admin-panel">
      <h2>Pré-visualização da versão guardada</h2>
      <div className="campaign-preview">
        {["Desktop", "Mobile"].map(label => <div key={label} className={label === "Mobile" ? "campaign-preview-mobile" : ""}>
          <h3>{label}</h3>
          <div className={campaign.kind === "popup" ? "campaign-preview-popup" : ""}>
            <div className={`panel ${campaign.kind === "banner" ? "campaign-banner" : ""}`}>
              {campaign.kind === "popup" && <span className="btn secondary small">Fechar anúncio</span>}
              <CampaignMessage campaign={campaign} preview />
            </div>
          </div>
        </div>)}
      </div>
    </section>
    <section className="panel admin-panel">
      <h2>{published ? "Publicação" : "Editar campanha"}</h2>
      {published ? <PhaseFiveForm {...fields} operation="pause" label="Pausar publicação" /> : <>
        <PhaseFiveForm {...fields} operation="save" label="Guardar alterações"><CampaignFields campaign={campaign} /></PhaseFiveForm>
        {!newsletter && <PhaseFiveForm {...fields} operation="publish" label="Publicar versão guardada" />}
      </>}
    </section>
    {newsletter && <section className="panel admin-panel">
      <h2>Testes internos</h2>
      <p>O teste regista a versão e o destinatário sintético para validar a segmentação.</p>
      <PhaseFiveForm {...fields} operation="test" label="Registar teste interno">
        <label>Destinatário de teste<select name="recipient" required defaultValue="">
          <option value="">Escolher</option>
          {recipients.filter(r => campaign.segment === "all" || r.startsWith(`${campaign.segment}@`))
            .map(value => <option key={value}>{value}</option>)}
        </select></label>
      </PhaseFiveForm>
      {campaign.tests.length ? <ul className="admin-list">{campaign.tests.map(test => <li key={test.id}>
        <span>{test.recipient} · versão {test.version + 1}</span>
        <time dateTime={test.occurred_at}>{dateLabel(test.occurred_at)}</time>
      </li>)}</ul> : <p>Sem testes registados.</p>}
    </section>}
  </>;
}
