import { notFound } from "next/navigation";
import { Header, Footer } from "@/components/site-shell";
import "../legal.css";
const pages: Record<string, { title: string; sections: [string, string][] }> = {
  cookies: {
    title: "Política de Cookies",
    sections: [
      [
        "O essencial para funcionar",
        "A Orbi usa armazenamento local para guardar as tarefas no modo sem conta e a preferência de tema claro ou escuro, e cookies de sessão quando entra na sua conta. Não incluímos publicidade, rastreadores ou serviços de análise de terceiros neste protótipo.",
      ],
      [
        "As suas escolhas",
        "Pode eliminar os dados locais nas definições do navegador. Antes de o fazer, exporte uma cópia das tarefas que quer manter. A limpeza do armazenamento remove as tarefas guardadas apenas neste navegador.",
      ],
    ],
  },
  privacyPolicy: {
    title: "Política de Privacidade",
    sections: [
      [
        "Os dados que utiliza",
        "Sem conta, as tarefas, projetos e categorias são guardados no seu navegador. Com conta, o email e os dados de organização são enviados à instância Supabase configurada pelo responsável deste protótipo. A Orbi não recolhe dados de pagamento.",
      ],
      [
        "Finalidade e acesso",
        "Os dados permitem autenticar a conta e guardar as suas tarefas. As políticas da base de dados restringem cada conta aos seus próprios dados. Não foram integrados serviços de publicidade ou análise de comportamento.",
      ],
      [
        "Antes da disponibilização pública",
        "A identificação e os contactos do responsável, os prazos de conservação, a base jurídica aplicável e os canais para exercício dos direitos devem ser definidos pelo operador antes de uma publicação pública.",
      ],
    ],
  },
  personalDataPolicy: {
    title: "Política de dados pessoais",
    sections: [
      [
        "Os seus dados, nas suas mãos",
        "A área «O seu espaço» permite exportar tarefas, projetos e categorias em JSON (JavaScript Object Notation, ou notação de objetos JavaScript), um formato de texto estruturado. Também pode editar e eliminar tarefas individualmente. Sem conta, a eliminação dos dados do navegador remove a cópia local.",
      ],
      [
        "Conta e pedidos relativos a dados",
        "O fluxo de eliminação integral da conta ainda não está implementado. Neste protótipo, o operador da instância Supabase deve tratar pedidos de acesso, retificação ou eliminação da conta. O canal de contacto deve ser definido antes de disponibilização pública.",
      ],
    ],
  },
  termsAndConditions: {
    title: "Termos e Condições",
    sections: [
      [
        "Um protótipo para experimentar",
        "A Orbi é um protótipo de organização pessoal. Os planos e o fluxo de subscrição são demonstrativos. Não é celebrado um contrato de subscrição paga nem é feita qualquer cobrança.",
      ],
      [
        "Funcionalidades disponíveis",
        "As funcionalidades variam consoante o plano. Nos projetos partilhados do Ultra, os participantes autorizados podem colaborar com tarefas, comentários, menções, anexos privados, dependências e automatizações de grupo. Guarde cópias dos dados importantes.",
      ],
      [
        "Disponibilidade",
        "O funcionamento da sincronização depende da configuração e disponibilidade da instância Supabase do operador. Este texto descreve o protótipo e deve ser revisto para refletir a entidade e as condições de uma eventual versão pública.",
      ],
    ],
  },
};
export function generateStaticParams() {
  return Object.keys(pages).map((legal) => ({ legal }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ legal: string }>;
}) {
  const { legal } = await params;
  return {
    title: Object.hasOwn(pages, legal)
      ? pages[legal].title
      : "Página não encontrada",
  };
}
export default async function Page({
  params,
}: {
  params: Promise<{ legal: string }>;
}) {
  const { legal } = await params;
  if (!Object.hasOwn(pages, legal)) notFound();
  const page = pages[legal];
  return (
    <>
      <Header />
      <main id="conteudo" className="container legal-page">
        <p className="eyebrow">ORBI · INFORMAÇÃO DO PROTÓTIPO</p>
        <h1>{page.title}</h1>
        <div className="notice">
          Informação provisória sobre este protótipo. A versão para utilização
          pública depende da identificação do operador e da revisão destes
          textos.
        </div>
        {page.sections.map(([title, text]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </section>
        ))}
      </main>
      <Footer />
    </>
  );
}
