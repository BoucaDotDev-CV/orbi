import Link from "next/link";
export default function NotFound() {
  return (
    <main id="conteudo" className="container error-page">
      <p className="eyebrow">404</p>
      <h1>Esta página saiu da lista.</h1>
      <p>Vamos voltar ao que importa?</p>
      <Link className="btn" href="/">
        Voltar ao início
      </Link>
    </main>
  );
}
