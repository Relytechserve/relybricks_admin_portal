import { redirect } from "next/navigation";
import { getFieldSession, type FieldSession } from "@/lib/require-field-session";

export async function requireFieldPageSession(nextPath = "/field"): Promise<FieldSession> {
  const result = await getFieldSession();
  if (!result.ok) {
    if (result.status === 401) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
    redirect("/login?error=staff");
  }
  return result.session;
}
