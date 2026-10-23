"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
export type AuthState = { error?: string; message?: string };
export async function authenticate(
  mode: "login" | "register" | "reset" | "password",
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  const client = await createClient();
  if (!client)
    return {
      error:
        "A ligação à Supabase ainda não está configurada. Entretanto, pode experimentar a Orbi sem conta.",
    };
  const email = z.email().max(254).safeParse(form.get("email"));
  const password = z.string().min(10).max(128).safeParse(form.get("password"));
  if (mode !== "password" && !email.success)
    return { error: "Introduza um email válido." };
  if (mode !== "reset" && !password.success)
    return { error: "A palavra-passe deve ter entre 10 e 128 caracteres." };
  if (mode === "login") {
    const { error } = await client.auth.signInWithPassword({
      email: email.data!,
      password: password.data!,
    });
    if (error)
      return {
        error:
          "Não foi possível entrar. Verifique os dados e a confirmação do email.",
      };
  }
  if (mode === "register") {
    const name = z.string().trim().min(1).max(60).safeParse(form.get("name"));
    if (!name.success)
      return { error: "Introduza o seu nome (até 60 caracteres)." };
    const origin = (await headers()).get("origin");
    const { data, error } = await client.auth.signUp({
      email: email.data!,
      password: password.data!,
      options: {
        data: { name: name.data },
        ...(origin ? { emailRedirectTo: `${origin}/auth/callback` } : {}),
      },
    });
    if (error)
      return {
        error: "Não foi possível criar a conta. Tente novamente mais tarde.",
      };
    if (!data.session)
      return {
        message: "Consulte o seu email para confirmar a conta antes de entrar.",
      };
  }
  if (mode === "reset") {
    const origin = (await headers()).get("origin");
    const { error } = await client.auth.resetPasswordForEmail(email.data!, {
      ...(origin
        ? { redirectTo: `${origin}/auth/callback?next=/conta/password` }
        : {}),
    });
    if (error)
      return {
        error:
          "Não foi possível pedir a recuperação. Tente novamente mais tarde.",
      };
    return {
      message:
        "Se existir uma conta com esse email, receberá as instruções de recuperação.",
    };
  }
  if (mode === "password") {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return { error: "O link expirou. Peça uma nova recuperação." };
    const { error } = await client.auth.updateUser({
      password: password.data!,
    });
    if (error) return { error: "Não foi possível atualizar a palavra-passe." };
  }
  redirect("/app");
}
export async function signOut() {
  const client = await createClient();
  if (client) {
    const { error } = await client.auth.signOut();
    if (error) redirect("/app?erro=logout");
  }
  redirect("/entrar");
}
