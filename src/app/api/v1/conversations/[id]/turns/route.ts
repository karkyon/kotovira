import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { takeTurn } from "@/lib/conversation/service";

const Schema = z.object({ text: z.string().max(500).default(""), kind: z.enum(["answer", "repeat"]).default("answer"), idempotencyKey: z.string().min(8).max(80), confidence: z.number().min(0).max(1).optional(), inputSeconds: z.number().min(0).max(60).optional() });

export const POST = authed<{ id: string }>(async (req, { user, params, requestId }) => ok(await takeTurn(user.id, requestId, params.id, await body(req, Schema))));
