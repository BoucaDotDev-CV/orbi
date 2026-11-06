import type { ActiveCampaign } from "@/lib/campaigns";
import "./campaign-message.css";

export function CampaignMessage({ campaign, titleId, preview = false }: {
  campaign: Pick<ActiveCampaign, "title" | "body" | "cta" | "destination">; titleId?: string; preview?: boolean;
}) {
  return <div className="campaign-message">
    <h2 id={titleId}>{campaign.title}</h2>
    <p>{campaign.body}</p>
    {campaign.cta && campaign.destination && (preview
      ? <span className="btn secondary small">{campaign.cta}</span>
      : <a className="btn secondary small" href={campaign.destination}>{campaign.cta}</a>)}
  </div>;
}
