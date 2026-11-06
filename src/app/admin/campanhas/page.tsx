import Link from "next/link";
import { randomUUID } from "node:crypto";
import { adminFilters, adminSession, type RawAdminFilters } from "@/lib/admin";
import { campaignListSchema, kinds, segments, statuses } from "@/lib/campaigns";
import { dateLabel, PageHeading, Pagination } from "../ui";
import { PhaseFiveFeedback, PhaseFiveForm } from "../phase-five";
import { readPhaseFive } from "../phase-five-data";
import { CampaignFields } from "./editor";

export default async function Campaigns({ searchParams }: { searchParams: Promise<RawAdminFilters> }) {
  const query = await searchParams;
  const { page, offset } = adminFilters(query);
  const [{ actor }, campaigns] = await Promise.all([adminSession(),
    readPhaseFive("campaigns", "orbi_campaign_read", { skip: offset }, campaignListSchema)]);
  return <>
    <PageHeading label="Comunicação da Orbi" title="Campanhas">
      <p>Gira banners, pop-ups e testes internos de newsletters.</p>
    </PageHeading>
    <PhaseFiveFeedback query={query} />
    <section className="panel admin-panel">
      <h2>Campanhas registadas</h2>
      {campaigns.length ? <ul className="admin-list">{campaigns.slice(0, 25).map(c => (
        <li key={c.id}><Link href={`/admin/campanhas/${c.id}`} prefetch={false}>{c.title}</Link>
          <span>{kinds[c.kind]} · {statuses[c.status]} · {segments[c.segment]}</span>
          <time dateTime={c.starts_at}>{dateLabel(c.starts_at)}</time></li>
      ))}</ul> : <p>Ainda não há campanhas.</p>}
      <Pagination base="/admin/campanhas" query={query} page={page} more={campaigns.length > 25} />
    </section>
    <section className="panel admin-panel">
      <h2>Criar rascunho</h2>
      <PhaseFiveForm actor={actor} area="campanhas" operation="create" target={randomUUID()} version={0} label="Criar campanha">
        <CampaignFields />
      </PhaseFiveForm>
    </section>
  </>;
}
