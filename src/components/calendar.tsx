"use client";
import { useMemo, useState } from "react";
import { localDate, type Task } from "@/lib/tasks";
import { Icon } from "./icon";
export function Calendar({
  tasks,
  today,
  selected,
  onSelect,
}: {
  tasks: Task[];
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const [month, setMonth] = useState(
    () => new Date(`${today.slice(0, 7)}-01T12:00:00`),
  );
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const dates = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const tasksByDate = useMemo(() => {
    const groups = new Map<string, Task[]>();
    for (const task of tasks) {
      if (!task.due_date) continue;
      const group = groups.get(task.due_date);
      if (group) group.push(task);
      else groups.set(task.due_date, [task]);
    }
    return groups;
  }, [tasks]);
  return (
    <div className="calendar panel">
      <div className="calendar-toolbar">
        <h2 aria-live="polite" aria-atomic="true">
          {month.toLocaleDateString("pt-PT", {
            month: "long",
            year: "numeric",
          })}
        </h2>
        <div>
          <button
            className="icon-button"
            aria-label="Mês anterior"
            onClick={() =>
              setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
            }
          >
            <span className="rotate">
              <Icon name="chevron" size={18} />
            </span>
          </button>
          <button
            className="btn secondary small"
            onClick={() => {
              setMonth(new Date(`${today.slice(0, 7)}-01T12:00:00`));
              onSelect(today);
            }}
          >
            Hoje
          </button>
          <button
            className="icon-button"
            aria-label="Mês seguinte"
            onClick={() =>
              setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
            }
          >
            <Icon name="chevron" size={18} />
          </button>
        </div>
      </div>
      <label className="calendar-date-picker">
        Escolher data
        <input type="date" value={selected ?? ""} onChange={(event) => {
          const value = event.target.value;
          if (!value) return;
          onSelect(value);
          setMonth(new Date(`${value.slice(0, 7)}-01T12:00:00`));
        }} />
      </label>
      <div className="calendar-grid">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((x) => (
          <span key={x} className="weekday">
            {x}
          </span>
        ))}
        {dates.map((d) => {
          const iso = localDate(d);
          const items = tasksByDate.get(iso) ?? [];
          const dateId = `calendar-${iso}`;
          return (
            <button
              key={iso}
              onClick={() => onSelect(iso)}
              className={`calendar-day ${d.getMonth() !== month.getMonth() ? "outside" : ""} ${iso === today ? "is-today" : ""} ${selected === iso ? "selected" : ""}`}
              aria-describedby={`${dateId}-description`}
              aria-current={iso === today ? "date" : undefined}
              aria-pressed={selected === iso}
            >
              <span>{d.getDate()}</span>
              <div className="day-dots">
                {items.slice(0, 3).map((t) => (
                  <i
                    className={`priority-dot ${t.status === "done" ? "low" : t.priority}`}
                    key={t.id}
                  />
                ))}
              </div>
              <div className="day-titles">
                {items.slice(0, 2).map((t) => (
                  <small
                    key={t.id}
                    className={t.status === "done" ? "completed" : ""}
                  >
                    {t.title}
                  </small>
                ))}
                {items.length > 2 && <small>+{items.length - 2} tarefas</small>}
              </div>
              <span hidden className="sr-only" id={`${dateId}-description`}>
                {d.toLocaleDateString("pt-PT", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}, {items.length} {items.length === 1 ? "tarefa" : "tarefas"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
