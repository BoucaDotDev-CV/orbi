export type AuthMode = "login" | "register" | "reset" | "password";
export type AuthSearchParams = Promise<{ estado?: string | string[]; plano?: string | string[]; periodo?: string | string[] }>;

export const authPaths: Record<AuthMode, string> = {
  login: "/entrar",
  register: "/registar",
  reset: "/recuperar",
  password: "/conta/password",
};

const feedback = {
  configuration: {
    error:
      "A ligação à Supabase ainda não está configurada. Entretanto, pode experimentar a Orbi sem conta.",
  },
  email: { error: "Introduza um email válido." },
  password: {
    error: "A palavra-passe deve ter entre 10 e 128 caracteres.",
  },
  login: {
    error:
      "Não foi possível entrar. Verifique os dados e a confirmação do email.",
  },
  name: { error: "Introduza o seu nome (até 60 caracteres)." },
  register: {
    error: "Não foi possível criar a conta. Tente novamente mais tarde.",
  },
  confirmation: {
    message: "Consulte o seu email para confirmar a conta antes de entrar.",
  },
  recovery: {
    error: "Não foi possível pedir a recuperação. Tente novamente mais tarde.",
  },
  sent: {
    message:
      "Se existir uma conta com esse email, receberá as instruções de recuperação.",
  },
  expired: { error: "O link expirou. Peça uma nova recuperação." },
  update: { error: "Não foi possível atualizar a palavra-passe." },
} satisfies Record<string, { error?: string; message?: string }>;

export type AuthFeedbackCode = keyof typeof feedback;

export function getAuthFeedback(code: string | string[] | undefined): {
  error?: string;
  message?: string;
} {
  return typeof code === "string" && Object.hasOwn(feedback, code)
    ? feedback[code as AuthFeedbackCode]
    : {};
}
