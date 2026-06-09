import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminShell } from "@/components/admin/AdminShell";

/**
 * Admin layout — server component that enforces authentication.
 * If there is no valid Supabase session the user is redirected to /login
 * before any admin page renders. The middleware does the same check, so
 * this is defence-in-depth for direct RSC renders.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const appMeta = (user.app_metadata ?? {}) as { role?: string };
  if (appMeta.role === "customer") {
    redirect("/");
  }

  return (
    <AdminShell userEmail={user.email}>{children}</AdminShell>
  );
}
