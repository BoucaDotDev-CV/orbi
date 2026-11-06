"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Brand } from "./brand";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { TaskEditor } from "./task-editor";
import { Calendar } from "./calendar";
import { TaskBoard } from "./task-board";
import { ThemeToggle } from "./theme-toggle";
import {
  backupSchema,
  completeTask,
  changedDetails,
  editTask,
  defaultCategories,
  deleteCategoryFromBackup,
  localDate,
  priorityLabels,
  sampleTasks,
  statusLabels,
  type Task,
  type TaskDetails,
  type Project,
  type Backup,
} from "@/lib/tasks";
import {
  subscribe,
  getSnapshot,
  getServerSnapshot,
  mutateGuest,
} from "@/lib/guest-store";
import {
  changeStatus,
  createCategory,
  createProject,
  deleteTask,
  deleteCategory,
  importBackup,
  saveTask,
} from "@/app/app/actions";
import { signOut } from "@/app/auth/actions";
import { planNames } from "@/lib/plans";
import type { Subscription } from "@/lib/subscriptions";
type Workspace = {
  user: { id: string; email: string; name: string } | null;
  subscription: Subscription | null;
  tasks: Task[];
  projects: Project[];
  categories: string[];
  error: string | null;
};
type View = "today" | "all" | "calendar" | "kanban" | "progress" | "settings";
const viewLabels = {
  today: "O meu dia",
  all: "Todas as tarefas",
  calendar: "Calendário",
  kanban: "Quadro de tarefas",
  progress: "O seu progresso",
  settings: "O seu espaço",
};
const mobileNavigationQuery = "(max-width: 740px)";
function subscribeMobileNavigation(listener: () => void) {
  const media = window.matchMedia(mobileNavigationQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
function mobileNavigationSnapshot() {
  return window.matchMedia(mobileNavigationQuery).matches;
}
function serverMobileNavigationSnapshot() {
  return false;
}
export function Dashboard({
  initial,
  serverToday,
  children,
}: {
  initial: Workspace;
  serverToday: string;
  children?: React.ReactNode;
}) {
  const basic = initial.subscription?.plan === "basic";
  const cloud = !!initial.user && !basic;
  const accountId = initial.user?.id;
  const router = useRouter();
  const raw = useSyncExternalStore(subscribe, () => getSnapshot(basic ? accountId : undefined), getServerSnapshot);
  const basicCopy = useSyncExternalStore(subscribe, () => accountId ? getSnapshot(accountId) : null, getServerSnapshot);
  useEffect(() => {
    if (!accountId) return;
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [accountId, router]);
  const today = useSyncExternalStore(
    subscribe,
    () => localDate(),
    () => serverToday,
  );
  const parsed = useMemo(() => {
    if (!raw) return null;
    try {
      return backupSchema.safeParse(JSON.parse(raw));
    } catch {
      return backupSchema.safeParse({});
    }
  }, [raw]);
  const [samples] = useState(() => sampleTasks(serverToday));
  const guest: Backup = parsed?.success
    ? parsed.data
    : {
        version: 1,
        tasks: parsed || basic ? [] : samples,
        projects: [],
        categories: [],
      };
  const workspace = cloud
    ? {
        version: 1 as const,
        tasks: initial.tasks,
        projects: initial.projects,
        categories: initial.categories,
      }
    : guest;
  const { tasks, projects } = workspace;
  const categories = Array.from(
    new Set([
      ...defaultCategories,
      ...workspace.categories,
      ...tasks.map((t) => t.category),
    ]),
  );
  const [view, setView] = useState<View>("today");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [category, setCategory] = useState("all");
  const [priority, setPriority] = useState("all");
  const [sort, setSort] = useState("date");
  const [date, setDate] = useState<string | null>(null);
  const [agenda, setAgenda] = useState(false);
  const [progressProject, setProgressProject] = useState("");
  const [progressPeriod, setProgressPeriod] = useState("");
  const [editing, setEditing] = useState<Task | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const createCategoryButton = useRef<HTMLButtonElement>(null);
  const categoryDeleted = useRef(false);
  const getCategoryReturnFocus = useCallback(
    () => categoryDeleted.current ? createCategoryButton.current : null,
    [],
  );
  const [creating, setCreating] = useState<"project" | "category" | null>(null);
  const [newName, setNewName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();
  const [navOpen, setNavOpen] = useState(false);
  const mobileNavigation = useSyncExternalStore(
    subscribeMobileNavigation,
    mobileNavigationSnapshot,
    serverMobileNavigationSnapshot,
  );
  const navigationRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mobileNavigation || !navOpen) return;
    const navigation = navigationRef.current;
    if (!navigation) return;
    const trigger = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    navigation.querySelector<HTMLButtonElement>(".sidebar-close")?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      // A task/project dialog opened from the menu owns its own keyboard cycle.
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setNavOpen(false);
      } else if (event.key === "Tab") {
        const controls = Array.from(
          navigation!.querySelectorAll<HTMLElement>(
            'a[href], button:not(:disabled), [tabindex="0"]',
          ),
        ).filter((element) => element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [mobileNavigation, navOpen]);
  useEffect(() => {
    if (cloud || basic || raw !== null) return;
    void mutateGuest((current) => current,
      { version: 1, tasks: samples, projects: [], categories: [] })
      .catch(() => { /* Keep the interface usable; writes report storage errors. */ });
  }, [basic, cloud, raw, samples]);
  const [pendingImport, setPendingImport] = useState<Backup | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const progressTasks = view === "progress" ? tasks.filter((task) => {
    if (progressProject && task.project_id !== progressProject) return false;
    if (!progressPeriod) return true;
    const start = new Date(`${today}T12:00:00`);
    start.setDate(start.getDate() - Number(progressPeriod) + 1);
    const firstDay = localDate(start);
    return task.created_at.slice(0, 10) >= firstDay || (task.completed_at?.slice(0, 10) ?? "") >= firstDay;
  }) : tasks;
  const counts = {
    total: progressTasks.length,
    done: progressTasks.filter((t) => t.status === "done").length,
    doing: progressTasks.filter((t) => t.status === "doing").length,
    overdue: progressTasks.filter(
      (t) => t.status !== "done" && t.due_date && t.due_date < today,
    ).length,
  };
  const dayTasks = tasks.filter((t) => t.due_date === today);
  const dayDone = dayTasks.filter((t) => t.status === "done").length;
  const filtered = tasks
    .filter(
      (t) =>
        (!projectId || t.project_id === projectId) &&
        (view !== "today" ||
          t.due_date === today ||
          (t.status !== "done" && !!t.due_date && t.due_date < today)) &&
        (view !== "calendar" || (agenda ? !!t.due_date : !date || t.due_date === date)) &&
        (filter === "all" || t.status === filter) &&
        (category === "all" || t.category === category) &&
        (priority === "all" || t.priority === priority) &&
        `${t.title} ${t.notes}`
          .toLocaleLowerCase("pt")
          .includes(search.toLocaleLowerCase("pt")),
    )
    .sort((a, b) =>
      sort === "priority"
        ? ["high", "medium", "low"].indexOf(a.priority) -
          ["high", "medium", "low"].indexOf(b.priority)
        : sort === "title"
          ? a.title.localeCompare(b.title, "pt")
          : (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
            b.created_at.localeCompare(a.created_at),
    );
  const [resultSummary, setResultSummary] = useState("");
  const resultCount = filtered.length;
  const resultContext = projectId ? projects.find((p) => p.id === projectId)?.name ?? "Projeto" : viewLabels[view];
  useEffect(() => {
    if (view === "settings" || view === "progress") return;
    const timer = window.setTimeout(() => setResultSummary(
      `${resultContext}: ${resultCount} ${resultCount === 1 ? "tarefa encontrada" : "tarefas encontradas"}.` +
      (search.trim() ? ` Pesquisa: ${search.trim()}.` : "") +
      (filter !== "all" ? ` Estado: ${statusLabels[filter as Task["status"]]}.` : "") +
      (category !== "all" ? ` Categoria: ${category}.` : "") +
      (priority !== "all" ? ` Prioridade: ${priorityLabels[priority as Task["priority"]]}.` : "") +
      (date ? ` Data: ${date}.` : ""),
    ), 350);
    return () => window.clearTimeout(timer);
  }, [resultCount, resultContext, search, filter, category, priority, date, view]);
  function notify(text: string) {
    setNotice(text);
    setError("");
  }
  async function store(update: (current: Backup) => Backup) {
    try {
      await mutateGuest(update, guest, basic ? accountId : undefined);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message :
        "Não foi possível guardar neste navegador. Verifique o espaço e as permissões de armazenamento.");
      return false;
    }
  }
  async function runCloud(
    action: () => Promise<{ ok: boolean; error?: string; message?: string }>,
    text: string,
  ) {
    let success = false;
    await new Promise<void>((resolve) =>
      startTransition(async () => {
        try {
          const result = await action();
          if (result.ok) {
            success = true;
            notify(result.message ?? text);
            router.refresh();
          } else setError(result.error ?? "Não foi possível guardar.");
        } catch {
          setError(
            "A ligação foi interrompida. Os campos foram preservados; tente novamente.",
          );
        } finally {
          resolve();
        }
      }),
    );
    return success;
  }
  async function save(input: TaskDetails) {
    if (cloud)
      return runCloud(
        () => saveTask(editing ? changedDetails(input, editing) : input, editing?.id, editing?.revision),
        "Tarefa guardada.",
      );
    const saved = await store((current) => {
      const now = new Date().toISOString();
      const next = editing
        ? editTask(current.tasks, input, editing)
        : [{ ...input, id: crypto.randomUUID(), revision: 0, status: "todo" as const,
            created_at: now, completed_at: null, recurrence_spawned: false }, ...current.tasks];
      if (next.length > 500) throw Error("O protótipo permite até 500 tarefas. Exporte e remova as que já não precisa.");
      return { ...current, tasks: next };
    });
    if (saved) notify("Tarefa guardada neste navegador.");
    return saved;
  }
  async function removeCategory(name: string) {
    if (categoryBusy) return;
    setCategoryBusy(true);
    try {
      const saved = cloud
        ? await runCloud(() => deleteCategory(name), "Categoria eliminada.")
        : await store((current) => deleteCategoryFromBackup(current, name));
      if (!saved) return;
      if (!cloud) notify("Categoria eliminada.");
      if (category === name) setCategory("all");
      categoryDeleted.current = true;
      setDeletingCategory(null);
    } finally {
      setCategoryBusy(false);
    }
  }
  async function setStatus(task: Task, status: Task["status"]) {
    if (cloud) {
      await runCloud(() => changeStatus(task.id, status), "Estado atualizado.");
      return;
    }
    if (await store((current) => {
      if (!current.tasks.some((t) => t.id === task.id)) throw Error("A tarefa já não está disponível.");
      const next = status === "done"
        ? completeTask(current.tasks, task.id)
        : current.tasks.map((t) => t.id === task.id
          ? { ...t, status, completed_at: null, revision: t.revision + 1 } : t);
      if (next.length > 500) throw Error("Exporte e remova tarefas antes de criar mais ocorrências.");
      return { ...current, tasks: next };
    })) notify(status === "done" ? "Mais uma tarefa concluída. Bom trabalho." : "Estado atualizado.");
  }
  function navigate(next: View, project: string | null = null) {
    setView(next);
    setProjectId(project);
    setFilter("all");
    setCategory("all");
    setPriority("all");
    setSearch("");
    setDate(null);
    setNavOpen(false);
  }
  function exportData() {
    const original = !cloud && parsed && !parsed.success && raw !== null;
    const blob = new Blob([original ? raw : JSON.stringify(workspace, null, 2)], {
      type: original ? "text/plain;charset=utf-8" : "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = original
      ? `orbi-armazenamento-original-${today}.txt`
      : `orbi-${today}.json`;
    link.click();
    URL.revokeObjectURL(url);
    notify(
      original
        ? "Dados originais exportados para recuperação. O armazenamento foi mantido."
        : "Cópia de segurança exportada.",
    );
  }
  async function readImport(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    if (selected.size > 750000) {
      setError("O ficheiro deve ter menos de 750 KB.");
      return;
    }
    try {
      const data = backupSchema.parse(JSON.parse(await selected.text()));
      const ids = new Set(data.projects.map((p) => p.id));
      if (data.tasks.some((t) => t.project_id && !ids.has(t.project_id)))
        throw Error();
      if (basic && (data.projects.length || data.categories.some((name) => !defaultCategories.includes(name))
        || data.tasks.some((task) => task.recurrence !== "none" || task.checklist.length || !defaultCategories.includes(task.category)))) {
        setError("Esta cópia tem dados do Pro ou Ultra. Guarde o ficheiro para o importar num desses planos.");
        return;
      }
      setPendingImport(data);
    } catch {
      setError(
        "Escolha um ficheiro JSON de cópia de segurança válido da Orbi.",
      );
    }
  }
  async function importData(backup: Backup) {
    if (cloud) {
      if (await runCloud(() => importBackup(backup), "Cópia importada."))
        setPendingImport(null);
      return;
    }
    let imported = 0;
    let skipped = 0;
    if (await store((current) => {
      const ids = new Set(current.tasks.map((t) => t.id));
      const projectIds = new Set(current.projects.map((p) => p.id));
      const added = backup.tasks.filter((t) => !ids.has(t.id));
      imported = added.length;
      skipped = backup.tasks.length - imported;
      return { version: 1,
        tasks: [...current.tasks, ...added.map((t) => ({ ...t, revision: 0 }))],
        projects: [...current.projects, ...backup.projects.filter((p) => !projectIds.has(p.id))],
        categories: Array.from(new Set([...current.categories, ...backup.categories])),
      };
    })) {
      notify(`Cópia importada: ${imported} tarefas importadas; ${skipped} já existentes. Os dados existentes foram mantidos.`);
      setPendingImport(null);
    }
  }
  const taskRow = (task: Task) => (
    <article
      key={task.id}
      className={`task-row ${task.status === "done" ? "is-done" : ""}`}
    >
      <label className="task-check">
      <input
        type="checkbox"
        checked={task.status === "done"}
        onChange={() =>
          setStatus(task, task.status === "done" ? "todo" : "done")
        }
        disabled={busy}
        aria-label={`${task.status === "done" ? "Reabrir" : "Concluir"} ${task.title}`}
      />
      </label>
      <button className="task-title" onClick={() => setEditing(task)}>
        <strong>{task.title}</strong>
        <span>
          {task.due_date ? (
            <time
              className={
                task.status !== "done" && task.due_date < today
                  ? "overdue-text"
                  : ""
              }
            >
              {task.due_date === today
                ? "Hoje"
                : new Date(`${task.due_date}T12:00:00`).toLocaleDateString(
                    "pt-PT",
                    { day: "numeric", month: "short" },
                  )}
            </time>
          ) : (
            "Sem prazo"
          )}
          {task.recurrence !== "none" && <Icon name="repeat" size={13} />}{" "}
          {task.checklist.length > 0 && (
            <span>
              {task.checklist.filter((c) => c.done).length}/
              {task.checklist.length} passos
            </span>
          )}
        </span>
      </button>
      <span
        className={`tag category-tag ${task.category === "Trabalho" ? "work" : task.category === "Estudos" ? "study" : "personal"}`}
      >
        {task.category}
      </span>
      <span className={`tag priority-tag ${task.priority}`}>
        <i />
        {priorityLabels[task.priority]}
      </span>
      <select
        className="status-select"
        value={task.status}
        onChange={(e) => setStatus(task, e.target.value as Task["status"])}
        disabled={busy}
        aria-label={`Estado de ${task.title}`}
      >
        {Object.entries(statusLabels).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <button
        className="icon-button delete-task"
        onClick={() => setDeleting(task)}
        aria-label={`Eliminar ${task.title}`}
      >
        <Icon name="trash" size={17} />
      </button>
    </article>
  );
  return (
    <div className="workspace">
      <aside
        ref={navigationRef}
        id="workspace-navigation"
        className={`sidebar ${navOpen ? "open" : ""}`}
        inert={mobileNavigation && !navOpen}
        role={mobileNavigation && navOpen ? "dialog" : undefined}
        aria-modal={mobileNavigation && navOpen ? true : undefined}
        aria-label="Navegação do espaço"
      >
        <div className="sidebar-brand">
          <Brand />
          <button
            className="icon-button sidebar-close"
            aria-label="Fechar menu"
            onClick={() => setNavOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <span className="workspace-label">O SEU ESPAÇO</span>
        <nav aria-label="Área de trabalho">
          {(
            [
              ["today", "sun"],
              ["all", "list"],
              ["calendar", "calendar"],
              ["kanban", "grid"],
              ["progress", "chart"],
            ] as const
          ).filter(([key]) => !basic || (key !== "kanban" && key !== "progress")).map(([key, icon]) => (
            <button
              key={key}
              className={view === key && !projectId ? "active" : ""}
              aria-current={view === key && !projectId ? "page" : undefined}
              onClick={() => navigate(key)}
            >
              <Icon name={icon} />
              {viewLabels[key]}
              {key === "today" && (
                <span className="nav-count">
                  {dayTasks.filter((t) => t.status !== "done").length}
                </span>
              )}
            </button>
          ))}
        </nav>
        {!basic && <>
        <div className="sidebar-section">
          <span>PROJETOS</span>
          <button
            className="icon-button"
            aria-label="Criar projeto"
            onClick={() => {
              setCreating("project");
              setNewName("");
            }}
          >
            <Icon name="plus" size={17} />
          </button>
        </div>
        <nav aria-label="Projetos">
          {projects.length ? (
            projects.map((p) => (
              <button
                key={p.id}
                onClick={() => navigate("all", p.id)}
                className={projectId === p.id ? "active" : ""}
              >
                <Icon name="folder" size={18} />
                <span className="truncate">{p.name}</span>
              </button>
            ))
          ) : (
            <p className="sidebar-hint">
              Um espaço para cada ideia.
              <button
                onClick={() => {
                  setCreating("project");
                  setNewName("");
                }}
              >
                Crie o primeiro projeto +
              </button>
            </p>
          )}
        </nav>
        </>}
        {initial.user && <nav aria-label="Colaboração">
          <Link className="settings-link" href="/app/partilhados" prefetch={false}>
            <Icon name="layers" /> Projetos partilhados
          </Link>
        </nav>}
        <div className="sidebar-bottom">
          <div className="sidebar-promo">
            <span className="eyebrow">UM PASSO DE CADA VEZ</span>
            <h3>
              Menos repetição.
              <br />
              Mais tempo para criar.
            </h3>
            <Link href={initial.user ? "/conta/plano" : "/planos"}>
              {initial.user ? "Gerir o meu plano" : "Conhecer os planos"} <Icon name="arrow" size={15} />
            </Link>
          </div>
          <button
            className={
              view === "settings" ? "settings-link active" : "settings-link"
            }
            onClick={() => navigate("settings")}
          >
            <span className="avatar">
              {(initial.user?.name || initial.user?.email || "V")
                .slice(0, 1)
                .toUpperCase()}
            </span>
            <span>
              {initial.user?.name || "O meu espaço"}
              <small>
                {cloud ? "Conta sincronizada" : basic ? "Básico · neste navegador" : "Visitante · neste navegador"}
              </small>
            </span>
          </button>
        </div>
      </aside>
      {navOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Fechar navegação"
          tabIndex={-1}
          onClick={() => setNavOpen(false)}
        />
      )}
      <div className="workspace-content" inert={mobileNavigation && navOpen}>
        <header className="workspace-header">
          <button
            className="icon-button mobile-nav-toggle"
            aria-label="Abrir navegação"
            aria-expanded={navOpen}
            aria-controls="workspace-navigation"
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <div className="breadcrumb">
            <span>O meu espaço</span>
            <Icon name="chevron" size={13} />
            <strong>
              {projectId
                ? projects.find((p) => p.id === projectId)?.name
                : viewLabels[view]}
            </strong>
          </div>
          <div className="workspace-header-actions">
            <div className="sync-state">
              <span className="status-dot" />
              {cloud ? "Sincronização ativa" : "Guardado no navegador"}
            </div>
            <ThemeToggle />
          </div>
        </header>
        <main id="conteudo" className="dashboard-main">
          {children}
          <div className="dashboard-heading">
            <div>
              <p className="eyebrow">
                {new Date(`${today}T12:00:00`).toLocaleDateString("pt-PT", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </p>
              <h1>
                {projectId
                  ? projects.find((p) => p.id === projectId)?.name
                  : viewLabels[view]}
                <span className="purple">.</span>
              </h1>
              <p>
                {view === "today"
                  ? "Um novo dia. Um passo de cada vez."
                  : view === "settings"
                    ? "As suas preferências e os seus dados, nas suas mãos."
                    : "Dê espaço ao que merece a sua atenção."}
              </p>
            </div>
            {view !== "settings" && (
              <button className="btn" onClick={() => setEditing(null)}>
                <Icon name="plus" size={18} />
                Nova tarefa
              </button>
            )}
          </div>
          {(error || initial.error) && (
            <div className="error-message" role="alert">
              {error || initial.error}
              <button
                className="text-link"
                onClick={() => {
                  setError("");
                  router.refresh();
                }}
              >
                Tentar novamente
              </button>
            </div>
          )}
          {parsed && !parsed.success && !cloud && (
            <div className="error-message" role="alert">
              <p>
                A cópia local está danificada. Exporte os dados originais antes
                de reparar o armazenamento.
              </p>
              <button className="btn secondary small" onClick={exportData}>
                Exportar dados originais
              </button>
            </div>
          )}
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {notice}
          </div>
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-search-status>
            {view !== "settings" && view !== "progress" ? resultSummary : ""}
          </div>
          {notice && (
            <div className="toast">
              <Icon name="check" size={16} />
              {notice}
              <button
                aria-label="Fechar aviso"
                className="icon-button"
                onClick={() => setNotice("")}
              >
                <Icon name="close" size={15} />
              </button>
            </div>
          )}
          {view === "settings" ? (
            <section className="settings-grid">
              <article className="panel">
                <Icon name="layers" size={28} />
                <h2>{initial.user ? "A sua conta" : "Comece ao seu ritmo."}</h2>
                <p>
                  {initial.user
                    ? initial.user.email
                    : "As suas tarefas ficam guardadas apenas neste navegador. Exporte uma cópia para as levar consigo."}
                </p>
                {basic && <p><Link href="/conta/arquivo">Consultar o arquivo da conta</Link></p>}
                {initial.user ? (
                  <form action={signOut}>
                    <button className="btn secondary">
                      <Icon name="logout" size={17} />
                      Terminar sessão
                    </button>
                  </form>
                ) : (
                  <Link href="/entrar" className="btn">
                    Entrar ou criar conta <Icon name="arrow" size={16} />
                  </Link>
                )}
              </article>
              <article className="panel">
                <h2>Cópias de segurança</h2>
                <p>
                  Exporte os seus dados ou junte uma cópia de outro dispositivo.
                  A importação mantém as tarefas existentes. O formato JSON
                  (JavaScript Object Notation, ou notação de objetos JavaScript)
                  guarda os dados num ficheiro de texto estruturado.
                </p>
                <div className="button-row">
                  <button className="btn secondary" onClick={exportData}>
                    <Icon name="download" size={17} />
                    Exportar JSON
                  </button>
                  <button
                    className="btn secondary"
                    onClick={() => file.current?.click()}
                  >
                    <Icon name="upload" size={17} />
                    Importar JSON
                  </button>
                </div>
                {cloud && raw && (
                  <button
                    className="text-link"
                    onClick={() => {
                      if (parsed?.success) setPendingImport(parsed.data);
                      else setError("A cópia local não é válida.");
                    }}
                  >
                    Importar tarefas deste navegador
                  </button>
                )}
              </article>
              {cloud && basicCopy && <article className="panel">
                <h2>Cópia local do Básico</h2>
                <p>Junte as tarefas que guardou neste navegador enquanto usava o Básico.</p>
                <button className="btn secondary" onClick={() => {
                  try {
                    setPendingImport(backupSchema.parse(JSON.parse(basicCopy)));
                  } catch {
                    setError("A cópia local do Básico não é válida.");
                  }
                }}>Importar cópia do Básico</button>
              </article>}
              {!basic && <article className="panel">
                <h2>Categorias personalizadas</h2>
                <p>Só pode eliminar categorias sem tarefas associadas. As tarefas concluídas também contam.</p>
                <div className="category-chips" role="group" aria-label="Categorias base">
                  {defaultCategories.map((c) => (
                    <span className="tag personal" key={c}>
                      {c}
                    </span>
                  ))}
                </div>
                <p className="muted">As categorias base são fixas.</p>
                <ul className="category-list" aria-label="Categorias personalizadas">
                  {categories.filter((name) => !defaultCategories.includes(name)).map((name, index) => {
                    const count = tasks.filter((task) => task.category === name).length;
                    return (
                      <li key={name}>
                        <div>
                          <strong>{name}</strong>
                          <span id={`category-usage-${index}`}>
                            {count} {count === 1 ? "tarefa associada" : "tarefas associadas"}
                            {count > 0 ? " · Não pode ser eliminada" : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-button delete-category"
                          aria-label={`Eliminar categoria ${name}`}
                          aria-describedby={`category-usage-${index}`}
                          disabled={busy || categoryBusy || count > 0 || (cloud && !!initial.error)}
                          onClick={() => {
                            categoryDeleted.current = false;
                            setError("");
                            setDeletingCategory(name);
                          }}
                        >
                          <Icon name="trash" size={18} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!categories.some((name) => !defaultCategories.includes(name)) && (
                  <p>Ainda não tem categorias personalizadas.</p>
                )}
                <button
                  ref={createCategoryButton}
                  className="btn secondary"
                  onClick={() => {
                    setCreating("category");
                    setNewName("");
                  }}
                >
                  <Icon name="plus" size={17} />
                  Criar categoria
                </button>
              </article>}
              <article className="panel">
                <h2>O seu plano</h2>
                <p>
                  {initial.subscription
                    ? `Orbi ${planNames[initial.subscription.plan]}${initial.subscription.courtesy ? " de cortesia" : ""} · sem cobrança`
                    : "Experimente a Orbi neste navegador ou entre para gerir o plano da sua conta."}
                </p>
                <Link href={initial.user ? "/conta/plano" : "/planos"} className="btn secondary">
                  {initial.user ? "Gerir o meu plano" : "Explorar planos"} <Icon name="arrow" size={16} />
                </Link>
              </article>
            </section>
          ) : view === "progress" ? (
            <>
              <div className="filter-row">
                <select aria-label="Filtrar progresso por período" value={progressPeriod} onChange={(event) => setProgressPeriod(event.target.value)}>
                  <option value="">Desde o início</option>
                  <option value="7">Últimos 7 dias</option>
                  <option value="30">Últimos 30 dias</option>
                </select>
                <select aria-label="Filtrar progresso por projeto" value={progressProject} onChange={(event) => setProgressProject(event.target.value)}>
                  <option value="">Todos os projetos</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
              </div>
              {progressPeriod && <p className="muted">Tarefas criadas ou concluídas no período selecionado.</p>}
              <div className="stats-grid">
                {[
                  [progressPeriod ? "Tarefas no período" : "Tarefas criadas", counts.total, "list"],
                  ["Concluídas", counts.done, "check"],
                  ["Em curso", counts.doing, "clock"],
                  ["Em atraso", counts.overdue, "calendar"],
                ].map(([label, value, icon]) => (
                  <article className="panel stat-card" key={label}>
                    <Icon
                      name={icon as "list" | "check" | "clock" | "calendar"}
                    />
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </article>
                ))}
              </div>
              <div className="progress-grid">
                <article className="panel progress-panel">
                  <h2>Cada passo conta.</h2>
                  <div
                    className="progress-ring"
                    style={
                      {
                        "--progress": `${counts.total ? (counts.done / counts.total) * 100 : 0}%`,
                      } as React.CSSProperties
                    }
                  >
                    <div>
                      <strong>
                        {counts.total
                          ? Math.round((counts.done / counts.total) * 100)
                          : 0}
                        %
                      </strong>
                      <span>concluído</span>
                    </div>
                  </div>
                  <p>
                    {counts.done} de {counts.total} tarefas concluídas
                  </p>
                </article>
                <article className="panel">
                  <h2>Por categoria</h2>
                  {categories.map((c) => {
                    const group = progressTasks.filter((t) => t.category === c);
                    const done = group.filter(
                      (t) => t.status === "done",
                    ).length;
                    return (
                      <div className="category-progress" key={c}>
                        <div>
                          <span>{c}</span>
                          <small>
                            {done}/{group.length}
                          </small>
                        </div>
                        <progress
                          aria-label={`Tarefas concluídas em ${c}`}
                          max={group.length || 1}
                          value={done}
                        />
                      </div>
                    );
                  })}
                </article>
              </div>
            </>
          ) : (
            <>
              {view === "today" && (
                <div className="day-overview">
                  <article className="daily-progress panel">
                    <div>
                      <span className="eyebrow">PROGRESSO DE HOJE</span>
                      <h2>
                        {dayDone === dayTasks.length && dayTasks.length > 0
                          ? "Tudo feito. Respire fundo."
                          : "O seu foco faz a diferença."}
                      </h2>
                      <p>
                        {dayDone} de {dayTasks.length} tarefas concluídas
                      </p>
                      <progress
                        aria-label="Tarefas concluídas hoje"
                        max={dayTasks.length || 1}
                        value={dayDone}
                      />
                    </div>
                    <span className="progress-medallion">
                      {dayTasks.length
                        ? Math.round((dayDone / dayTasks.length) * 100)
                        : 0}
                      <small>%</small>
                    </span>
                  </article>
                  <article className="focus-note">
                    <Icon name="sun" size={26} />
                    <p>
                      Nem tudo precisa
                      <br />
                      de ser para hoje.
                    </p>
                    <span>Escolha o que importa.</span>
                  </article>
                </div>
              )}
              <section className="task-section" aria-label="Gestão de tarefas">
                <div className="task-toolbar">
                  <div className="tabs" role="group" aria-label="Filtrar tarefas por estado">
                    {[
                      ["all", "Todas"],
                      ["todo", "Por fazer"],
                      ["doing", "Em curso"],
                      ["done", "Concluídas"],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        className={filter === key ? "active" : ""}
                        aria-pressed={filter === key}
                        onClick={() => setFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="toolbar-right">
                    <label className="search-field">
                      <Icon name="search" size={17} />
                      <input
                        aria-label="Pesquisar tarefas"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Pesquisar tarefas…"
                      />
                    </label>
                  </div>
                </div>
                <div className="filter-row">
                  <select
                    aria-label="Filtrar categoria"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="all">Todas as categorias</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Filtrar prioridade"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="all">Todas as prioridades</option>
                    {Object.entries(priorityLabels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Ordenar tarefas"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="date">Ordenar por prazo</option>
                    <option value="priority">Ordenar por prioridade</option>
                    <option value="title">Ordenar por nome</option>
                  </select>
                  <span>
                    {filtered.length}{" "}
                    {filtered.length === 1 ? "tarefa" : "tarefas"}
                  </span>
                </div>
                {view === "calendar" && cloud && (
                  <div className="tabs" role="group" aria-label="Vista do calendário">
                    <button type="button" aria-pressed={!agenda} className={!agenda ? "active" : ""} onClick={() => setAgenda(false)}>Mensal</button>
                    <button type="button" aria-pressed={agenda} className={agenda ? "active" : ""} onClick={() => { setAgenda(true); setDate(null); setSort("date"); }}>Agenda</button>
                  </div>
                )}
                {view === "calendar" && !agenda && (
                  <Calendar
                    tasks={tasks.filter(
                      (t) =>
                        (!projectId || t.project_id === projectId) &&
                        (filter === "all" || t.status === filter) &&
                        (category === "all" || t.category === category) &&
                        (priority === "all" || t.priority === priority) &&
                        `${t.title} ${t.notes}`
                          .toLocaleLowerCase("pt")
                          .includes(search.toLocaleLowerCase("pt")),
                    )}
                    today={today}
                    selected={date}
                    onSelect={setDate}
                  />
                )}
                {view === "calendar" && (
                  <div className="calendar-list-heading">
                    <h2>
                      {agenda ? "Agenda" : date
                        ? new Date(`${date}T12:00:00`).toLocaleDateString(
                            "pt-PT",
                            { day: "numeric", month: "long" },
                          )
                        : "Todas as datas"}
                    </h2>
                    {date && (
                      <button
                        className="text-link"
                        onClick={() => setDate(null)}
                      >
                        Ver todas
                      </button>
                    )}
                  </div>
                )}
                {view === "kanban" ? (
                  <TaskBoard tasks={filtered} busy={busy} onMove={setStatus} renderTask={taskRow} />
                ) : (
                  <div className="task-list panel">
                    {filtered.length ? (
                      filtered.map(taskRow)
                    ) : (
                      <div className="empty-state">
                        <span>
                          <Icon name={search ? "search" : "check"} size={30} />
                        </span>
                        <h2>
                          {search ||
                          filter !== "all" ||
                          category !== "all" ||
                          priority !== "all"
                            ? "Nenhuma tarefa encontrada."
                            : "Há espaço para um novo começo."}
                        </h2>
                        <p>
                          {search || filter !== "all"
                            ? "Experimente ajustar a pesquisa ou os filtros."
                            : "Crie uma tarefa e comece ao seu ritmo."}
                        </p>
                        <button
                          className="btn secondary small"
                          onClick={() => setEditing(null)}
                        >
                          <Icon name="plus" size={16} />
                          Criar tarefa
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
              <div className="dashboard-footnote">
                <span className="status-dot" />
                {cloud
                  ? "Os seus dados estão associados à sua conta."
                  : "Modo local · estas tarefas ficam neste navegador."}
                <button onClick={exportData}>
                  Exportar uma cópia <Icon name="download" size={14} />
                </button>
              </div>
            </>
          )}
        </main>
      </div>
      <input
        type="file"
        accept="application/json,.json"
        ref={file}
        hidden
        onChange={readImport}
      />
      {editing !== undefined && (
        <TaskEditor
          task={editing}
          basic={basic}
          projects={projects}
          categories={categories}
          onClose={() => setEditing(undefined)}
          onSave={save}
          busy={busy}
          saveError={error}
          defaultDate={date ?? today}
          projectId={projectId}
        />
      )}{" "}
      {deleting && (
        <Modal title="Eliminar esta tarefa?" onClose={() => setDeleting(null)}>
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <p>
            «{deleting.title}» será eliminada. Esta ação não pode ser desfeita.
          </p>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setDeleting(null)}>
              Manter tarefa
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={async () => {
                if (cloud) {
                  if (
                    await runCloud(
                      () => deleteTask(deleting.id),
                      "Tarefa eliminada.",
                    )
                  )
                    setDeleting(null);
                } else if (
                  await store((current) => ({
                    ...current,
                    tasks: current.tasks.filter((t) => t.id !== deleting.id),
                  }))
                ) {
                  notify("Tarefa eliminada.");
                  setDeleting(null);
                }
              }}
            >
              Eliminar tarefa
            </button>
          </div>
        </Modal>
      )}
      {deletingCategory && (
        <Modal title="Eliminar esta categoria?" onClose={() => setDeletingCategory(null)} getReturnFocus={getCategoryReturnFocus}>
          {error && <p className="error-message" role="alert">{error}</p>}
          <p>«{deletingCategory}» será eliminada. Esta ação não pode ser desfeita.</p>
          {!error && tasks.some((task) => task.category === deletingCategory) && (
            <p className="error-message" role="alert">Esta categoria tem tarefas associadas e não pode ser eliminada.</p>
          )}
          <div className="modal-actions">
            <button className="btn secondary" disabled={categoryBusy} onClick={() => setDeletingCategory(null)} data-initial-focus>
              Manter categoria
            </button>
            <button
              className="btn danger"
              disabled={busy || categoryBusy || tasks.some((task) => task.category === deletingCategory)}
              onClick={() => removeCategory(deletingCategory)}
            >
              {categoryBusy ? "A eliminar…" : "Eliminar categoria"}
            </button>
          </div>
        </Modal>
      )}
      {creating && (
        <Modal
          title={
            creating === "project" ? "Um novo projeto" : "Uma nova categoria"
          }
          onClose={() => setCreating(null)}
        >
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = newName.trim();
              if (!name) return;
              if (cloud) {
                if (
                  await runCloud(
                    () =>
                      creating === "project"
                        ? createProject(name)
                        : createCategory(name),
                    creating === "project"
                      ? "Projeto criado."
                      : "Categoria criada.",
                  )
                )
                  setCreating(null);
              } else {
                if (await store((current) => {
                  const next = creating === "project"
                    ? {
                        ...current,
                        projects: [
                          ...current.projects,
                          { id: crypto.randomUUID(), name },
                        ],
                      }
                    : {
                        ...current,
                        categories: Array.from(
                          new Set([...current.categories, name]),
                        ),
                      };
                if (!backupSchema.safeParse(next).success) {
                  throw Error("Atingiu o limite de projetos ou categorias do protótipo.");
                }
                  return next;
                })) {
                  notify(
                    creating === "project"
                      ? "Projeto criado."
                      : "Categoria criada.",
                  );
                  setCreating(null);
                }
              }
            }}
          >
            <label>
              Nome
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={creating === "project" ? 60 : 40}
                required
                data-initial-focus
                placeholder={
                  creating === "project" ? "Ex.: Projeto final" : "Ex.: Saúde"
                }
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setCreating(null)}
              >
                Cancelar
              </button>
              <button className="btn" disabled={busy || !newName.trim()}>
                Criar
              </button>
            </div>
          </form>
        </Modal>
      )}
      {pendingImport && (
        <Modal
          title="Importar cópia de segurança?"
          onClose={() => setPendingImport(null)}
        >
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <p>
            Esta cópia contém {pendingImport.tasks.length} tarefas e{" "}
            {pendingImport.projects.length} projetos. Os dados existentes são
            mantidos; os identificadores repetidos são ignorados.
          </p>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => setPendingImport(null)}
            >
              Cancelar
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => importData(pendingImport)}
            >
              Importar dados
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
