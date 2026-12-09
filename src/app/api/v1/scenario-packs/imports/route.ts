import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
export const GET = authed(async (_req, { user }) => ok({ imports: await prisma.packImport.findMany({ where: { userId: user.id }, orderBy: { importedAt: "desc" }, take: 50 }) }));
