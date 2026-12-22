import { redirect } from "next/navigation";
import { getFieldSession } from "@/lib/require-field-session";

export default async function FieldLayout({ children }: { children: React.ReactNode }) {
  const result = await getFieldSession();
  if (!result.ok) {
    if (result.status === 401) redirect("/login?next=/field");
    redirect("/login?error=staff");
  }
  return children;
}
