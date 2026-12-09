import { authed, ok } from "@/lib/api";
import { usageSummary } from "@/lib/cost";
export const GET = authed(async (_req, { user }) => ok(await usageSummary(user.id)));
