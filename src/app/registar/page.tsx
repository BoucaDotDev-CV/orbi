import { AuthPage } from "@/components/auth-page";
import type { AuthSearchParams } from "@/lib/auth-feedback";
export const metadata = { title: "Registar" };
export default function Page({ searchParams }: { searchParams: AuthSearchParams }) {
  return <AuthPage mode="register" searchParams={searchParams} />;
}
