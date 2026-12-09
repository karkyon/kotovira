import { prisma } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await prisma.$queryRaw`SELECT 1`; return Response.json({ status: "ok", db: "ok" }); }
  catch { return Response.json({ status: "error", db: "unavailable" }, { status: 503 }); }
}
