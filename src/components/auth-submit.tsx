"use client";

import { useFormStatus } from "react-dom";
import type { AuthMode } from "@/lib/auth-feedback";

export function AuthSubmit({
  mode,
  configured,
}: {
  mode: AuthMode | "plan";
  configured: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending || !configured}>
      {pending
        ? "Aguarde…"
        : {
            login: "Entrar na Orbi",
            register: "Criar conta",
            reset: "Enviar instruções",
            password: "Guardar palavra-passe",
            plan: "Confirmar alteração",
          }[mode]}
    </button>
  );
}
