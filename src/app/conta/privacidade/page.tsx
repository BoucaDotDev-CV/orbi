import Link from "next/link";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { Footer, Header } from "@/components/site-shell";
import { lisbonTime } from "@/lib/billing";
import { ownPrivacySchema, privacyKinds, privacyStates } from "@/lib/privacy";
import { createClient } from "@/lib/supabase/server";
import { submitPrivacy } from "./actions";
import "../../checkout.css";
import "../plano/account-plan.css";

export const metadata = { title: "Privacidade da conta", robots: { index: false } };

export default async function Privacy({ searchParams }: { searchParams: Promise<{ resultado?: string; pagina?: string }> }) {
  const query = await searchParams;
  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  if (!client || !user) redirect("/entrar");
  const page = typeof query.pagina === "string" && /^\d{1,3}$/.test(query.pagina)
    ? Math.min(401, Math.max(1, Number(query.pagina))) : 1;
  const { data, error } = await client.rpc("orbi_privacy_read", { scope: "own", skip: (page - 1) * 25 })
    .abortSignal(AbortSignal.timeout(4500));
  const parsed = ownPrivacySchema.safeParse(data);
  const privacy = !error && parsed.success ? parsed.data : null;

  return <>
    <Header />
    <main id="conteudo" className="container checkout-page account-plan">
      <Link className="back-link" href="/app">← A minha Orbi</Link>
      <div className="page-heading"><div><h1>Privacidade da conta</h1>
        <p>Peça acesso, exportação ou eliminação dos dados guardados na sua conta Orbi.</p></div></div>
      {query.resultado === "done" && <p className="success-message" role="status">O seu pedido está registado.</p>}
      {query.resultado === "invalid" || query.resultado === "error" || !privacy
        ? <p className="error-message" role="alert">Não foi possível confirmar a operação. Atualize a página para verificar.</p> : null}
      {privacy?.closed && <p className="notice">Esta conta foi encerrada na Orbi.</p>}
      {privacy && !privacy.closed && <>
        <section className="panel account-plan-panel">
          <h2>Novo pedido</h2>
          <p>As exportações ficam disponíveis por 48 horas após a verificação. As cópias guardadas só no seu navegador podem ser exportadas a partir da aplicação.</p>
          <form action={submitPrivacy} className="account-plan-list">
            <input type="hidden" name="request" value={randomUUID()} />
            <input type="hidden" name="actor" value={user.id} />
            <label>Tipo de pedido <select name="kind" defaultValue="access">
              {Object.entries(privacyKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <button className="btn secondary small">Registar pedido</button>
          </form>
        </section>
        <section className="panel account-plan-panel">
          <h2>Os meus pedidos</h2>
          {privacy.requests.length ? <ul className="account-plan-list">{privacy.requests.slice(0,25).map(request => {
            const available = request.export_available;
            const download = `/conta/privacidade/${request.id}/exportar`;
            return <li key={request.id}><div>
              <strong>{privacyKinds[request.kind]}</strong><br />
              <small>{privacyStates[request.status]} · {lisbonTime.format(new Date(request.created_at))}</small>
              {available && <ul>
                <li><a href={download}>Descarregar dados da conta</a></li>
                <li><a href={`${download}?parte=tasks`}>Tarefas partilhadas</a></li>
                <li><a href={`${download}?parte=comments`}>Comentários partilhados</a></li>
                <li><a href={`${download}?parte=attachments`}>Lista de anexos partilhados</a></li>
              </ul>}
              {request.export_until && <small>{available ? "Disponível até" : "Indisponível · prazo original"} {lisbonTime.format(new Date(request.export_until))}</small>}
            </div></li>;
          })}</ul> : <p>Sem pedidos nesta página.</p>}
          {(page > 1 || privacy.requests.length > 25) && <nav aria-label="Páginas de pedidos">
            {page > 1 && <Link href={`?pagina=${page - 1}`}>Anterior</Link>}
            {" "}Página {page}{" "}
            {privacy.requests.length > 25 && page < 401 && <Link href={`?pagina=${page + 1}`}>Seguinte</Link>}
          </nav>}
        </section>
      </>}
    </main>
    <Footer />
  </>;
}
