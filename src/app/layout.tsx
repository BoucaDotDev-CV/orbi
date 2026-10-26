import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { themeScript } from "@/lib/theme";

const outfit = localFont({
  src: "../../public/fonts/outfit.woff2",
  variable: "--font-outfit",
  weight: "400 800",
  // Keep the first readable frame on slow links instead of swapping text later.
  display: "optional",
});
const dmSans = localFont({
  src: "../../public/fonts/dm-sans.woff2",
  variable: "--font-dm-sans",
  weight: "400 700",
  display: "optional",
});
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
    <html lang="pt-PT" className={`${outfit.variable} ${dmSans.variable}`} data-theme="light" suppressHydrationWarning>
      <head>
        <script id="orbi-theme" dangerouslySetInnerHTML={{ __html: themeScript }} />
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
