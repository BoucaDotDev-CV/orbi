import { NextResponse, type NextRequest } from "next/server";
import { createClient, enrolAccount } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/app-url";
import { pendingPlanCookie, pendingPlanPath } from "@/lib/plans";
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next =
    request.nextUrl.searchParams.get("next") === "/conta/password"
      ? "/conta/password"
      : pendingPlanPath(request.cookies.get(pendingPlanCookie)?.value);
  if (code) {
    const client = await createClient();
    if (client) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error) {
        if (next !== "/conta/password") await enrolAccount(client);
        const response = NextResponse.redirect(new URL(next, getAppOrigin()));
        if (next !== "/conta/password") response.cookies.set(pendingPlanCookie, "", { path: "/auth", maxAge: 0 });
        return response;
      }
    }
  }
  return NextResponse.redirect(
    new URL("/entrar?erro=confirmacao", getAppOrigin()),
  );
}
