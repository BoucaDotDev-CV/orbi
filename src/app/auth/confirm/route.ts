import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/app-url";
export async function GET(request: NextRequest) {
  const hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (hash && (type === "signup" || type === "recovery" || type === "email")) {
    const client = await createClient();
    if (client) {
      const { error } = await client.auth.verifyOtp({ token_hash: hash, type });
      if (!error)
        return NextResponse.redirect(
          new URL(
            type === "recovery" ? "/conta/password" : "/app",
            getAppOrigin(),
          ),
        );
    }
  }
  return NextResponse.redirect(
    new URL("/entrar?erro=confirmacao", getAppOrigin()),
  );
}
