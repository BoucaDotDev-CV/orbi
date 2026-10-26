import Link from "next/link";
import "@/app/site.css";
import { Brand } from "./brand";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";
export function Header() {
  return (
    <header className="site-header container">
      <Brand />
      <nav aria-label="Navegação principal" className="site-nav">
        <Link href="/#produto">Produto</Link>
        <Link href="/#utilizacao">Utilização</Link>
        <Link href="/#perguntas">Perguntas e respostas</Link>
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
      <ThemeToggle />
      <MobileMenu />
    </header>
  );
}
export function Footer() {
  return (
    <footer className="site-footer container">
      <Brand />
      <nav aria-label="Produto">
        <Link href="/app">Aplicação</Link>
        <Link href="/#produto">Produto</Link>
        <Link href="/#utilizacao">Utilização</Link>
        <Link href="/#perguntas">Perguntas e respostas</Link>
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
