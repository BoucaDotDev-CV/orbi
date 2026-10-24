"use server";
import { redirect } from "next/navigation";
import { getAppOrigin } from "@/lib/app-url";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  authPaths,
  type AuthMode,
  type AuthFeedbackCode,
} from "@/lib/auth-feedback";

function showFeedback(mode: AuthMode, code: AuthFeedbackCode): never {
  redirect(`${authPaths[mode]}?estado=${code}`);
}

export async function authenticate(
  mode: AuthMode,
  form: FormData,
): Promise<void> {
  if (!Object.hasOwn(authPaths, mode)) redirect("/entrar");
  const client = await createClient();
  if (!client) showFeedback(mode, "configuration");
  const email = z.email().max(254).safeParse(form.get("email"));
  const password = z.string().min(10).max(128).safeParse(form.get("password"));
  if (mode !== "password" && !email.success)
    showFeedback(mode, "email");
  if (mode !== "reset" && !password.success)
    showFeedback(mode, "password");
  if (mode === "login") {
    const { error } = await client.auth.signInWithPassword({
      email: email.data!,
      password: password.data!,
    });
    if (error) showFeedback(mode, "login");
  }
  if (mode === "register") {
    const name = z.string().trim().min(1).max(60).safeParse(form.get("name"));
    if (!name.success)
      showFeedback(mode, "name");
    const origin = getAppOrigin();
    const { data, error } = await client.auth.signUp({
      email: email.data!,
      password: password.data!,
      options: {
        data: { name: name.data },
        emailRedirectTo: `${origin}/auth/callback`,
      },
    });
    if (error) showFeedback(mode, "register");
    if (!data.session) showFeedback(mode, "confirmation");
  }
  if (mode === "reset") {
    const origin = getAppOrigin();
    const { error } = await client.auth.resetPasswordForEmail(email.data!, {
      redirectTo: `${origin}/auth/callback?next=/conta/password`,
    });
    if (error) showFeedback(mode, "recovery");
    showFeedback(mode, "sent");
  }
  if (mode === "password") {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) showFeedback(mode, "expired");
    const { error } = await client.auth.updateUser({
      password: password.data!,
    });
    if (error) showFeedback(mode, "update");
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
