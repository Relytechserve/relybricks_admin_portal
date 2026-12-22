import { NextResponse } from "next/server";

export function requireCronSecret(request: Request): NextResponse | null {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured. Cron visit generation is closed." },
      { status: 401 },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!token || token !== secret) {
    return NextResponse.json({ error: "Unauthorized cron request." }, { status: 401 });
  }
  return null;
}
