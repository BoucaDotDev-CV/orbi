import Link from "next/link";
import { Header, Footer } from "./site-shell";
import "@/app/auth.css";
import { AuthForm } from "./auth-form";
import { supabaseConfig } from "@/lib/supabase/config";
import { planFromQuery } from "@/lib/plans";
import { Icon } from "./icon";
import type { AuthMode, AuthSearchParams } from "@/lib/auth-feedback";

export async function AuthPage({
  mode,
  searchParams,
}: {
  mode: AuthMode;
  searchParams: AuthSearchParams;
}) {
  const { estado, plano, periodo } = await searchParams;
  const selection = mode === "login" || mode === "register" ? planFromQuery(plano, periodo) : null;
  const text = {
    login: ["Bom vê-lo por aqui.", "Entre e continue de onde ficou."],
    register: [
      "Dê espaço ao que importa.",
      "Crie a sua conta. O próximo passo é seu.",
    ],
    reset: [
      "Vamos recuperar o acesso.",
      "Enviaremos um link para o seu email.",
    ],
    password: ["Um novo começo.", "Escolha uma nova palavra-passe."],
  }[mode];
  return (
    <>
      <Header />
      <main id="conteudo" className="container auth-layout">
        <section className="auth-aside">
          <p className="eyebrow">MENOS CAOS. MAIS FOCO.</p>
          <h1>
            O dia já tem muito.
            <br />
            Organize o que
            <br />
            importa.
          </h1>
          <p>
            Um lugar para as ideias, os planos
            <br />e tudo o que vem a seguir.
          </p>
          <div className="auth-art">
            <span className="auth-orbit" />
            <div>
              <Icon name="check" size={30} />
              <span>Um passo de cada vez.</span>
            </div>
          </div>
          <Link href="/app" className="text-link">
            Prefere experimentar sem conta? <Icon name="arrow" size={16} />
          </Link>
        </section>
        <section className="panel auth-panel">
          <h2>{text[0]}</h2>
          <p>{text[1]}</p>
          <AuthForm
            mode={mode}
            configured={!!supabaseConfig()}
            feedbackCode={estado}
            selection={selection}
          />
        </section>
      </main>
      <Footer />
    </>
  );
}
