import Link from "next/link";
import { z } from "zod";
import { adminFilters, type RawAdminFilters } from "@/lib/admin";
import { privacyKinds, privacyQueueSchema, privacyState, privacyStates } from "@/lib/privacy";
import { dateLabel, PageHeading, Pagination } from "../ui";
import { readPhaseFive } from "../phase-five-data";

export default async function PrivacyQueue({ searchParams }: { searchParams: Promise<RawAdminFilters> }) {
  const query = await searchParams;
  const { page, offset } = adminFilters(query);
  const status = query.estado === "pendentes" ? "pending" : privacyState.safeParse(query.estado).data;
  const subject = z.uuid().safeParse(query.conta).data;
  const rows = await readPhaseFive("privacy", "orbi_privacy_read", {
    scope: "queue", target: subject ?? null, filter_status: status ?? null, skip: offset,
  }, privacyQueueSchema);
  return <>
    <PageHeading label="Direitos e dados da conta" title="Privacidade">
      <p>Pedidos de acesso, exportação e eliminação dos dados da Orbi.</p>
    </PageHeading>
    <form className="admin-inline admin-filters" action="/admin/privacidade">
      {subject && <input type="hidden" name="conta" value={subject} />}
      <label>Estado<select name="estado" defaultValue={status === "pending" ? "pendentes" : status ?? ""}>
        <option value="">Todos</option><option value="pendentes">Pendentes</option>
        {Object.entries(privacyStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <button className="btn secondary small">Filtrar</button><Link href="/admin/privacidade">Limpar filtros</Link>
    </form>
    {rows.length ? <div className="admin-table panel" tabIndex={0} role="region" aria-label="Pedidos de privacidade">
      <table>
        <caption className="sr-only">Fila de pedidos de privacidade</caption>
        <thead><tr><th scope="col">Pedido</th><th scope="col">Conta</th><th scope="col">Estado</th>
          <th scope="col">Atribuição</th><th scope="col">Entrada</th></tr></thead>
        <tbody>{rows.slice(0, 25).map(row => <tr key={row.id}>
          <th scope="row"><Link href={`/admin/privacidade/${row.id}`} prefetch={false}>{privacyKinds[row.kind]}</Link></th>
          <td>{row.email ?? "Conta indisponível"}</td><td>{privacyStates[row.status]}</td>
          <td>{row.assignee ? "Atribuído" : "Por atribuir"}</td>
          <td><time dateTime={row.created_at}>{dateLabel(row.created_at)}</time></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="panel admin-panel">Nenhum pedido corresponde ao filtro.</p>}
    <Pagination base="/admin/privacidade" query={query} page={page} more={rows.length > 25} />
  </>;
}
