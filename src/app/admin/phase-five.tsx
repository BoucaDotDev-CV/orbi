import { randomUUID } from "node:crypto";
import type { RawAdminFilters } from "@/lib/admin";
import { phaseFiveAction } from "./phase-five-actions";

export function PhaseFiveForm({ area, actor, operation, target, version, label, children }: {
  area: "privacidade" | "campanhas"; actor: string; operation: string; target: string; version: number;
  label: string; children?: React.ReactNode;
}) {
  return <form className="admin-inline" action={phaseFiveAction}>
    <input type="hidden" name="area" value={area} />
    <input type="hidden" name="actor" value={actor} />
    <input type="hidden" name="operation" value={operation} />
    <input type="hidden" name="target" value={target} />
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="request" value={randomUUID()} />
    {children}
    <button className="btn secondary small">{label}</button>
  </form>;
}

const results: Record<string, string> = {
  invalid: "Verifique os campos e confirme o intervalo e o destino.",
  conflict: "Este registo foi alterado entretanto. Reveja a versão atual antes de continuar.",
  state: "Esta ação não está disponível no estado atual.",
  segment: "O destinatário de teste não pertence ao segmento desta newsletter.",
  claimed: "O pedido já está atribuído.",
  identity: "O email da conta precisa de estar confirmado.",
  missing: "O registo já não está disponível.",
  error: "Não foi possível confirmar a operação. Verifique o estado antes de repetir.",
};

export function PhaseFiveFeedback({ query }: { query: RawAdminFilters }) {
  const result = query.resultado;
  if (result === "done") return <p className="notice" role="status">Alteração registada.</p>;
  if (typeof result !== "string" || !Object.hasOwn(results, result)) return null;
  return <p className="error-message" role="alert">{results[result]}</p>;
}
