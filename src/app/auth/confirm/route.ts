import { NextResponse, type NextRequest } from "next/server";
import { createClient, enrolAccount } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/app-url";
import { pendingPlanCookie, pendingPlanPath } from "@/lib/plans";
export async function GET(request: NextRequest) {
  const hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (hash && (type === "signup" || type === "recovery" || type === "email")) {
    const client = await createClient();
    if (client) {
      const { error } = await client.auth.verifyOtp({ token_hash: hash, type });
      if (!error) {
        if (type !== "recovery") await enrolAccount(client);
        const next = type === "recovery" ? "/conta/password" : pendingPlanPath(request.cookies.get(pendingPlanCookie)?.value);
        const response = NextResponse.redirect(new URL(next, getAppOrigin()));
        if (type !== "recovery") response.cookies.set(pendingPlanCookie, "", { path: "/auth", maxAge: 0 });
        return response;
      }
    }
  }
  return NextResponse.redirect(
    new URL("/entrar?erro=confirmacao", getAppOrigin()),
  );
}
