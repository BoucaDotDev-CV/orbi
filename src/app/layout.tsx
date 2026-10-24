import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "Orbi. — Menos caos. Mais foco.", template: "%s · Orbi." },
  description:
    "Tarefas, prioridades e prazos, num só lugar. Organize o dia e dê espaço ao que importa.",
  applicationName: "Orbi",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-PT">
      <head>
        <link
          rel="preload"
          href="/fonts/outfit.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/dm-sans.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <a className="skip-link" href="#conteudo">
          Saltar para o conteúdo
        </a>
        {children}
      </body>
    </html>
  );
}
