"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="conteudo" className="container error-page">
      <h1>Não foi possível abrir este espaço.</h1>
      <p>
        Verifique a ligação e tente novamente. As alterações já guardadas
        continuam disponíveis.
      </p>
      <button className="btn" onClick={reset}>
        Tentar novamente
      </button>
      <Link href="/" className="btn secondary">
        Voltar ao início
      </Link>
    </main>
  );
}
