import { redirect } from "next/navigation";

/**
 * /admin root — just bounce to the dashboard.
 * The admin layout handles auth; this avoids a 404 on the bare /admin path.
 */
export default function AdminRootPage() {
  redirect("/admin/dashboard");
}
