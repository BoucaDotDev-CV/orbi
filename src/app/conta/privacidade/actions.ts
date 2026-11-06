"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { privacyKind } from "@/lib/privacy";
import { createClient } from "@/lib/supabase/server";

export async function submitPrivacy(form: FormData) {
  const root = "/conta/privacidade";
  const kind = privacyKind.safeParse(form.get("kind"));
  const target = z.uuid().safeParse(form.get("request"));
  const expectedActor = z.uuid().safeParse(form.get("actor"));
  if (!kind.success || !target.success || !expectedActor.success) redirect(`${root}?resultado=invalid`);
  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  if (!client || !user) redirect("/entrar");
  if (user.id !== expectedActor.data) redirect(`${root}?resultado=invalid`);
  const { data, error } = await client.rpc("orbi_privacy_submit", { target: target.data, requested: kind.data })
    .abortSignal(AbortSignal.timeout(6500));
  redirect(`${root}?resultado=${!error && z.uuid().safeParse(data).success ? "done" : "error"}`);
}
