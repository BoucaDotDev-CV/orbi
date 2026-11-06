"use client";

import { useEffect, useId, useRef } from "react";
import type { ActiveCampaign } from "@/lib/campaigns";
import { CampaignMessage } from "./campaign-message";

export function WorkspaceCampaigns({ campaigns }: { campaigns: ActiveCampaign[] }) {
  const banner = campaigns.find(c => c.kind === "banner");
  const popup = campaigns.find(c => c.kind === "popup");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const popupId = popup?.id;

  useEffect(() => {
    const node = dialog.current;
    if (!popupId || !node) return;
    try {
      const key = `orbi:campaign-popup:${popupId}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "shown");
      node.showModal();
    } catch {
      // Keep task entry usable when the browser disallows session storage.
    }
  }, [popupId]);

  return <>
    {banner && <aside className="panel campaign-banner" aria-label="Anúncio Orbi"><CampaignMessage campaign={banner} /></aside>}
    {popup && <dialog ref={dialog} key={popup.id} className="campaign-popup" aria-labelledby={titleId}>
      <form method="dialog"><button className="btn secondary small" autoFocus>Fechar anúncio</button></form>
      <CampaignMessage campaign={popup} titleId={titleId} />
    </dialog>}
  </>;
}
