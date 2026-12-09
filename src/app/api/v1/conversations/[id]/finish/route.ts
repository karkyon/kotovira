import { z } from "zod";
import { authed, body, noContent, ok } from "@/lib/api";
import { finishConversation } from "@/lib/conversation/service";

export const POST = authed<{ id: string }>(async (req, { user, params, requestId }) => {
  const { discard } = await body(req, z.object({ discard: z.boolean().default(false), note: z.string().max(500).optional() }));
  const r = await finishConversation(user.id, requestId, params.id, discard);
  return r ? ok(r) : noContent();
});
