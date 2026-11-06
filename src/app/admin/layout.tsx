import Link from "next/link";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { adminAreas, adminSession, hasRole } from "@/lib/admin";
import "./admin.css";

export const metadata = { title: "Administração", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { roles } = await adminSession();
  return (
    <div className="admin-shell">
      <header className="admin-header">
        <Brand />
        <p className="eyebrow">Administração</p>
        <div className="admin-header-actions"><Link href="/app">A minha Orbi</Link><ThemeToggle /></div>
      </header>
      <nav aria-label="Administração" className="admin-navigation">
        <Link href="/admin" prefetch={false}>Visão geral</Link>
        {Object.entries(adminAreas).filter(([, area]) => hasRole(roles, area.role)).map(([path, area]) => (
          <Link key={path} href={`/admin/${path}`} prefetch={false}>{area.label}</Link>
        ))}
      </nav>
      <main id="conteudo" className="admin-main">{children}</main>
    </div>
  );
}
