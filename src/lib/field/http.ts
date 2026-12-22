import { NextResponse } from "next/server";

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function migrationHint(message: string): string {
  if (/column .* does not exist/i.test(message) || /counts_as_quarterly|sort_order|outcome|last_override|inspection_data|section_key|overall_condition/i.test(message)) {
    return `${message} Apply the pending Phase 1b SQL migrations on Relybricks_Portal, including 20261222220000_phase1b2_execution_exceptions.sql and 20261222230000_phase1b4_inspection_form_and_tenant.sql.`;
  }
  return message;
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function isUuid(value: string | null | undefined): value is string {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "file";
  return base.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 120) || "file";
}
