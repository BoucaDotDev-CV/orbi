"use client";
import { useState } from "react";
import Link from "next/link";
import { Icon } from "./icon";
export function LandingPreview() {
  const [done, setDone] = useState([true, true, false]);
  const [filter, setFilter] = useState("Todas");
  const rows = [
    ["Preparar apresentação", "Trabalho", "work", "high"],
    ["Rever apontamentos", "Estudos", "study", "medium"],
    ["Planear a semana", "Pessoal", "personal", "low"],
  ];
  return (
    <div className="landing-preview">
      <div className="preview-heading">
        <h2>O meu dia</h2>
        <Link href="/app" className="btn small">
          <Icon name="plus" size={15} />
          Nova tarefa
        </Link>
      </div>
      <div className="tabs" role="group" aria-label="Filtrar exemplo">
        {["Todas", "Em curso", "Concluídas"].map((x) => (
          <button
            key={x}
            onClick={() => setFilter(x)}
            aria-pressed={filter === x}
            className={filter === x ? "active" : ""}
          >
            {x}
          </button>
        ))}
      </div>
      <div className="preview-rows">
        {rows.map(
          ([title, cat, color, priority], i) =>
            (filter === "Todas" ||
              (filter === "Concluídas" ? done[i] : !done[i])) && (
              <div key={title} className="preview-row">
                <label>
                  <input
                    type="checkbox"
                    checked={done[i]}
                    onChange={() =>
                      setDone(done.map((v, j) => (j === i ? !v : v)))
                    }
                  />
                  <span>{title}</span>
                </label>
                <span className={`priority-dot ${priority}`} />
                <span className={`tag ${color}`}>{cat}</span>
                <Link
                  href="/app"
                  aria-label={`Abrir ${title}`}
                  className="ellipsis"
                >
                  ···
                </Link>
              </div>
            ),
        )}
      </div>
      <div className="progress-label">
        <span>Progresso de hoje</span>
        <span>{done.filter(Boolean).length} de 3 tarefas</span>
      </div>
      <progress
        aria-label="Tarefas concluídas no exemplo"
        max="3"
        value={done.filter(Boolean).length}
      />
      <div className="floating-note">
        <span className="tiny-check">
          <Icon name="check" size={15} />
        </span>
        Um passo de cada vez.
      </div>
    </div>
  );
}
