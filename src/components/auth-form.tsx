import Link from "next/link";
import { authenticate } from "@/app/auth/actions";
import { getAuthFeedback, type AuthMode } from "@/lib/auth-feedback";
import { AuthSubmit } from "./auth-submit";
export function AuthForm({
  mode,
  configured,
  feedbackCode,
}: {
  mode: AuthMode;
  configured: boolean;
  feedbackCode?: string | string[];
}) {
  const state = getAuthFeedback(feedbackCode);
  return (
    <form action={authenticate.bind(null, mode)} className="auth-form">
      {!configured && (
        <p className="notice">
          A ligação à conta estará disponível em breve. Já pode{" "}
          <Link href="/app">usar a Orbi sem conta</Link>.
        </p>
      )}
      {mode === "register" && (
        <label>
          Nome
          <input
            name="name"
            autoComplete="given-name"
            placeholder="Como lhe podemos chamar?"
            required
            maxLength={60}
          />
        </label>
      )}
      {mode !== "password" && (
        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            placeholder="nome@exemplo.pt"
            required
            maxLength={254}
          />
        </label>
      )}
      {mode !== "reset" && (
        <label>
          Palavra-passe
          <input
            type="password"
            name="password"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            minLength={10}
            maxLength={128}
            placeholder="Pelo menos 10 caracteres"
            required
          />
        </label>
      )}
      {mode === "login" && (
        <Link className="form-link" href="/recuperar">
          Esqueci-me da palavra-passe
        </Link>
      )}
      {mode === "register" && (
        <p className="muted">
          Ao criar a conta, aceita os{" "}
          <Link href="/termsAndConditions">termos do protótipo</Link> e a{" "}
          <Link href="/privacyPolicy">política de privacidade</Link>.
        </p>
      )}
      {state.error && (
        <p role="alert" className="error-message">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="success-message">
          {state.message}
        </p>
      )}
      <AuthSubmit mode={mode} configured={configured} />
      <p className="auth-switch">
        {mode === "login" ? (
          <>
            Ainda não tem conta? <Link href="/registar">Registe-se</Link>
          </>
        ) : mode === "register" ? (
          <>
            Já tem conta? <Link href="/entrar">Entrar</Link>
          </>
        ) : (
          <Link href="/entrar">Voltar ao início de sessão</Link>
        )}
      </p>
    </form>
  );
}
