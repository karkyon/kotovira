import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/session";
import { TabBar } from "@/components/ui";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  if (!(await currentSession())) redirect("/login");
  return <>{children}<TabBar /></>;
}
