import { redirect } from "next/navigation";
import { Header, Footer } from "@/components/site-shell";
import { Checkout } from "@/components/checkout";
import { planFromQuery } from "@/lib/plans";
import { loadSubscription } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import "../../checkout.css";

export const metadata = { title: "Confirmar plano", robots: { index: false } };
export default async function Payment({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { plano, periodo, estado } = await searchParams;
  const selection = planFromQuery(plano, periodo);
  if (!selection) redirect("/planos");

  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  const subscription = client && user ? await loadSubscription(client, user.id) : null;
  return (
    <>
      <Header />
      <main id="conteudo" className="container checkout-page">
        <Checkout selection={selection} subscription={subscription} accountEmail={user ? user.email ?? "" : null}
          accountId={user?.id ?? null} configured={!!client} feedback={estado} />
      </main>
      <Footer />
    </>
  );
}
