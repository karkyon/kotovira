import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/session";
import { oidcConfigured } from "@/lib/auth/provider";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ out?: string }> }) {
  if (await currentSession()) redirect("/");
  const sp = await searchParams;
  return <LoginForm loggedOut={sp.out === "1"} oidc={oidcConfigured()} />;
}
