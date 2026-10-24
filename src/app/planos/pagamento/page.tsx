import { Header, Footer } from "@/components/site-shell";
import { Checkout } from "@/components/checkout";
import "../../checkout.css";
export const metadata = { title: "Experimentar plano" };
export default async function Payment({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const p = await searchParams;
  return (
    <>
      <Header />
      <main id="conteudo" className="container checkout-page">
        <Checkout
          plan={p.plano === "ultra" ? "ultra" : "pro"}
          annual={p.periodo !== "mensal"}
        />
      </main>
      <Footer />
    </>
  );
}
