"use server";
import { redirect } from "next/navigation";
import { getAppOrigin } from "@/lib/app-url";
import { cookies } from "next/headers";
import { checkoutPath, pendingPlanCookie, planQuery, parsePlanSelection } from "@/lib/plans";
import { z } from "zod";
import { createClient, enrolAccount } from "@/lib/supabase/server";
import {
  authPaths,
  type AuthMode,
  type AuthFeedbackCode,
} from "@/lib/auth-feedback";

export async function authenticate(
  mode: AuthMode,
  form: FormData,
): Promise<void> {
  if (!Object.hasOwn(authPaths, mode)) redirect("/entrar");
  const selection = mode === "login" || mode === "register"
    ? parsePlanSelection(form.get("plan"), form.get("period"))
    : undefined;
  function showFeedback(code: AuthFeedbackCode): never {
    redirect(`${authPaths[mode]}?estado=${code}${selection ? `&${planQuery(selection)}` : ""}`);
  }
  const client = await createClient();
  if (!client) showFeedback("configuration");
  const email = z.email().max(254).safeParse(form.get("email"));
  const password = z.string().min(10).max(128).safeParse(form.get("password"));
  if (mode !== "password" && !email.success)
    showFeedback("email");
  if (mode !== "reset" && !password.success)
    showFeedback("password");
  if (mode === "login") {
    const { error } = await client.auth.signInWithPassword({
      email: email.data!,
      password: password.data!,
    });
    if (error) showFeedback("login");
  }
  if (mode === "register") {
    const name = z.string().trim().min(1).max(60).safeParse(form.get("name"));
    if (!name.success)
      showFeedback("name");
    const origin = getAppOrigin();
    const { data, error } = await client.auth.signUp({
      email: email.data!,
      password: password.data!,
      options: {
        data: { name: name.data },
        emailRedirectTo: `${origin}/auth/callback`,
      },
    });
    if (error) showFeedback("register");
    if (!data.session) {
      if (selection) {
        (await cookies()).set(pendingPlanCookie, planQuery(selection), {
          httpOnly: true, secure: new URL(origin).protocol === "https:", sameSite: "lax", path: "/auth", maxAge: 1800,
        });
      }
      showFeedback("confirmation");
    }
  }
  if (mode === "reset") {
    const origin = getAppOrigin();
    const { error } = await client.auth.resetPasswordForEmail(email.data!, {
      redirectTo: `${origin}/auth/callback?next=/conta/password`,
    });
    if (error) showFeedback("recovery");
    showFeedback("sent");
  }
  if (mode === "password") {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) showFeedback("expired");
    const { error } = await client.auth.updateUser({
      password: password.data!,
    });
    if (error) showFeedback("update");
  }
  if (mode === "login" || mode === "register") await enrolAccount(client);
  redirect(selection ? checkoutPath(selection) : "/app");
}
export async function signOut() {
  const client = await createClient();
  if (client) {
    const { error } = await client.auth.signOut();
    if (error) redirect("/app?erro=logout");
  }
  redirect("/entrar");
}
