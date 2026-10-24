"use client";
import { useState } from "react";
import Link from "next/link";
import { Icon } from "./icon";
export function Checkout({
  plan,
  annual,
}: {
  plan: "pro" | "ultra";
  annual: boolean;
}) {
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const title = plan === "pro" ? "Pro" : "Ultra";
  const price =
    plan === "pro" ? (annual ? "47,88" : "5,00") : annual ? "95,88" : "10,00";
  return (
    <>
      <Link href="/planos" className="back-link">
        ← Voltar aos planos
      </Link>
      <div className="page-heading">
        <div>
          <h1>
            {complete
              ? "Mais espaço para os seus projetos."
              : "Experimentar a subscrição"}
          </h1>
          <p aria-live="polite">
            {complete
              ? "O seu plano de demonstração está pronto."
              : "Está a um passo de dar mais espaço aos seus projetos."}
          </p>
        </div>
      </div>
      <div className="checkout-grid">
        <section className="panel checkout-info">
          <span className="large-icon">
            <Icon name={complete ? "check" : "layers"} size={40} />
          </span>
          <p className="eyebrow">ORBI {title.toUpperCase()} · DEMONSTRAÇÃO</p>
          <h2>
            {complete
              ? "Tudo pronto para começar."
              : "O próximo passo começa aqui."}
          </h2>
          <p>
            Experimente a organização por projetos, as categorias personalizadas
            e as tarefas recorrentes.
          </p>
          <div className="notice">
            Não é necessário cartão. Esta simulação não cria uma subscrição, não
            faz cobranças e guarda a escolha apenas neste navegador.
          </div>
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          {complete ? (
            <Link className="btn" href="/app">
              Ir para a minha Orbi <Icon name="arrow" />
            </Link>
          ) : (
            <button
              className="btn"
              onClick={() => {
                try {
                  localStorage.setItem("orbi:prototype:plan", plan);
                  setError("");
                  setComplete(true);
                } catch {
                  setError(
                    "Não foi possível guardar a escolha neste navegador. Verifique o armazenamento e tente novamente.",
                  );
                }
              }}
            >
              Ativar demonstração <Icon name="arrow" />
            </button>
          )}
        </section>
        <aside className="panel order-summary">
          <h2>Resumo da subscrição</h2>
          <div className="summary-plan">
            <strong>Orbi {title}</strong>
            <span className="tag personal">{annual ? "Anual" : "Mensal"}</span>
            <Link href="/planos">Alterar plano</Link>
          </div>
          {[
            "Projetos e listas",
            "Categorias personalizadas",
            "Tarefas recorrentes",
          ].map((x) => (
            <p key={x} className="check-line">
              <Icon name="check" />
              {x}
            </p>
          ))}
          <div className="summary-line">
            <span>Preço de referência {annual ? "anual" : "mensal"}</span>
            <span>{price} €</span>
          </div>
          <div className="summary-total">
            <span>Total a pagar hoje</span>
            <strong>0,00 €</strong>
          </div>
          <p className="muted">Protótipo gratuito · sem cobrança</p>
          <div className="lime-note">
            <Icon name="check" size={16} />
            Sem dados de pagamento
          </div>
        </aside>
      </div>
    </>
  );
}
