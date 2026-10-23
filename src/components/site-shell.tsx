import Link from "next/link";
import { Brand } from "./brand";
export function Header() {
  return (
    <header className="site-header container">
      <Brand />
      <nav aria-label="Navegação principal" className="site-nav">
        <Link href="/#produto">Produto</Link>
        <Link href="/#utilizacao">Utilização</Link>
        <Link href="/#perguntas">Q&A</Link>
        <Link href="/planos">Planos</Link>
      </nav>
      <div className="header-actions">
        <Link href="/registar" className="btn small">
          Registar
        </Link>
        <Link href="/entrar" className="btn secondary small">
          Entrar
        </Link>
      </div>
      <details className="mobile-menu">
        <summary aria-label="Abrir menu">☰</summary>
        <nav>
          <Link href="/#produto">Produto</Link>
          <Link href="/#utilizacao">Utilização</Link>
          <Link href="/planos">Planos</Link>
          <Link href="/entrar">Entrar</Link>
          <Link href="/registar">Registar</Link>
        </nav>
      </details>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="site-footer container">
      <Brand />
      <nav aria-label="Produto">
        <Link href="/app">App</Link>
        <Link href="/#produto">Produto</Link>
        <Link href="/#utilizacao">Utilização</Link>
        <Link href="/#perguntas">Q&A</Link>
        <Link href="/planos">Planos</Link>
      </nav>
      <nav aria-label="Informação legal">
        <Link href="/cookies">Política de Cookies</Link>
        <Link href="/privacyPolicy">Política de Privacidade</Link>
        <Link href="/personalDataPolicy">Política de dados pessoais</Link>
        <Link href="/termsAndConditions">Termos e Condições</Link>
        <a
          href="https://www.livroreclamacoes.pt/Inicio/"
          target="_blank"
          rel="noreferrer"
        >
          Livro de Reclamações ↗
        </a>
      </nav>
      <p className="footer-note">
        Menos caos. Mais foco.
        <br />
        <span>© {new Date().getFullYear()} Orbi · Protótipo</span>
      </p>
    </footer>
  );
}
