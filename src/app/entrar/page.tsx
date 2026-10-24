import { AuthPage } from "@/components/auth-page";
import type { AuthSearchParams } from "@/lib/auth-feedback";
export const metadata = { title: "Entrar" };
export default function Page({ searchParams }: { searchParams: AuthSearchParams }) {
  return <AuthPage mode="login" searchParams={searchParams} />;
}
