"use client";

import { useActionState, type FormEvent, type ReactNode } from "react";
import { teamFormAction } from "./actions";
import { teamFeedback } from "./feedback";

export function TeamForm({ children, label }: { children: ReactNode; label: string }) {
  const [error, action, pending] = useActionState(teamFormAction, "");
  function preserveInput(event: FormEvent<HTMLFormElement>) {
    // A successful Server Action redirects. Keep the editable fields on errors
    // by making React's progressive form reset a no-op for this submission.
    const form = event.currentTarget;
    form.addEventListener("reset", (resetEvent) => resetEvent.preventDefault(), { once: true });
  }
  return <form className="team-form" action={action} onSubmit={preserveInput}>
    {children}
    <button className="btn secondary small" disabled={pending}>{pending ? "A guardar…" : label}</button>
    {error && <p className="error-message" role="alert">{teamFeedback[error]}</p>}
  </form>;
}
