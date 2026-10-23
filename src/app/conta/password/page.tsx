import { AuthPage } from "@/components/auth-page";
export const metadata = { title: "Nova palavra-passe" };
export default function Page() {
  return <AuthPage mode="password" />;
}
