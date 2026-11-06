"use client";
import { useState } from "react";
import Link from "next/link";
import { checkoutPath, euro, planNames, planPrices } from "@/lib/plans";
import { Icon } from "./icon";
const features = [
  ["Criar, editar e concluir tarefas", "Até 500", "Até 500"],
  ["Prioridades e datas-limite", "Incluídas", "Incluídas"],
  ["Categorias", "Trabalho, Estudos e Pessoal", "Categorias personalizadas"],
  ["Calendário", "Vista mensal", "Vistas mensal e agenda"],
  ["Projetos", "Uma lista geral", "Vários projetos e listas"],
  ["Quadro de tarefas", "—", "Kanban pessoal"],
  ["Subtarefas e checklists", "—", "Incluídas"],
  ["Tarefas recorrentes", "—", "Repetição diária e semanal"],
  ["Armazenamento", "Neste navegador", "Sincronização entre dispositivos"],
  ["Progresso", "Resumo diário", "Estatísticas de progresso"],
  [
    "Cópias de segurança",
    "Exportação e importação manual",
    "Exportação e importação manual",
  ],
];
export function Pricing() {
  const [annual, setAnnual] = useState(true);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ESPAÇO PARA O QUE IMPORTA</p>
          <h1>Um plano para o seu ritmo.</h1>
          <p>Comece com o essencial. Cresça com os seus projetos.</p>
        </div>
        <div className="segmented" role="group" aria-label="Período de faturação">
          <button
            className={annual ? "active" : ""}
            aria-pressed={annual}
            onClick={() => setAnnual(true)}
          >
            Anualmente <span>−20%</span>
          </button>
          <button
            className={!annual ? "active" : ""}
            aria-pressed={!annual}
            onClick={() => setAnnual(false)}
          >
            Mensalmente
          </button>
        </div>
      </div>
      <div className="notice">
        Este é um protótipo. Os planos são demonstrativos e não existem
        cobranças. As funcionalidades de colaboração do Ultra são uma proposta
        futura.
      </div>
      <div className="pricing-grid">
        {(["basic", "pro", "ultra"] as const).map((plan, i) => (
          <article
            className={`pricing-card ${i === 1 ? "featured" : ""}`}
            key={plan}
          >
            {i === 1 && <span className="popular">MAIS ESPAÇO PARA CRIAR</span>}
            <h2>{planNames[plan]}</h2>
            <p className="plan-desc">
              {
                [
                  "Tudo o que precisa para organizar o seu dia.",
                  "Mais controlo para dar espaço aos seus projetos.",
                  "Mais colaboração para levar os projetos mais longe.",
                ][i]
              }
            </p>
            <div className="price">
              {euro(plan === "basic" ? 0 : annual ? planPrices[plan].annual / 12 : planPrices[plan].monthly)}
              <span>/ mês</span>
              {annual && plan !== "basic" && <del>{euro(planPrices[plan].monthly)}</del>}
            </div>
            <p className="billing-caption">
              {i === 0
                ? "Gratuito, ao seu ritmo."
                : annual
                  ? `${euro(i === 1 ? planPrices.pro.annual : planPrices.ultra.annual)} de referência por ano.`
                  : "Preço de referência mensal."}
            </p>
            <Link
              className={`btn ${i === 1 ? "" : "secondary"}`}
              href={
                i === 0
                  ? "/app"
                  : checkoutPath({ plan: plan === "ultra" ? "ultra" : "pro", period: annual ? "annual" : "monthly" })
              }
            >
              {i === 0 ? "Começar gratuitamente" : "Experimentar o plano"}
              <Icon name="arrow" size={16} />
            </Link>
            {i < 2 ? (
              <dl className="feature-table">
                {features.map(([title, basic, pro]) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{i === 0 ? basic : pro}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="ultra-features">
                <p>Tudo o que está incluído no Pro, mais:</p>
                {[
                  "Projetos partilhados",
                  "Tarefas atribuídas a participantes",
                  "Comentários e menções",
                  "Anexos nas tarefas",
                  "Quadros Kanban partilhados",
                  "Automatizações e dependências",
                  "Relatórios de progresso do grupo",
                ].map((x) => (
                  <p key={x}>
                    <Icon name="check" size={16} />
                    {x}
                  </p>
                ))}
                <span className="muted">
                  A colaboração, os anexos e as automatizações ainda não estão
                  disponíveis neste protótipo.
                </span>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
