import { Header, Footer } from "@/components/site-shell";
import { Pricing } from "@/components/pricing";
import "../plans.css";
export const metadata = { title: "Planos" };
export default function Plans() {
  return (
    <>
      <Header />
      <main id="conteudo" className="container plans-page">
        <Pricing />
      </main>
      <Footer />
    </>
  );
}
