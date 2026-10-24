import { AuthPage } from "@/components/auth-page";
import type { AuthSearchParams } from "@/lib/auth-feedback";
export const metadata = { title: "Nova palavra-passe" };
export default function Page({ searchParams }: { searchParams: AuthSearchParams }) {
  return <AuthPage mode="password" searchParams={searchParams} />;
}
