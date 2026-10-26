"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { statusLabels, type Task } from "@/lib/tasks";

type Drag = { id: string; title: string; x: number; y: number; target: Task["status"] | null };

export function TaskBoard({ tasks, busy, onMove, renderTask }: {
  tasks: Task[];
  busy: boolean;
  onMove: (task: Task, status: Task["status"]) => Promise<void>;
  renderTask: (task: Task) => ReactNode;
}) {
  const board = useRef<HTMLDivElement>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const moving = useRef(false);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => () => cleanup.current?.(), []);

  function startDrag(event: PointerEvent<HTMLDivElement>, task: Task) {
    suppressClick.current = false;
    if (busy || moving.current || event.button !== 0 || !event.isPrimary) return;
    const target = event.target as HTMLElement;
    const handle = target.closest(".kanban-drag-handle");
    if (target.closest("input, select, label, a, button:not(.task-title):not(.kanban-drag-handle)")) return;
    // Leave touch scrolling available everywhere except the dedicated handle.
    if (event.pointerType !== "mouse" && !handle) return;
    cleanup.current?.();
    const card = event.currentTarget;
    const pointerId = event.pointerId;
    const origin = { x: event.clientX, y: event.clientY };
    let point = origin;
    let active = false;
    let destination: Task["status"] | null = null;
    let frame = 0;

    function locate() {
      const column = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-kanban-status]");
      destination = column && board.current?.contains(column)
        ? column.dataset.kanbanStatus as Task["status"] : null;
      setDrag({ id: task.id, title: task.title, ...point, target: destination });
    }
    function scroll() {
      const edge = 65;
      const delta = point.y < edge ? -12 : point.y > window.innerHeight - edge ? 12 : 0;
      if (delta) {
        window.scrollBy(0, delta);
        locate();
      }
      frame = requestAnimationFrame(scroll);
    }
    function move(next: globalThis.PointerEvent) {
      if (next.pointerId !== pointerId) return;
      point = { x: next.clientX, y: next.clientY };
      if (!active && Math.hypot(point.x - origin.x, point.y - origin.y) < 6) return;
      if (!active) {
        active = true;
        suppressClick.current = true;
        card.setPointerCapture(pointerId);
        frame = requestAnimationFrame(scroll);
      }
      next.preventDefault();
      locate();
    }
    function clear() {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", drop);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      if (card.hasPointerCapture(pointerId)) card.releasePointerCapture(pointerId);
      cleanup.current = null;
    }
    function cancel() {
      clear();
      setDrag(null);
    }
    function escape(key: KeyboardEvent) {
      if (key.key === "Escape") {
        key.preventDefault();
        cancel();
      }
    }
    function drop(next: globalThis.PointerEvent) {
      if (next.pointerId !== pointerId) return;
      if (active) {
        point = { x: next.clientX, y: next.clientY };
        locate();
      }
      clear();
      setDrag(null);
      if (!active || !destination || destination === task.status) return;
      moving.current = true;
      setSaving(true);
      void onMove(task, destination).finally(() => {
        moving.current = false;
        setSaving(false);
      });
    }
    document.addEventListener("pointermove", move, { passive: false });
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", cancel);
    document.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    cleanup.current = clear;
  }

  return (
    <>
      <p className="kanban-help" id="kanban-help">Arraste os cartões entre fases. No telemóvel, use a pega. Também pode usar o seletor de estado em cada cartão.</p>
      <div className="kanban-grid" ref={board} aria-describedby="kanban-help" aria-busy={busy || saving}>
        {Object.entries(statusLabels).map(([key, label]) => (
          <section
            className={`kanban-column${drag?.target === key ? " is-drop-target" : ""}`}
            data-kanban-status={key}
            aria-label={label}
            key={key}
          >
            <h2>
              <span className={`status-indicator ${key}`} />{label}
              <span>{tasks.filter((task) => task.status === key).length}</span>
            </h2>
            {tasks.filter((task) => task.status === key).map((task) => (
              <div
                className={`kanban-card${drag?.id === task.id ? " is-dragging" : ""}`}
                key={task.id}
                onPointerDown={(event) => startDrag(event, task)}
                onDragStart={(event) => event.preventDefault()}
                onClickCapture={(event) => {
                  if (!suppressClick.current) return;
                  suppressClick.current = false;
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                <button
                  type="button"
                  className="kanban-drag-handle"
                  aria-label={`Mover ${task.title}`}
                  aria-describedby="kanban-help"
                  disabled={busy || saving}
                  onClick={(event) => event.currentTarget.parentElement?.querySelector<HTMLSelectElement>(".status-select")?.focus()}
                >
                  <svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true" fill="currentColor">
                    {[5, 10, 15].map((y) => <g key={y}><circle cx="5" cy={y} r="1.5" /><circle cx="11" cy={y} r="1.5" /></g>)}
                  </svg>
                </button>
                {renderTask(task)}
              </div>
            ))}
            {!tasks.some((task) => task.status === key) && <p className="muted">Sem tarefas por aqui.</p>}
          </section>
        ))}
      </div>
      <span className="sr-only" role="status">{drag ? `A mover ${drag.title}.${drag.target ? ` Destino: ${statusLabels[drag.target]}.` : ""} Prima Escape para cancelar.` : ""}</span>
      {drag && <div className="kanban-drag-preview" style={{ left: drag.x, top: drag.y }} aria-hidden="true">{drag.title}</div>}
    </>
  );
}
