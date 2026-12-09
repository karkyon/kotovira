import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";

export const PATCH = authed<{ id: string }>(async (req, { user, params }) => {
  const { status } = await body(req, z.object({ status: z.enum(["active", "disabled"]) }));
  const r = await prisma.scenarioPack.updateMany({ where: { id: params.id, status: { in: ["active", "disabled"] } }, data: { status } });
  if (!r.count) throw new ApiError("NOT_FOUND", "パックが見つかりません。");
  await prisma.auditEvent.create({ data: { userId: user.id, action: `pack.${status}`, entityType: "scenario_pack", entityId: params.id } });
  return ok({ id: params.id, status });
});
