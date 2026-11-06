import Link from "next/link";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import "./team.css";

export const metadata = { title: "Projetos partilhados", robots: { index: false, follow: false } };

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  return <div className="container team-shell">
    <header className="team-header">
      <Brand />
      <nav aria-label="Espaços Orbi">
        <Link href="/app">A minha Orbi</Link>
        <Link href="/app/partilhados" prefetch={false}>Projetos partilhados</Link>
      </nav>
      <ThemeToggle />
    </header>
    <main id="conteudo">{children}</main>
  </div>;
}
