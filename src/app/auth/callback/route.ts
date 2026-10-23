import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/app-url";
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next =
    request.nextUrl.searchParams.get("next") === "/conta/password"
      ? "/conta/password"
      : "/app";
  if (code) {
    const client = await createClient();
    if (client) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(next, getAppOrigin()));
    }
  }
  return NextResponse.redirect(
    new URL("/entrar?erro=confirmacao", getAppOrigin()),
  );
}
