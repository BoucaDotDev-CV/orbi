"use client";
import { useState } from "react";
import {
  taskInput,
  defaultCategories,
  type Task,
  type TaskInput,
  type Project,
} from "@/lib/tasks";
import { Modal } from "./modal";
import { Icon } from "./icon";
export function TaskEditor({
  task,
  projects,
  categories,
  onClose,
  onSave,
  busy,
  saveError,
  defaultDate,
  projectId,
}: {
  task: Task | null;
  projects: Project[];
  categories: string[];
  onClose: () => void;
  onSave: (input: TaskInput) => Promise<boolean>;
  busy: boolean;
  saveError: string;
  defaultDate: string;
  projectId: string | null;
}) {
  const [checklist, setChecklist] = useState(task?.checklist ?? []);
  const [checkTitle, setCheckTitle] = useState("");
  const [error, setError] = useState("");
  const categoryOptions = Array.from(
    new Set([
      ...defaultCategories,
      ...categories,
      ...(task ? [task.category] : []),
    ]),
  );
  return (
    <Modal title={task ? "Editar tarefa" : "Uma nova tarefa"} onClose={onClose}>
      <form
        className="task-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const input = taskInput.safeParse({
            title: f.get("title"),
            notes: f.get("notes"),
            category: f.get("category"),
            priority: f.get("priority"),
            status: task?.status ?? "todo",
            due_date: f.get("due_date") || null,
            project_id: f.get("project_id") || null,
            recurrence: f.get("recurrence"),
            checklist,
          });
          if (!input.success) {
            setError(input.error.issues[0].message);
            return;
          }
          setError("");
          if (await onSave(input.data)) onClose();
        }}
      >
        <label>
          O que precisa de fazer?
          <input
            name="title"
            defaultValue={task?.title}
            placeholder="Ex.: Preparar a apresentação"
            required
            maxLength={160}
            data-initial-focus
          />
        </label>
        <div className="form-grid">
          <label>
            Categoria
            <select name="category" defaultValue={task?.category ?? "Trabalho"}>
              {categoryOptions.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Prioridade
            <select name="priority" defaultValue={task?.priority ?? "medium"}>
              <option value="high">Alta</option>
              <option value="medium">Média</option>
              <option value="low">Baixa</option>
            </select>
          </label>
          <label>
            Data-limite
            <input
              type="date"
              name="due_date"
              defaultValue={task?.due_date ?? defaultDate}
            />
          </label>
          <label>
            Projeto
            <select
              name="project_id"
              defaultValue={task?.project_id ?? projectId ?? ""}
            >
              <option value="">Lista geral</option>
              {projects.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Repetir
          <select name="recurrence" defaultValue={task?.recurrence ?? "none"}>
            <option value="none">Não repetir</option>
            <option value="daily">Todos os dias</option>
            <option value="weekly">Todas as semanas</option>
          </select>
        </label>
        <p className="field-hint">
          Ao concluir uma tarefa recorrente, é criada a próxima ocorrência.
        </p>
        <label>
          Notas
          <textarea
            name="notes"
            defaultValue={task?.notes}
            placeholder="Um detalhe para mais tarde…"
            maxLength={3000}
            rows={3}
          />
        </label>
        <fieldset className="checklist-editor">
          <legend>
            Pequenos passos <span className="muted">(opcional)</span>
          </legend>
          {checklist.map((item) => (
            <div className="checklist-item" key={item.id}>
              <label>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={(e) =>
                    setChecklist(
                      checklist.map((c) =>
                        c.id === item.id ? { ...c, done: e.target.checked } : c,
                      ),
                    )
                  }
                />
                {item.title}
              </label>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remover ${item.title}`}
                onClick={() =>
                  setChecklist(checklist.filter((c) => c.id !== item.id))
                }
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
          <div className="inline-form">
            <input
              value={checkTitle}
              onChange={(e) => setCheckTitle(e.target.value)}
              placeholder="Adicionar um passo"
              maxLength={160}
              aria-label="Novo passo"
            />
            <button
              type="button"
              className="btn secondary small"
              disabled={!checkTitle.trim() || checklist.length >= 30}
              onClick={() => {
                setChecklist([
                  ...checklist,
                  {
                    id: crypto.randomUUID(),
                    title: checkTitle.trim(),
                    done: false,
                  },
                ]);
                setCheckTitle("");
              }}
            >
              Adicionar
            </button>
          </div>
        </fieldset>
        {(error || saveError) && (
          <p className="error-message" role="alert">
            {error || saveError}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "A guardar…" : task ? "Guardar alterações" : "Criar tarefa"}
            <Icon name="check" size={17} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
