import { createClient } from "@/lib/supabase/server";

export type DocsSettings = {
  is_public: boolean;
  start_at: string;
  end_at: string;
};

export type DocsAccessResult =
  | { allowed: true }
  | { allowed: false; reason: "disabled" | "before_window" | "after_window" | "error" };

export async function getDocsSettings(): Promise<DocsSettings> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("docs_config")
      .select("value")
      .eq("key", "settings")
      .single();

    if (data?.value) return data.value as DocsSettings;
  } catch {
    // fall through to default
  }

  return {
    is_public: false,
    start_at: "2026-06-10T00:00:00Z",
    end_at: "2026-06-14T23:59:59Z",
  };
}

export async function checkDocsAccess(): Promise<DocsAccessResult> {
  try {
    const settings = await getDocsSettings();

    if (!settings.is_public) return { allowed: false, reason: "disabled" };

    const now = new Date();
    const start = new Date(settings.start_at);
    const end = new Date(settings.end_at);

    if (now < start) return { allowed: false, reason: "before_window" };
    if (now > end) return { allowed: false, reason: "after_window" };

    return { allowed: true };
  } catch {
    return { allowed: false, reason: "error" };
  }
}

export async function getDocsSection<T>(key: string): Promise<T | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("docs_config")
      .select("value")
      .eq("key", key)
      .single();

    return data?.value as T ?? null;
  } catch {
    return null;
  }
}
