import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { providers } from "@/lib/ai";
import { assertWithinLimit, recordUsage } from "@/lib/cost";

const Body = z.object({ word: z.string().trim().min(1).max(60), sentence: z.string().trim().min(1).max(400) }).strict();

/** 文脈での意味（AI）。辞書だけでは分かりにくい多義語・句動詞向け */
export const POST = authed(async (req, { user, requestId }) => {
  const b = await body(req, Body, 4096);
  await assertWithinLimit(user.id);
  const r = await providers().llm.explainWord(b);
  await recordUsage(user.id, requestId, r.usage);
  return ok(r.output);
});
