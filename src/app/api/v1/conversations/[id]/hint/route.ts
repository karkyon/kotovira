import { authed, ok } from "@/lib/api";
import { useHint } from "@/lib/conversation/service";
export const POST = authed<{ id: string }>(async (_req, { user, params }) => ok(await useHint(user.id, params.id)));
