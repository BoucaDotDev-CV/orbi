"use client";
import { useRef } from "react";
import Link from "next/link";

export function MobileMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      className="mobile-menu"
      onKeyDown={(event) => {
        if (event.key === "Escape" && ref.current?.open) {
          event.preventDefault();
          ref.current.open = false;
          ref.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label="Menu de navegação">☰</summary>
      <nav
        aria-label="Navegação móvel"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a") && ref.current) {
            ref.current.open = false;
          }
        }}
      >
        <Link href="/#produto">Produto</Link>
        <Link href="/#utilizacao">Utilização</Link>
        <Link href="/planos">Planos</Link>
        <Link href="/entrar">Entrar</Link>
        <Link href="/registar">Registar</Link>
      </nav>
    </details>
  );
}
