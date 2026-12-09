import { authed, ok } from "@/lib/api";
import { getVariations } from "@/lib/variations";

/** 同じ意図の別の言い回し（丁寧・ふつう・カジュアルなど） */
export const GET = authed<{ id: string }>(async (_req, { user, params, requestId }) => ok(await getVariations(params.id, user.id, requestId)));
