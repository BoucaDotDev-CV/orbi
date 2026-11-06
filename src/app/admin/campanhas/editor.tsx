import { destinations, kinds, segments, type CampaignDetail } from "@/lib/campaigns";

export function CampaignFields({ campaign }: { campaign?: CampaignDetail }) {
  const time = (value?: string) => value ? new Date(value).toISOString().slice(0, 16) : "";
  return <div className="phase-fields">
    {!campaign && <label>Formato<select name="kind" defaultValue="banner">
      {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>}
    <label>Título<input name="title" maxLength={100} defaultValue={campaign?.title} required /></label>
    <label>Mensagem<textarea name="body" rows={4} maxLength={600} defaultValue={campaign?.body} required /></label>
    <label>Segmento<select name="segment" defaultValue={campaign?.segment ?? "all"}>
      {Object.entries(segments).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <label>Início (UTC)<input type="datetime-local" name="starts_at" defaultValue={time(campaign?.starts_at)} required /></label>
    <label>Fim (UTC)<input type="datetime-local" name="ends_at" defaultValue={time(campaign?.ends_at)} required /></label>
    <label>Texto do botão, opcional<input name="cta" maxLength={40} defaultValue={campaign?.cta ?? ""} /></label>
    <label>Destino<select name="destination" defaultValue={campaign?.destination ?? ""}>
      <option value="">Sem botão</option>
      {Object.entries(destinations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
  </div>;
}
