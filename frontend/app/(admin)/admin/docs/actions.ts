"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import type { DocsSettings } from "@/lib/docs-access";

export async function getDocsSectionAction(key: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("docs_config")
    .select("value")
    .eq("key", key)
    .single();
  return data?.value ?? null;
}

export async function updateDocsSettingsAction(settings: DocsSettings) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("docs_config")
    .upsert({ key: "settings", value: settings });

  if (error) throw new Error(error.message);
  revalidatePath("/docs");
  revalidatePath("/admin/docs");
}

export async function updateDocsSectionAction(key: string, value: unknown) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("docs_config")
    .upsert({ key, value });

  if (error) throw new Error(error.message);
  revalidatePath("/docs");
  revalidatePath("/admin/docs");
}
